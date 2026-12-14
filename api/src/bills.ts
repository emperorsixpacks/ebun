import { randomBytes } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { db } from "./db.js";
import { HttpError } from "./errors.js";

export const CURRENCIES = ["NGN", "EUR", "GBP", "CAD", "AUD", "MYR", "PHP", "USD"] as const;
export type Currency = (typeof CURRENCIES)[number];

export type BillMode = "equal" | "custom" | "join";
export type BillStatus = "collecting" | "open" | "paid" | "cancelled";
export type SlotStatus = "open" | "pending" | "paid" | "covered";

export interface Bill {
  ref: string;
  creatorId: number;
  amount: number;
  currency: Currency;
  note: string;
  merchantWallet: string | null;
  /** True when the money goes to a wallet other than the creator's own. */
  paysOther: boolean;
  status: BillStatus;
  mode: BillMode;
  chatId: number | null;
  messageId: number | null;
  /** Set instead of chat + message ids when the bill was sent from inline mode. */
  inlineMessageId: string | null;
  createdAt: Date;
  /** When the Pay button stops working. Null for a split that is still collecting people. */
  expiresAt: Date | null;
}

/** How long a bill can be paid after it opens. */
export const BILL_TTL_MINUTES = 30;

/** True once an unpaid bill has passed its time. A paid or cancelled bill is never "expired". */
export const isExpired = (bill: Pick<Bill, "status" | "expiresAt">, now = Date.now()) =>
  bill.status === "open" && bill.expiresAt !== null && bill.expiresAt.getTime() <= now;

/** One amount owed by one person. */
export interface Slot {
  id: number;
  billRef: string;
  position: number;
  label: string;
  amount: number;
  /** When set, only this person may pay it. Either their Telegram id or their @username (lowercase, no @). */
  userId: number | null;
  username: string | null;
  status: SlotStatus;
  payerId: number | null;
  payerName: string | null;
  claimedAt: Date | null;
}

export interface Member { id: number; name: string }

interface Row {
  ref: string; creator_id: string; amount: string; currency: Currency; note: string;
  merchant_wallet: string | null; status: BillStatus; mode: BillMode; created_at: Date; expires_at: Date | null;
  chat_id: string | null; message_id: string | null; inline_message_id: string | null; pays_other: boolean;
}

const toBill = (r: Row): Bill => ({
  ref: r.ref, creatorId: Number(r.creator_id), amount: Number(r.amount), currency: r.currency,
  note: r.note, merchantWallet: r.merchant_wallet, paysOther: r.pays_other, status: r.status, mode: r.mode, createdAt: r.created_at, expiresAt: r.expires_at,
  chatId: r.chat_id === null ? null : Number(r.chat_id), messageId: r.message_id === null ? null : Number(r.message_id), inlineMessageId: r.inline_message_id,
});

export async function upsertUser(u: { id: number; username?: string; firstName?: string }) {
  await db().query(
    `insert into users (telegram_id, username, first_name) values ($1, $2, $3)
     on conflict (telegram_id) do update set username = excluded.username, first_name = excluded.first_name`,
    [u.id, u.username ?? null, u.firstName ?? null],
  );
}

export async function setPayoutWallet(telegramId: number, address: string) {
  try { new PublicKey(address); } catch { throw new Error("That isn't a valid Solana address."); }
  await db().query("update users set payout_wallet = $2 where telegram_id = $1", [telegramId, address]);
}

/** Round a share up to the cent so the shares always cover the total. */
export const shareOf = (total: number, people: number) => Math.ceil((total / people) * 100 - 1e-9) / 100;

/**
 * What each person pays when a total is split equally. When the host is one of them, the others pay the fair amount rounded down
 * and the host's own share takes the leftover cents, so the host carries the extra and nobody else overpays.
 * When the host is not in the split, shares round up so the payers always cover the total.
 */
export function splitAmounts(total: number, people: number, hostIn: boolean): { other: number; host: number } {
  if (!hostIn) { const s = shareOf(total, people); return { other: s, host: s }; }
  const other = Math.floor((total / people) * 100 + 1e-9) / 100;
  return { other, host: Math.round((total - other * (people - 1)) * 100) / 100 };
}

