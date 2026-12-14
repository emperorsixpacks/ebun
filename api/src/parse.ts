import { CURRENCIES } from "./bills.js";

export interface InlineBill { amount: number; currency: string; note: string; shares?: number; collect?: boolean; targets?: string[]; payTo?: string }

const WORDS: [RegExp, (m: RegExpMatchArray) => Partial<InlineBill>][] = [
  [/\b(?:split(?: between| into)?\s+(\d{1,2})(?:\s+ways?)?|(\d{1,2})\s+ways?)\b/i, (m) => ({ shares: Number(m[1] ?? m[2]) })],
  [/\b(?:whoever(?:'s| is)?(?: in)?|who(?:'s| is) in|everyone who joins|join(?:ing)?|open split)\b/i, () => ({ collect: true })],
];

/**
 * Reads what someone typed after @bot, e.g. "15k NGN lunch split 4" or "60000 NGN dinner whoever's in".
 * Inline queries fire on every keystroke, so this is plain parsing, not an LLM call.
 * Returns null for an empty query and { error } while it can't be a bill yet.
 */
export function parseInlineBill(query: string): InlineBill | { error: string } | null {
  // "$50 lunch" means 50 USD.
  const q = query.trim().replace(/^\$\s*(\d[\d,]*(?:\.\d+)?[kKmM]?)\s*/, "$1 USD ");
  if (!q) return null;
  const m = q.match(/^(\d[\d,]*(?:\.\d+)?)([kKmM])?\s*([A-Za-z]{3})\b\s*(.*)$/s);
  if (!m) return { error: "Start with an amount and currency, e.g. 15000 NGN lunch" };

  const mult = { k: 1e3, m: 1e6 }[(m[2] ?? "").toLowerCase() as "k" | "m"] ?? 1;
  const amount = Math.round(Number(m[1]!.replaceAll(",", "")) * mult * 100) / 100;
  const currency = m[3]!.toUpperCase();
  if (!(CURRENCIES as readonly string[]).includes(currency)) return { error: `Currency must be one of ${CURRENCIES.join(", ")}` };
  if (!Number.isFinite(amount) || amount <= 0 || amount >= 1e12) return { error: "That amount isn't valid" };

  let note = m[4] ?? "";
  // "to <wallet address>": the money goes there instead of to whoever is making the bill.
  const payTo = note.match(/\bto\s+([1-9A-HJ-NP-Za-km-z]{32,44})\b/);
  if (payTo) note = note.replace(payTo[0], " ");
  // @names in the text are the people to charge; nobody else can pay.
  const tagged = [...new Set([...note.matchAll(/@([A-Za-z0-9_]{4,32})\b/g)].map((x) => x[1]!.toLowerCase()))];
  note = note.replace(/@[A-Za-z0-9_]{4,32}\b/g, " ");
  const out: InlineBill = { amount, currency, note: "" };
  for (const [re, read] of WORDS) {
    const hit = note.match(re);
    if (hit) { Object.assign(out, read(hit)); note = note.replace(re, " "); }
  }
  if (out.shares !== undefined && (out.shares < 2 || out.shares > 50)) return { error: "Split between 2 and 50 people" };
  if (out.shares !== undefined && out.collect) delete out.shares;
  if (payTo) out.payTo = payTo[1];
  if (tagged.length) { out.targets = tagged; delete out.collect; delete out.shares; }
  out.note = note.replace(/\s+/g, " ").trim().slice(0, 200);
  return out;
}
