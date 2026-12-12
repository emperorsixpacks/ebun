import { getBill, getMembers, getSlots, type Bill, type Member, type Slot } from "./bills.js";
import { env } from "./env.js";

const n = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
const done = (s: Slot) => s.status === "paid" || s.status === "covered";

/** The text of a bill message: the total, then who has paid and who still owes. */
export function billCard(bill: Bill, slots: Slot[], members: Member[] = []): string {
  const title = bill.note || "Payment request";
  const total = `${n(bill.amount)} ${bill.currency}`;

  if (bill.status === "collecting") {
    const who = members.length ? members.map((m) => m.name).join(", ") : "nobody yet";
    return `${title}\n${total}, split between whoever joins\nIn (${members.length}): ${who}\n\nTap Join to be part of it. ${"The host taps Lock & split when everyone is in."}`;
  }

  const finished = bill.status === "paid" ? "\n✅ All paid, thank you." : bill.status === "cancelled" ? "\nCancelled" : "";
  if (slots.length <= 1) return `${title}\n${total}${finished || "\nWaiting for payment"}`;

  const paid = slots.filter(done).length;
  const named = slots.some((s) => s.label && s.status !== "covered");
  if (bill.mode === "equal" && !named) {
    const bar = slots.map((s) => (done(s) ? "✅" : "⬜")).join("");
    const names = slots.filter(done).map((s) => s.payerName || s.label).filter(Boolean);
    return `${title}\n${total} split ${slots.length} ways: ${n(slots[0]!.amount)} each\n${bar}  ${paid} of ${slots.length} paid${names.length ? `\nPaid: ${names.join(", ")}` : ""}${finished}`;
  }
  // Custom and join-first splits list each person with their own amount.
  const lines = slots.map((s) => `${done(s) ? "✅" : "⬜"} ${s.label || s.payerName || `Share ${s.position}`}: ${n(s.amount)}${s.status === "covered" ? " (host)" : ""}`);
  return `${title}\n${total}: ${paid} of ${slots.length} paid\n${lines.join("\n")}${finished}`;
}

/** Buttons under a card. Group chats can't open Mini Apps from a button, so paying is a link into the bot. */
export function cardKeyboard(bill: Bill, botUsername: string) {
  if (bill.status === "collecting") {
    return [[{ text: "Join", callback_data: `join:${bill.ref}` }, { text: "Lock & split", callback_data: `lock:${bill.ref}` }]];
  }
  if (bill.status === "open") return [[{ text: "Pay my share", url: `https://t.me/${botUsername}?start=${bill.ref}` }]];
  return [];
}

let username: string | undefined;
export async function botUsername(): Promise<string | undefined> {
  if (username) return username;
  const token = env().BOT_TOKEN;
  if (!token) return undefined;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(8_000) });
    username = ((await res.json()) as { result?: { username?: string } }).result?.username;
  } catch { /* the card still updates, only without buttons */ }
  return username;
}

/** Re-render the group's card in place. Best effort: a deleted message or a missing right must never break a payment. */
export async function refreshCard(ref: string): Promise<void> {
  const token = env().BOT_TOKEN;
  const bill = await getBill(ref);
  if (!token || !bill) return;
  const where = bill.inlineMessageId ? { inline_message_id: bill.inlineMessageId } : bill.chatId !== null && bill.messageId !== null ? { chat_id: bill.chatId, message_id: bill.messageId } : undefined;
  if (!where) return;
  const [user, slots, members] = await Promise.all([botUsername(), getSlots(ref), getMembers(ref)]);
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...where, text: billCard(bill, slots, members),
        reply_markup: { inline_keyboard: user ? cardKeyboard(bill, user) : [] },
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) console.error("Card refresh failed:", res.status, (await res.text()).slice(0, 120));
  } catch (e) { console.error("Card refresh failed:", e); }
}
