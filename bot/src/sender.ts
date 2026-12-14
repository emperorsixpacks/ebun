/** Telegram HTML needs these three characters escaped in text and attribute values. */
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface Sender { id: number; name: string; username?: string | null }

/**
 * The person who sent a bill, as a link the receiver can tap to open their profile and check it is who they think it is.
 * A username links on t.me, which always opens. Without one it falls back to a profile link by id, which opens for people Telegram already knows.
 */
export function senderHtml(s: Sender): string {
  const href = s.username ? `https://t.me/${s.username}` : `tg://user?id=${s.id}`;
  return `<a href="${esc(href)}">${esc(s.name)}</a>${s.username ? ` (@${esc(s.username)})` : ""}`;
}
