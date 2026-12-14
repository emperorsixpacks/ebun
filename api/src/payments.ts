import { db } from "./db.js";
import { claimSlot, getBill, releaseSlot } from "./bills.js";
import { refreshCard } from "./card.js";
import { env } from "./env.js";
import { HttpError } from "./errors.js";
import { notifyTelegram } from "./notify.js";
import { describePayment, listPayments } from "./records.js";
import { merchantUsdcDelta } from "./pricing.js";
import { connection } from "./solana.js";
import { verifySignedTx } from "./verify.js";

interface QuoteRow {
  id: string; slot_id: number | null; bill_ref: string; payer_id: string; payer_wallet: string; usdc_required: string; merchant_wallet: string;
  message_b64: string; expires_at: Date; signature: string | null; status: "issued" | "submitted" | "confirmed" | "failed";
}

async function loadQuote(id: string, userId: number): Promise<QuoteRow> {
  const { rows } = await db().query<QuoteRow>("select * from quotes where id = $1", [id]);
  const q = rows[0];
  if (!q || Number(q.payer_id) !== userId) throw new HttpError(404, "Quote not found.");
  return q;
}

/** Verify what the wallet signed, enforce quote expiry, then broadcast. The Mini App never talks to the chain itself. */
export async function submitQuote(a: { quoteId: string; userId: number; signedTransaction: string }): Promise<{ signature: string }> {
  const q = await loadQuote(a.quoteId, a.userId);
  if (q.status !== "issued") throw new HttpError(409, "This quote was already used.");
  if (q.expires_at.getTime() < Date.now()) throw new HttpError(410, "This quote expired. Get a new one to continue.");
  const { raw } = verifySignedTx(q.message_b64, q.payer_wallet, a.signedTransaction);

  // Take the share first, so two people can't both pay for it. Abandoned claims free themselves after a few minutes.
  if (q.slot_id === null || !(await claimSlot(q.slot_id, a.userId))) throw new HttpError(409, "Someone else just took that share. Open the bill again.");

  // Claim it atomically so a replay can't broadcast twice.
  const claimed = await db().query("update quotes set status = 'submitted' where id = $1 and status = 'issued' returning id", [q.id]);
  if (!claimed.rowCount) { await releaseSlot(q.slot_id); throw new HttpError(409, "This quote was already used."); }
  try {
    const signature = await connection().sendRawTransaction(raw, { maxRetries: 3 });
    await db().query("update quotes set signature = $2 where id = $1", [q.id, signature]);
    return { signature };
  } catch (e) {
    await db().query("update quotes set status = 'failed' where id = $1", [q.id]);
    await releaseSlot(q.slot_id);
    throw new HttpError(502, `The network rejected the payment: ${(e as Error).message.slice(0, 160)}`);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Mark the bill paid only if the chain shows the merchant's USDC balance rose by the required amount. */
export async function confirmQuote(a: { quoteId: string; userId: number }): Promise<{ status: "confirmed" | "pending" | "failed"; signature?: string }> {
  let q = await loadQuote(a.quoteId, a.userId);
  if (q.status === "confirmed") return { status: "confirmed", signature: q.signature ?? undefined };
  if (!q.signature) throw new HttpError(409, "Nothing to confirm yet.");

  for (let i = 0; i < 16; i++) {
    const tx = await connection().getTransaction(q.signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (tx) {
      const received = !tx.meta?.err && merchantUsdcDelta(tx.meta, q.merchant_wallet, env().USDC_MINT) >= BigInt(q.usdc_required);
      if (!received) { await db().query("update quotes set status = 'failed' where id = $1", [q.id]); if (q.slot_id !== null) await releaseSlot(q.slot_id); return { status: "failed" }; }
      return settle(q);
    }
    await sleep(1500);
  }
  return { status: "pending", signature: q.signature };
}

async function settle(q: QuoteRow) {
  const client = await db().connect();
  try {
    await client.query("begin");
    await client.query("update quotes set status = 'confirmed', confirmed_at = now() where id = $1", [q.id]);
    await client.query("update bill_slots set status = 'paid' where id = $1", [q.slot_id]);
    // The bill closes once no share is left to pay. Every share went straight to the merchant's wallet.
    await client.query(
      `update bills set status = 'paid', paid_signature = $2, paid_at = now()
        where ref = $1 and status = 'open'
          and not exists (select 1 from bill_slots where bill_ref = $1 and status in ('open','pending'))`,
      [q.bill_ref, q.signature]);
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally { client.release(); }

  const bill = await getBill(q.bill_ref);
  if (bill) {
    const left = (await db().query<{ n: string; total: string }>("select count(*) filter (where status in ('open','pending')) n, count(*) filter (where status <> 'covered') total from bill_slots where bill_ref = $1", [bill.ref])).rows[0]!;
    const progress = Number(left.total) > 1 ? ` (${Number(left.total) - Number(left.n)} of ${left.total} done)` : "";
    const detail = (await listPayments(bill.creatorId, { limit: 1, search: undefined }).catch(() => []))[0];
    const what = detail && detail.ref === bill.ref ? describePayment(detail) : bill.note || "Payment request";
    void notifyTelegram(bill.creatorId, `✅ Paid${progress}\n${what}\nhttps://solscan.io/tx/${q.signature}`);
    void refreshCard(bill.ref);
  }
  return { status: "confirmed" as const, signature: q.signature! };
}
