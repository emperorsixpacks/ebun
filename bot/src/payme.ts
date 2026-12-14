import { CURRENCIES } from "@ebun/api";

/** Words people use for a currency. The three-letter code always works. */
const WORDS: Record<string, string> = { dollar: "USD", dollars: "USD", bucks: "USD", naira: "NGN", euro: "EUR", euros: "EUR", pound: "GBP", pounds: "GBP", ringgit: "MYR", peso: "PHP", pesos: "PHP" };
const AMOUNT = String.raw`(\d[\d,]*(?:\.\d+)?)\s*([km])?`;
const CURRENCY = String.raw`([a-z]{3,8})`;

const currencyOf = (word: string): string | null => {
  const w = word.toLowerCase();
  const code = WORDS[w] ?? w.toUpperCase();
  return (CURRENCIES as readonly string[]).includes(code) ? code : null;
};

export interface PayRequest { amount: number; currency: string; note: string }

/**
 * What somebody types after scanning a pay-me code: "15000 NGN lunch", "5k naira design work", "NGN 20000".
 * Returns null when it can't be read, so the bot can ask again instead of guessing.
 */
export function parsePayRequest(text: string): PayRequest | null {
  // "$50 logo" means 50 USD.
  const t = text.trim().replace(/^\$\s*(\d[\d,]*(?:\.\d+)?\s*[km]?)\s*/i, "$1 USD ");
  const m = new RegExp(`^${AMOUNT}\\s*${CURRENCY}\\b\\s*(.*)$`, "i").exec(t) ?? new RegExp(`^${CURRENCY}\\s*${AMOUNT}\\b\\s*(.*)$`, "i").exec(t);
  if (!m) return null;
  const swapped = /^[a-z]/i.test(t);
  const [num, suffix, word, rest] = swapped ? [m[2]!, m[3], m[1]!, m[4]!] : [m[1]!, m[2], m[3]!, m[4]!];
  const currency = currencyOf(word);
  const base = Number(num.replaceAll(",", ""));
  const amount = base * (suffix?.toLowerCase() === "k" ? 1_000 : suffix?.toLowerCase() === "m" ? 1_000_000 : 1);
  if (!currency || !Number.isFinite(amount) || amount <= 0) return null;
  return { amount, currency, note: rest.replace(/^(for|-|:)\s+/i, "").trim().slice(0, 80) };
}

/** Somebody who has scanned a code and is about to say how much. Kept in memory: it only needs to last a few minutes. */
export interface Pending { payeeId: number; name: string; until: number; tries: number }
export const PENDING_MINUTES = 10;
export const MAX_TRIES = 3;
/** Requests one person may make per hour, so a code can't be used to flood somebody with bills. */
export const MAX_PER_HOUR = 5;

export function allowed(history: number[], now: number): { ok: boolean; kept: number[] } {
  const kept = history.filter((t) => now - t < 3_600_000);
  return { ok: kept.length < MAX_PER_HOUR, kept };
}
