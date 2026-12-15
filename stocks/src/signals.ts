import { pct, usd } from "./format.js";
import type { Candle, Profile, Stock } from "./data.js";
import type { Detail } from "./data.js";

/**
 * A signal is one observation about a stock, worked out by a fixed rule from CoinGecko's numbers.
 * It describes what already happened. It never predicts, and `facts` holds the numbers that triggered it.
 */
export interface Signal {
  kind: "move" | "hour" | "buying" | "selling" | "divergence" | "turnover" | "thin" | "volume" | "holders" | "high";
  /** "watch" is worth a look now; "note" is background. Only "watch" signals are sent as alerts. */
  level: "watch" | "note";
  text: string;
}

/** The thresholds in one place, so they are easy to read, test and change. */
export const LIMITS = {
  bigMove24h: 5, // percent
  bigMove1h: 2,
  minTransactions: 100, // buys + sells before buying or selling pressure means anything
  lopsided: 0.62, // share of transactions
  turnover: 1.5, // 24h volume as a multiple of pool liquidity. Under this is ordinary for thin tokenized-stock pools, so it is not news
  thinLiquidity: 250_000,
  volumeSpike: 2, // today against the average of the six days before
  holdersMove: 2, // percent over 7 days
  nearHigh: 3, // percent from the all-time high
  farFromHigh: 30,
} as const;

const abs = (v: number) => Math.abs(v);
const dir = (v: number) => (v >= 0 ? "up" : "down");
const n = (v: number) => v.toLocaleString("en-US");
const sym = (s: Pick<Stock, "symbol">) => s.symbol.toUpperCase();

/** Signals that need only the stock list: moves, who is buying or selling, trading against liquidity, thin pools. */
export function listSignals(s: Stock): Signal[] {
  const out: Signal[] = [];
  const S = sym(s);
  // In a pool this small a 99% "move" is usually one trade or a broken pool, not news. Say the pool is thin and nothing else.
  if (s.liquidity !== null && s.liquidity < LIMITS.thinLiquidity) return [{ kind: "thin", level: "note", text: `Liquidity is thin (${usd(s.liquidity)}): its price moves aren't reliable and large trades will move the price` }];
  if (s.change24h !== null && abs(s.change24h) >= LIMITS.bigMove24h) out.push({ kind: "move", level: "watch", text: `${S} is ${dir(s.change24h)} ${pct(abs(s.change24h)).replace("+", "")} in 24h` });
  if (s.change1h !== null && abs(s.change1h) >= LIMITS.bigMove1h) out.push({ kind: "hour", level: "watch", text: `${S} moved ${pct(s.change1h)} in the last hour` });

  const p = s.pressure24h;
  if (p && p.buys + p.sells >= LIMITS.minTransactions) {
    const share = p.buys / (p.buys + p.sells);
    const split = `${n(p.buys)} buys against ${n(p.sells)} sells`;
    if (s.change24h !== null && s.change24h <= -2 && p.buyers > p.sellers) out.push({ kind: "divergence", level: "watch", text: `${S} is down ${pct(abs(s.change24h)).replace("+", "")} but ${n(p.buyers)} buyers outnumber ${n(p.sellers)} sellers` });
    else if (s.change24h !== null && s.change24h >= 2 && p.sellers > p.buyers) out.push({ kind: "divergence", level: "watch", text: `${S} is up ${pct(s.change24h).replace("+", "")} but ${n(p.sellers)} sellers outnumber ${n(p.buyers)} buyers` });
    if (share >= LIMITS.lopsided) out.push({ kind: "buying", level: "note", text: `Buying dominated: ${split} in 24h` });
    else if (share <= 1 - LIMITS.lopsided) out.push({ kind: "selling", level: "note", text: `Selling dominated: ${n(p.sells)} sells against ${n(p.buys)} buys in 24h` });
  }

  if (s.volume24h !== null && s.liquidity !== null && s.liquidity > 0 && s.volume24h / s.liquidity >= LIMITS.turnover)
    out.push({ kind: "turnover", level: "watch", text: `${S} traded ${(s.volume24h / s.liquidity).toFixed(1)}x its pool liquidity today, so the price can jump` });
  return out;
}

/** Signals that need more history: volume against its recent average, holder growth, and distance from the all-time high. */
export function deepSignals(s: Stock, extra: { candles?: Candle[]; detail?: Detail; profile?: Profile }): Signal[] {
  const out: Signal[] = [];
  const S = sym(s);
  const days = extra.candles ?? [];
  if (days.length >= 4) {
    const today = days[days.length - 1]!.v;
    const before = days.slice(-7, -1);
    const avg = before.reduce((a, d) => a + d.v, 0) / before.length;
    if (avg > 0 && today / avg >= LIMITS.volumeSpike) out.push({ kind: "volume", level: "watch", text: `Trading volume is ${(today / avg).toFixed(1)}x its average of the previous ${before.length} days (${usd(today)} against ${usd(avg)} a day)` });
  }
  const hc = extra.detail?.holdersChange7d ?? null;
  if (hc !== null && abs(hc) >= LIMITS.holdersMove) out.push({ kind: "holders", level: "note", text: `Holders are ${dir(hc)} ${pct(abs(hc)).replace("+", "")} this week${extra.detail?.holders ? `, to ${n(Math.round(extra.detail.holders))}` : ""}` });
  const ath = extra.profile?.athChangePct ?? null;
  if (ath !== null) {
    if (ath >= -LIMITS.nearHigh) out.push({ kind: "high", level: "note", text: `${S} is within ${abs(ath).toFixed(1)}% of its all-time high` });
    else if (ath <= -LIMITS.farFromHigh) out.push({ kind: "high", level: "note", text: `${S} is ${abs(ath).toFixed(1)}% below its all-time high` });
  }
  return out;
}

/** Everything worth saying about a stock, "watch" first. */
export function signalsFor(s: Stock, extra: Parameters<typeof deepSignals>[1] = {}): Signal[] {
  return [...listSignals(s), ...deepSignals(s, extra)].sort((a, b) => (a.level === b.level ? 0 : a.level === "watch" ? -1 : 1));
}

/** How much there is to look at: real price moves and price-against-buyers count most, bare turnover least. */
const strength = (s: Stock, signals: Signal[]) =>
  signals.filter((x) => x.kind !== "turnover").length * 100 + signals.length * 10 + Math.abs(s.change24h ?? 0) + Math.abs(s.change1h ?? 0) * 2;

/** The stocks with the most to look at right now, most "watch" signals first. Only stocks with at least one are returned. */
/**
 * The stocks that moved most over 7 days, biggest first, leaving out pools under the thin-liquidity line (and any with no
 * liquidity figure): a -30% on a pool nobody trades is noise, not a story.
 */
export function biggestWeekMoves(stocks: Stock[], limit = 8): Stock[] {
  return stocks
    .filter((s) => s.change7d !== null && s.liquidity !== null && s.liquidity >= LIMITS.thinLiquidity)
    .sort((a, b) => Math.abs(b.change7d!) - Math.abs(a.change7d!))
    .slice(0, limit);
}

export function whatsMoving(stocks: Stock[], limit = 6): { stock: Stock; signals: Signal[] }[] {
  return stocks
    .map((stock) => ({ stock, signals: listSignals(stock).filter((x) => x.level === "watch") }))
    .filter((x) => x.signals.length)
    .sort((a, b) => strength(b.stock, b.signals) - strength(a.stock, a.signals))
    .slice(0, limit);
}
