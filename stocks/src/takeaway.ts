import { pressureSentence, type Pressure } from "./analytics.js";
import { pct, usd, type Maybe } from "./format.js";

export interface Facts {
  symbol: string;
  change24h: Maybe;
  change7d: Maybe;
  volume24h: Maybe;
  liquidity: Maybe;
  /** Buying and selling in the main pool over 24h, when CoinGecko has it. */
  pressure24h?: Pressure | null;
}

/**
 * One plain sentence about a stock, written by rules from the numbers fetched.
 * Every figure in it comes straight from `facts`; if there is nothing to say it says so.
 */
export function takeaway(f: Facts): string {
  const s = f.symbol.toUpperCase();
  const parts: string[] = [];

  if (f.change24h !== null) {
    if (Math.abs(f.change24h) >= 3) parts.push(`${s} ${f.change24h > 0 ? "rose" : "fell"} ${pct(Math.abs(f.change24h)).replace("+", "")} in 24h`);
    else parts.push(`${s} is flat today (${pct(f.change24h)})`);
  }
  if (f.change7d !== null) {
    const week = Math.abs(f.change7d) < 1 ? "about level over 7 days" : `${f.change7d > 0 ? "up" : "down"} ${pct(Math.abs(f.change7d)).replace("+", "")} over 7 days`;
    parts.push(parts.length ? week : `${s} is ${week}`);
  }

  let sentence = parts.join(", ");
  if (f.volume24h !== null && f.liquidity !== null && f.liquidity > 0) {
    const turnover = f.volume24h / f.liquidity;
    if (turnover >= 0.5) sentence += `${sentence ? ". " : ""}It traded ${turnover.toFixed(1)}x its pool liquidity today, so prices may be jumpy`;
  }
  const pressure = pressureSentence(f.pressure24h ?? null);
  if (pressure) sentence += `${sentence ? ". " : `${s}: `}${pressure}`;
  if (f.liquidity !== null && f.liquidity < 250_000) {
    sentence += `${sentence ? ". " : `${s}: `}Liquidity is thin (${usd(f.liquidity)}), so large trades will move the price`;
  }
  return sentence ? `${sentence}.` : `Not enough data for a takeaway on ${s}.`;
}
