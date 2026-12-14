/**
 * AppKit opens a wallet with `scheme://wc?uri=<link>`. On Android inside Telegram it encodes <link> a second time,
 * so a wallet that decodes once is handed `wc%3A…` and refuses it ("Missing or invalid. pair() uri").
 * This puts the link back to the normal single encoding. A link that is already single-encoded is left alone.
 */
export function singleEncoded<T extends { redirect: string; redirectUniversalLink?: string }>(link: T): T {
  const fix = (u: string) => u.replace(/([?&]uri=)(wc%253A[^&]*)/i, (_, key: string, value: string) => key + decodeURIComponent(value));
  return { ...link, redirect: fix(link.redirect), ...(link.redirectUniversalLink ? { redirectUniversalLink: fix(link.redirectUniversalLink) } : {}) };
}
