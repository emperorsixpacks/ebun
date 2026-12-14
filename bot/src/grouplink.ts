/**
 * A link to a bill's message in the group it was posted in, so the person paying can open the group and check it is real.
 * Public groups link by username. Private supergroups link by id, which only opens for people already in the group.
 * An old-style basic group has no message links at all, so this returns undefined.
 */
export function groupMessageLink(chatId: number, messageId: number | null, username?: string): string | undefined {
  if (messageId === null) return undefined;
  if (username) return `https://t.me/${username}/${messageId}`;
  const id = String(chatId);
  return id.startsWith("-100") ? `https://t.me/c/${id.slice(4)}/${messageId}` : undefined;
}
