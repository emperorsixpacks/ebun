import { BILL_TTL_MINUTES, getBill, isExpired, getMembers, getSlots, shortAddress, type Bill, type Member, type Slot } from "./bills.js";
import { env } from "./env.js";

const n = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
const done = (s: Slot) => s.status === "paid" || s.status === "covered";

/** The text of a bill message: the total, then who has paid and who still owes. */
export function billCard(bill: Bill, slots: Slot[], members: Member[] = []): string {
  const title = bill.note || "Payment request";
  // When the money goes somewhere other than the creator, say where, so nobody is surprised.
  const to = bill.paysOther && bill.merchantWallet ? `\nPaid out to wallet ${shortAddress(bill.merchantWallet)}` : "";
  const total = `${n(bill.amount)} ${bill.currency}${to}`;

  if (bill.status === "collecting") {
    const who = members.length ? members.map((m) => m.name).join(", ") : "nobody yet";
    return `${title}\n${total}, split between whoever joins\nIn (${members.length}): ${who}\n\nTap Join to be part of it. ${"The host taps Lock & split when everyone is in."}`;
  }

  const finished = bill.status === "paid" ? "\n✅ All paid, thank you." : bill.status === "cancelled" ? "\nCancelled" : isExpired(bill) ? "\n⌛ Expired. Ask for a new one." : "";
  if (slots.length <= 1) {
    // A bill reserved for one tagged person says who it is for.
    const who = slots[0]?.label && slots[0].status !== "covered" ? `\nFor ${slots[0].label}` : "";
    return `${title}\n${total}${who}${finished || `\nWaiting for payment. Good for ${BILL_TTL_MINUTES} minutes.`}`;
  }

  // The host's own share is covered, not paid. It is shown but never counted, so "1 of 2 paid" means one person really paid.
  const payers = slots.filter((s) => s.status !== "covered");
  const paid = payers.filter(done).length;
  const named = slots.some((s) => s.label && s.status !== "covered");
  if (bill.mode === "equal" && !named) {
    const bar = payers.map((s) => (done(s) ? "✅" : "⬜")).join("");
    const names = payers.filter(done).map((s) => s.payerName || s.label).filter(Boolean);
    return `${title}\n${total} split ${slots.length} ways: ${n((payers[0] ?? slots[0]!).amount)} each\n${bar}  ${paid} of ${payers.length} paid${names.length ? `\nPaid: ${names.join(", ")}` : ""}${finished}`;
  }
  // Custom and join-first splits list each person with their own amount.
  const lines = slots.map((s) => s.status === "covered"
    ? `➖ ${s.label || s.payerName || `Share ${s.position}`}: ${n(s.amount)} (host, nothing to pay)`
    : `${done(s) ? "✅" : "⬜"} ${s.label || s.payerName || `Share ${s.position}`}: ${n(s.amount)}`);
  return `${title}\n${total}: ${paid} of ${payers.length} paid\n${lines.join("\n")}${finished}`;
}

/** Is any open share reserved for a particular person? Then the Pay button checks who is pressing it. */
export const reserved = (slots: Slot[]) => slots.some((s) => s.status === "open" && (s.userId !== null || s.username !== null));

/**
 * Buttons under a card. Group chats can't open Mini Apps from a button, so paying is a link into the bot.
 * On a bill reserved for specific people the button is a check instead: Telegram can't hide a button from some
 * people in a chat, so we answer the wrong person with who the bill is for.
 */
export function cardKeyboard(bill: Bill, botUsername: string, slots: Slot[] = [], webappUrl?: string) {
  if (bill.status === "collecting") {
    return [[{ text: "Join", callback_data: `join:${bill.ref}` }, { text: "Lock & split", callback_data: `lock:${bill.ref}` }]];
  }
  if (bill.status === "open" && !isExpired(bill)) {
    // In a private chat the Pay button opens the app directly, with no detour through /start. Telegram allows that only in private chats.
    const privateChat = bill.chatId !== null && bill.chatId > 0 && !bill.inlineMessageId;
    // "My share" only makes sense when the bill is split between several people.
    const text = slots.length === 1 ? "Pay" : "Pay my share";
    const pay = reserved(slots) ? { text, callback_data: `pay:${bill.ref}` }
      : webappUrl && privateChat ? { text, web_app: { url: `${webappUrl}/?bill=${bill.ref}` } }
      : { text, url: `https://t.me/${botUsername}?start=${bill.ref}` };
    return [[pay], [{ text: "QR code", callback_data: `qr:${bill.ref}` }]];
  }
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
        reply_markup: { inline_keyboard: user ? cardKeyboard(bill, user, slots, process.env.WEBAPP_URL?.replace(/\/$/, "")) : [] },
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) console.error("Card refresh failed:", res.status, (await res.text()).slice(0, 120));
  } catch (e) { console.error("Card refresh failed:", e); }
}
