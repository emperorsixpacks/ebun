import { randomBytes } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { db } from "./db.js";

export const CURRENCIES = ["NGN", "EUR", "GBP", "CAD", "AUD", "MYR", "PHP"] as const;
export type Currency = (typeof CURRENCIES)[number];

export interface Bill {
  ref: string;
  creatorId: number;
  amount: number;
  currency: Currency;
  note: string;
  merchantWallet: string | null;
  status: "open" | "paid" | "cancelled";
  shares: number;
  /** What each person owes, rounded up to the cent so the shares always cover the total. */
  shareAmount: number;
  chatId: number | null;
  messageId: number | null;
  createdAt: Date;
}

interface Row {
  ref: string; creator_id: string; amount: string; currency: Currency; note: string;
  merchant_wallet: string | null; status: Bill["status"]; created_at: Date;
  shares: number; chat_id: string | null; message_id: string | null;
}

const toBill = (r: Row): Bill => ({
  ref: r.ref, creatorId: Number(r.creator_id), amount: Number(r.amount), currency: r.currency,
  note: r.note, merchantWallet: r.merchant_wallet, status: r.status, createdAt: r.created_at,
  shares: r.shares, shareAmount: Math.ceil((Number(r.amount) / r.shares) * 100 - 1e-9) / 100,
  chatId: r.chat_id === null ? null : Number(r.chat_id), messageId: r.message_id === null ? null : Number(r.message_id),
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

/** Validates everything itself: callers (including the LLM agent) are never trusted. */
export async function createBill(input: { creatorId: number; amount: number; currency: string; note?: string; shares?: number; chatId?: number }): Promise<Bill> {
  const shares = input.shares ?? 1;
  if (!Number.isInteger(shares) || shares < 1 || shares > 50) throw new Error("A bill can be split between 1 and 50 people.");
  const currency = input.currency.toUpperCase() as Currency;
  if (!Number.isFinite(input.amount) || input.amount <= 0 || input.amount >= 1e12) throw new Error("Amount must be a positive number");
  if (!CURRENCIES.includes(currency)) throw new Error(`Unsupported currency. Use one of: ${CURRENCIES.join(", ")}`);
  const wallet = (await db().query<{ payout_wallet: string | null }>("select payout_wallet from users where telegram_id = $1", [input.creatorId])).rows[0]?.payout_wallet;
  if (!wallet) throw new Error("Set where you get paid first: send /wallet followed by your Solana address.");
  const ref = randomBytes(6).toString("base64url");
  const { rows } = await db().query<Row>(
    `insert into bills (ref, creator_id, amount, currency, note, merchant_wallet, shares, chat_id) values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
    [ref, input.creatorId, input.amount.toFixed(2), currency, (input.note ?? "").slice(0, 200), wallet, shares, input.chatId ?? null],
  );
  return toBill(rows[0]!);
}

export async function getBill(ref: string): Promise<Bill | undefined> {
  const { rows } = await db().query<Row>("select * from bills where ref = $1", [ref]);
  return rows[0] && toBill(rows[0]);
}

export async function setBillMessage(ref: string, chatId: number, messageId: number) {
  await db().query("update bills set chat_id = $2, message_id = $3 where ref = $1", [ref, chatId, messageId]);
}

export interface Payer { id: number; name: string }

/** Who has paid their share so far, oldest first. */
export async function billPayers(ref: string): Promise<Payer[]> {
  const { rows } = await db().query<{ id: string; username: string | null; first_name: string | null }>(
    `select u.telegram_id as id, u.username, u.first_name from quotes q join users u on u.telegram_id = q.payer_id
     where q.bill_ref = $1 and q.status = 'confirmed' order by q.created_at`, [ref]);
  return rows.map((r) => ({ id: Number(r.id), name: r.first_name || r.username || "Someone" }));
}
