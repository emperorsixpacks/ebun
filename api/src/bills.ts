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
  createdAt: Date;
}

interface Row {
  ref: string; creator_id: string; amount: string; currency: Currency; note: string;
  merchant_wallet: string | null; status: Bill["status"]; created_at: Date;
}

const toBill = (r: Row): Bill => ({
  ref: r.ref, creatorId: Number(r.creator_id), amount: Number(r.amount), currency: r.currency,
  note: r.note, merchantWallet: r.merchant_wallet, status: r.status, createdAt: r.created_at,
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
export async function createBill(input: { creatorId: number; amount: number; currency: string; note?: string }): Promise<Bill> {
  const currency = input.currency.toUpperCase() as Currency;
  if (!Number.isFinite(input.amount) || input.amount <= 0 || input.amount >= 1e12) throw new Error("Amount must be a positive number");
  if (!CURRENCIES.includes(currency)) throw new Error(`Unsupported currency. Use one of: ${CURRENCIES.join(", ")}`);
  const wallet = (await db().query<{ payout_wallet: string | null }>("select payout_wallet from users where telegram_id = $1", [input.creatorId])).rows[0]?.payout_wallet;
  if (!wallet) throw new Error("Set where you get paid first: send /wallet followed by your Solana address.");
  const ref = randomBytes(6).toString("base64url");
  const { rows } = await db().query<Row>(
    `insert into bills (ref, creator_id, amount, currency, note, merchant_wallet) values ($1, $2, $3, $4, $5, $6) returning *`,
    [ref, input.creatorId, input.amount.toFixed(2), currency, (input.note ?? "").slice(0, 200), wallet],
  );
  return toBill(rows[0]!);
}

export async function getBill(ref: string): Promise<Bill | undefined> {
  const { rows } = await db().query<Row>("select * from bills where ref = $1", [ref]);
  return rows[0] && toBill(rows[0]);
}
