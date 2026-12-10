import type { Bill, Payer } from "./bills.js";
import { env } from "./env.js";

const n = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** The text of a bill message. For a split it shows each person's share and who has paid. */
export function billCard(bill: Bill, payers: Payer[]): string {
  const title = `${bill.note || "Payment request"}`;
  if (bill.shares === 1) {
    return `${title}\n${n(bill.amount)} ${bill.currency}\n${bill.status === "paid" ? "✅ Paid" : bill.status === "cancelled" ? "Cancelled" : "Waiting for payment"}`;
  }
  const paid = Math.min(payers.length, bill.shares);
  const bar = "✅".repeat(paid) + "⬜".repeat(bill.shares - paid);
  const who = payers.length ? `\nPaid: ${payers.map((p) => p.name).join(", ")}` : "";
  const state = bill.status === "paid" ? "\nAll paid, thank you." : "";
  return `${title}\n${n(bill.amount)} ${bill.currency} split ${bill.shares} ways: ${n(bill.shareAmount)} each\n${bar}  ${paid} of ${bill.shares} paid${who}${state}`;
}

let username: string | undefined;
async function botUsername(): Promise<string | undefined> {
  if (username) return username;
  const token = env().BOT_TOKEN;
  if (!token) return undefined;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(8_000) });
    username = ((await res.json()) as { result?: { username?: string } }).result?.username;
  } catch { /* the card still updates, only without the button */ }
  return username;
}

/** Edit the group's card in place. Best effort: a deleted message or a missing right must never break a payment. */
export async function refreshCard(bill: Bill, payers: Payer[]): Promise<void> {
  const token = env().BOT_TOKEN;
  if (!token || bill.chatId === null || bill.messageId === null) return;
  const user = await botUsername();
  const open = bill.status === "open" && user;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: bill.chatId, message_id: bill.messageId, text: billCard(bill, payers),
        reply_markup: { inline_keyboard: open ? [[{ text: "Pay my share", url: `https://t.me/${user}?start=${bill.ref}` }]] : [] },
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) console.error("Card refresh failed:", res.status);
  } catch (e) { console.error("Card refresh failed:", e); }
}
