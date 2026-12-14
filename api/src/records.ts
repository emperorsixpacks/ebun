import { db } from "./db.js";

export interface PaymentRecord {
  ref: string; note: string; currency: string; amount: number;
  /** Who paid, and who was paid. */
  payer: string; payee: string;
  /** What the payer paid with, e.g. BONK, or null for payments made before we kept it. */
  token: string | null; tokenAmount: number | null;
  /** USDC that reached the recipient. */
  usdc: number;
  signature: string | null; at: Date;
}

/** Plain English for one payment, used by the creator's alert and the history list. */
export function describePayment(p: Pick<PaymentRecord, "payer" | "payee" | "token" | "tokenAmount" | "usdc" | "amount" | "currency" | "note">): string {
  const n = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: v < 1 ? 6 : 2 });
  const withToken = p.token === "USDC" || p.token === null || p.tokenAmount === null ? p.token ?? "a token" : `${n(p.tokenAmount)} ${p.token}`;
  return `${p.payer} paid ${n(p.amount)} ${p.currency}${p.note ? ` for ${p.note}` : ""} with ${withToken}. ${p.payee} received ${n(p.usdc)} USDC.`;
}

/**
 * A person's confirmed payments, newest first. `received` are bills they made, `sent` are bills they paid.
 * `search` matches the note, the other person's name, or the token used (case ignored).
 */
export async function listPayments(userId: number, o: { direction?: "received" | "sent"; search?: string; limit?: number } = {}): Promise<PaymentRecord[]> {
  const sent = o.direction === "sent";
  const like = o.search?.trim() ? `%${o.search.trim().replace(/[%_\\]/g, "\\$&")}%` : null;
  const { rows } = await db().query<{
    ref: string; note: string; currency: string; slot_amount: string; payer: string | null; payee: string | null;
    input_symbol: string | null; in_amount: string; input_decimals: number | null; usdc_required: string; signature: string | null; at: Date;
  }>(
    `select b.ref, b.note, b.currency, s.amount as slot_amount,
            coalesce(pu.first_name, '@' || pu.username) as payer, coalesce(cu.first_name, '@' || cu.username) as payee,
            q.input_symbol, q.in_amount, q.input_decimals, q.usdc_required, q.signature, coalesce(q.confirmed_at, q.created_at) as at
       from quotes q
       join bills b on b.ref = q.bill_ref
       join bill_slots s on s.id = q.slot_id
       left join users pu on pu.telegram_id = q.payer_id
       left join users cu on cu.telegram_id = b.creator_id
      where q.status = 'confirmed' and ${sent ? "q.payer_id" : "b.creator_id"} = $1
        and ($2::text is null or b.note ilike $2 or coalesce(pu.first_name,'') ilike $2 or coalesce(pu.username,'') ilike $2
             or coalesce(cu.first_name,'') ilike $2 or coalesce(q.input_symbol,'') ilike $2)
      order by at desc limit $3`,
    [userId, like, Math.min(Math.max(o.limit ?? 10, 1), 25)],
  );
  return rows.map((r) => ({
    ref: r.ref, note: r.note, currency: r.currency, amount: Number(r.slot_amount),
    payer: r.payer ?? "Someone", payee: r.payee ?? "Someone",
    token: r.input_symbol,
    tokenAmount: r.input_decimals === null ? null : Number(r.in_amount) / 10 ** r.input_decimals,
    usdc: Number(r.usdc_required) / 1e6, signature: r.signature, at: r.at,
  }));
}