export interface Allocation { name: string; amount: number; mine?: boolean }

/** Someone tagged on a bill. Only they can pay their share. */
export interface Target { username?: string; userId?: number; name: string }
const handle = (v: string) => v.trim().replace(/^@/, "").toLowerCase();

export interface NewBill {
  creatorId: number;
  currency: string;
  amount?: number;
  note?: string;
  chatId?: number;
  inlineMessageId?: string;
  /** Pay out to this wallet instead of the creator's own. The creator then needn't have set one. */
  payTo?: string;
  /** Equal split between this many people. */
  shares?: number;
  /** Custom split: an amount per person. The bill total is their sum. */
  allocations?: Allocation[];
  /** Join-first: people tap Join, then the host locks and the total is divided between them. */
  collect?: boolean;
  /** Charge only these tagged people, an equal share each. Nobody else can pay. */
  targets?: Target[];
  /** The host is one of the people splitting. If the money comes to them their own share counts as already paid; if it goes to another wallet they pay it like everyone else. */
  creatorIn?: boolean;
}

/** Validates everything itself: callers (including the LLM agent) are never trusted. */
export async function createBill(input: NewBill): Promise<Bill> {
  const currency = input.currency.toUpperCase() as Currency;
  if (!CURRENCIES.includes(currency)) throw new Error(`Unsupported currency. Use one of: ${CURRENCIES.join(", ")}`);
  const okAmount = (v: number) => Number.isFinite(v) && v > 0 && v < 1e12;

  const user = (await db().query<{ payout_wallet: string | null; first_name: string | null; username: string | null }>(
    "select payout_wallet, first_name, username from users where telegram_id = $1", [input.creatorId])).rows[0];
  const own = user?.payout_wallet ?? null;
  let wallet = own;
  // True only when the money really goes to someone else's wallet. Naming your own address changes nothing.
  let paysOther = false;
  if (input.payTo) {
    try { new PublicKey(input.payTo.trim()); } catch { throw new Error("That wallet address isn't a valid Solana address."); }
    wallet = input.payTo.trim();
    paysOther = wallet !== own;
  }
  if (!wallet) throw new Error("Set where you get paid first: send /wallet followed by your Solana address, or say which wallet to pay, e.g. “to 9WzD…”.");
  const hostName = user?.first_name || user?.username || "Host";

  let mode: BillMode = "equal";
  let total: number;
  let slots: { label: string; amount: number; covered: boolean; userId?: number; username?: string }[] = [];
  const targets = (input.targets ?? []).filter((t) => t.userId !== input.creatorId);

  if (input.allocations?.length) {
    mode = "custom";
    const a = input.allocations;
    if (a.length < 2 || a.length > 50) throw new Error("A custom split needs between 2 and 50 people.");
    for (const x of a) if (!okAmount(x.amount)) throw new Error(`The amount for ${x.name || "one person"} isn't valid.`);
    if (a.filter((x) => x.mine).length > 1) throw new Error("Only one share can be yours.");
    slots = a.map((x) => {
      const name = (x.name || "").trim().slice(0, 40);
      // A name that matches a tagged person, or is written as @username, reserves the share for them.
      const hit = targets.find((t) => (t.username && handle(name) === handle(t.username)) || name.toLowerCase() === t.name.toLowerCase());
      const username = hit?.username ? handle(hit.username) : name.startsWith("@") && !hit ? handle(name) : undefined;
      // When the money goes to another wallet the host's own share is a real payment, kept for them alone.
      return { label: name, amount: Math.round(x.amount * 100) / 100, covered: !!x.mine && !paysOther, userId: x.mine && paysOther ? input.creatorId : hit?.userId, username };
    });
    total = Math.round(slots.reduce((s, x) => s + x.amount, 0) * 100) / 100;
    if (slots.every((x) => x.covered)) throw new Error("Someone other than you has to pay.");
  } else {
    if (!okAmount(input.amount ?? NaN)) throw new Error("Amount must be a positive number");
    total = Math.round(input.amount! * 100) / 100;
    if (targets.length) {
      // Tagged people: an equal share each, plus the host's own covered share if they're in.
      const people = targets.length + (input.creatorIn ? 1 : 0);
      if (people > 50) throw new Error("You can tag up to 50 people.");
      const { other, host } = splitAmounts(total, people, !!input.creatorIn && !paysOther);
      if (input.creatorIn) slots.push({ label: hostName, amount: host, covered: !paysOther, userId: paysOther ? input.creatorId : undefined });
      for (const t of targets) slots.push({ label: t.name.slice(0, 40), amount: other, covered: false, userId: t.userId, username: t.username ? handle(t.username) : undefined });
    } else if (input.collect) {
      mode = "join";
    } else {
      const n = input.shares ?? 1;
      if (!Number.isInteger(n) || n < 1 || n > 50) throw new Error("A bill can be split between 1 and 50 people.");
      if (input.creatorIn && n < 2) throw new Error("To cover your own share, split between at least 2 people.");
      const { other, host } = splitAmounts(total, n, !!input.creatorIn && !paysOther);
      slots = Array.from({ length: n }, (_, i) => {
        const isHost = !!input.creatorIn && i === 0;
        return { label: isHost ? hostName : "", amount: isHost ? host : other, covered: isHost && !paysOther, userId: isHost && paysOther ? input.creatorId : undefined };
      });
    }
  }

  const ref = randomBytes(6).toString("base64url");
  const client = await db().connect();
  try {
    await client.query("begin");
    const { rows } = await client.query<Row>(
      `insert into bills (ref, creator_id, amount, currency, note, merchant_wallet, chat_id, mode, status, inline_message_id, pays_other, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, case when $9 = 'open' then now() + ($12 || ' minutes')::interval end) returning *`,
      [ref, input.creatorId, total.toFixed(2), currency, (input.note ?? "").slice(0, 200), wallet, input.chatId ?? null, mode, mode === "join" ? "collecting" : "open", input.inlineMessageId ?? null, paysOther, String(BILL_TTL_MINUTES)],
    );
    for (const t of targets) if (t.userId) {
      await client.query("insert into users (telegram_id, first_name) values ($1, $2) on conflict (telegram_id) do nothing", [t.userId, t.name]);
    }
    for (const [i, s] of slots.entries()) {
      await client.query(
        "insert into bill_slots (bill_ref, position, label, amount, status, user_id, username) values ($1, $2, $3, $4, $5, $6, $7)",
        [ref, i + 1, s.label, s.amount.toFixed(2), s.covered ? "covered" : "open", s.userId ?? null, s.username ?? null]);
    }
    if (mode === "join" && input.creatorIn) await client.query("insert into bill_members (bill_ref, user_id) values ($1, $2)", [ref, input.creatorId]);
    await client.query("commit");
    return toBill(rows[0]!);
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally { client.release(); }
}

export async function getBill(ref: string): Promise<Bill | undefined> {
  const { rows } = await db().query<Row>("select * from bills where ref = $1", [ref]);
  return rows[0] && toBill(rows[0]);
}

export async function setBillMessage(ref: string, chatId: number, messageId: number) {
  await db().query("update bills set chat_id = $2, message_id = $3 where ref = $1", [ref, chatId, messageId]);
}

export async function getSlots(ref: string): Promise<Slot[]> {
  const { rows } = await db().query<{
    id: number; bill_ref: string; position: number; label: string; amount: string; user_id: string | null; username: string | null; status: SlotStatus;
    claimed_at: Date | null; payer_id: string | null; first_name: string | null; payer_username: string | null;
  }>(
    `select s.*, q.payer_id, u.first_name, u.username as payer_username from bill_slots s
       left join quotes q on q.slot_id = s.id and q.status = 'confirmed'
       left join users u on u.telegram_id = q.payer_id
      where s.bill_ref = $1 order by s.position`, [ref]);
  return rows.map((r) => ({
    id: r.id, billRef: r.bill_ref, position: r.position, label: r.label, amount: Number(r.amount),
    userId: r.user_id === null ? null : Number(r.user_id), username: r.username, status: r.status, claimedAt: r.claimed_at,
    payerId: r.payer_id === null ? null : Number(r.payer_id), payerName: r.first_name || r.payer_username || (r.payer_id ? "Someone" : null),
  }));
}

export async function getMembers(ref: string): Promise<Member[]> {
  const { rows } = await db().query<{ id: string; first_name: string | null; username: string | null }>(
    `select u.telegram_id as id, u.first_name, u.username from bill_members m join users u on u.telegram_id = m.user_id
      where m.bill_ref = $1 order by m.joined_at`, [ref]);
  return rows.map((r) => ({ id: Number(r.id), name: r.first_name || r.username || "Someone" }));
}

/** A pending claim older than this is treated as abandoned: the transaction's blockhash is long dead. */
const CLAIM_TIMEOUT_MS = 3 * 60_000;

/** Can this person pay this slot right now? A share reserved for someone else is never theirs to pay. */
export function claimable(s: Slot, userId: number, username?: string | null): boolean {
  const free = s.status === "open" || (s.status === "pending" && !!s.claimedAt && Date.now() - s.claimedAt.getTime() > CLAIM_TIMEOUT_MS);
  const reserved = s.userId !== null || s.username !== null;
  const theirs = s.userId === userId || (!!s.username && !!username && s.username === handle(username));
  return free && (!reserved || theirs);
}

export async function usernameOf(userId: number): Promise<string | null> {
  const { rows } = await db().query<{ username: string | null }>("select username from users where telegram_id = $1", [userId]);
  return rows[0]?.username ?? null;
}

/** Work out which slot a payer is paying. Equal and join splits pick it for them; custom splits need them to choose. */
export async function pickSlot(ref: string, payerId: number, slotId?: number): Promise<{ bill: Bill; slot: Slot }> {
  const bill = await getBill(ref);
  if (!bill) throw new HttpError(404, "Bill not found.");
  if (bill.status === "collecting") throw new HttpError(409, "The host hasn't locked the split yet.");
  if (isExpired(bill)) throw new HttpError(410, "This bill has expired. Ask for a new one.");
  if (bill.status !== "open") throw new HttpError(409, "This bill is already settled.");
  const slots = await getSlots(ref);
  if (slots.some((s) => s.payerId === payerId)) throw new HttpError(409, "You've already paid your share of this bill.");

  const username = await usernameOf(payerId);
  const options = slots.filter((s) => claimable(s, payerId, username));
  let slot: Slot | undefined;
  if (slotId !== undefined) {
    slot = options.find((s) => s.id === slotId);
    if (!slot) throw new HttpError(409, "That share isn't available any more.");
  } else if (bill.mode === "custom" && options.length !== 1) {
    throw new HttpError(400, "Choose which share is yours.");
  } else {
    slot = options.find((s) => s.userId === payerId || (!!s.username && s.username === (username ? handle(username) : ""))) ?? options[0];
    if (!slot) throw new HttpError(409, bill.mode === "join" ? "You didn't join this split." : slots.some((x) => x.userId !== null || x.username !== null) ? "This bill is for specific people, and you're not one of them." : "Every share has been taken.");
  }
  return { bill, slot };
}

/** Atomically take a slot for a payment about to be broadcast. False if someone else got there first. */
export async function claimSlot(slotId: number, payerId: number): Promise<boolean> {
  const username = (await usernameOf(payerId))?.toLowerCase() ?? null;
  const r = await db().query(
    `update bill_slots set status = 'pending', claimed_at = now()
      where id = $1 and ((user_id is null and username is null) or user_id = $2 or username = $4)
        and (status = 'open' or (status = 'pending' and claimed_at < now() - ($3 || ' milliseconds')::interval))`,
    [slotId, payerId, String(CLAIM_TIMEOUT_MS), username]);
  return (r.rowCount ?? 0) > 0;
}

export async function releaseSlot(slotId: number) {
  await db().query("update bill_slots set status = 'open', claimed_at = null where id = $1 and status = 'pending'", [slotId]);
}

export async function joinBill(ref: string, userId: number): Promise<boolean> {
  const open = await db().query("select 1 from bills where ref = $1 and status = 'collecting'", [ref]);
  if (!open.rowCount) return false;
  await db().query("insert into bill_members (bill_ref, user_id) values ($1, $2) on conflict do nothing", [ref, userId]);
  return true;
}

/** The host locks a join-first split: the total is divided between whoever joined, one slot each. */
export async function lockBill(ref: string, userId: number): Promise<Bill> {
  const client = await db().connect();
  try {
    await client.query("begin");
    const b = (await client.query<Row>("select * from bills where ref = $1 for update", [ref])).rows[0];
    if (!b) throw new Error("Bill not found.");
    if (Number(b.creator_id) !== userId) throw new Error("Only the person who made this bill can lock it.");
    if (b.status !== "collecting") throw new Error("This split is already locked.");
    const members = (await client.query<{ user_id: string; first_name: string | null; username: string | null }>(
      `select m.user_id, u.first_name, u.username from bill_members m join users u on u.telegram_id = m.user_id where m.bill_ref = $1 order by m.joined_at`, [ref])).rows;
    const others = members.filter((m) => Number(m.user_id) !== userId).length;
    if (others < 1) throw new Error("Nobody has joined yet. Ask people to tap Join.");
    const hostIn = members.some((m) => Number(m.user_id) === userId);
    // If the money goes to another wallet the host pays too, so nothing is "covered".
    const { other, host: hostShare } = splitAmounts(Number(b.amount), members.length, hostIn && !b.pays_other);
    for (const [i, m] of members.entries()) {
      const host = Number(m.user_id) === userId;
      await client.query(
        "insert into bill_slots (bill_ref, position, label, amount, user_id, status) values ($1, $2, $3, $4, $5, $6)",
        [ref, i + 1, m.first_name || m.username || "Someone", (host ? hostShare : other).toFixed(2), m.user_id, host && !b.pays_other ? "covered" : "open"]);
    }
    const out = await client.query<Row>("update bills set status = 'open', expires_at = now() + ($2 || ' minutes')::interval where ref = $1 returning *", [ref, String(BILL_TTL_MINUTES)]);
    await client.query("commit");
    return toBill(out.rows[0]!);
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally { client.release(); }
}

/** Has this person said where they want to be paid? Inline mode needs to know before offering to make a bill. */
export async function hasPayoutWallet(userId: number): Promise<boolean> {
  const { rows } = await db().query<{ payout_wallet: string | null }>("select payout_wallet from users where telegram_id = $1", [userId]);
  return !!rows[0]?.payout_wallet;
}

/** How a person is shown to others: first name, else @username. */
export async function nameOf(userId: number): Promise<string> {
  const { rows } = await db().query<{ first_name: string | null; username: string | null }>("select first_name, username from users where telegram_id = $1", [userId]);
  return rows[0]?.first_name || (rows[0]?.username ? `@${rows[0].username}` : "") || "Someone";
}

/** 9WzD…AWWM: enough to recognise a wallet without printing all 44 characters. */
export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export interface WaitingBill { ref: string; amount: number; currency: string; note: string; creatorId: number }

/**
 * Someone tagged in a group by @username may never have talked to the bot, so we only know their handle.
 * The first time they start the bot we learn their Telegram id: tie every open share reserved for that handle to it, and return those bills.
 * From then on the bot can message them directly.
 */
export async function claimWaiting(userId: number, username?: string | null): Promise<WaitingBill[]> {
  if (!username) return [];
  const { rows } = await db().query<{ ref: string; amount: string; currency: string; note: string; creator_id: string }>(
    `update bill_slots s set user_id = $1
       from bills b
      where s.bill_ref = b.ref and s.user_id is null and s.username = $2 and s.status = 'open'
        and b.status = 'open' and (b.expires_at is null or b.expires_at > now())
      returning b.ref, s.amount, b.currency, b.note, b.creator_id`,
    [userId, handle(username)],
  );
  return rows.map((r) => ({ ref: r.ref, amount: Number(r.amount), currency: r.currency, note: r.note, creatorId: Number(r.creator_id) }));
}
