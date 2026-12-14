import type { Slot } from "@ebun/api";

export interface KnownUser { telegramId: number; username: string | null }

/**
 * Who a bill's named people are. A person the bot has met (they pressed Start at some point) can be messaged directly.
 * Telegram does not let a bot message anyone else, so those are listed for the creator to send the link to by hand.
 */
export function planNotifications(slots: Pick<Slot, "label" | "amount" | "userId" | "username" | "status">[], known: KnownUser[], creatorId: number) {
  const reach: { telegramId: number; label: string; amount: number }[] = [];
  const manual: string[] = [];
  const seen = new Set<string>();
  for (const s of slots) {
    if (s.status !== "open" || (s.userId === null && s.username === null)) continue;
    if (s.userId === creatorId) continue;
    const who = s.userId !== null ? known.find((k) => k.telegramId === s.userId) : known.find((k) => k.username?.toLowerCase() === s.username);
    const key = who ? `id${who.telegramId}` : `n${s.username ?? s.userId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (who && who.telegramId !== creatorId) reach.push({ telegramId: who.telegramId, label: s.label, amount: s.amount });
    else if (!who) manual.push(s.username ? `@${s.username}` : s.label);
  }
  return { reach, manual };
}
