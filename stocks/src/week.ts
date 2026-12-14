import { type Maybe } from "./format.js";
import type { Candle, Detail, Stock } from "./data.js";

/** One stock's week, from CoinGecko only. A field is null when CoinGecko has no value. */
export interface WeekStock {
  symbol: string;
  name: string;
  price: Maybe;
  change7d: Maybe;
  /** Closing prices for the last 8 days, oldest first. */
  closes: number[];
  /** USD traded in the last 7 days, and in the 7 days before. */
  volumeNow: Maybe;
  volumePrev: Maybe;
  /** How much higher (or lower) this week's volume is than last week's, in percent. */
  volumeShift: Maybe;
  holders: Maybe;
  holdersChange: Maybe;
}

export interface WeekFacts {
  /** "Your watchlist" when built from someone's picks, otherwise "The market". */
  label: string;
  stocks: WeekStock[];
  gainer: WeekStock | null;
  loser: WeekStock | null;
  /** Biggest rise in trading volume against the week before. */
  busiest: WeekStock | null;
  /** Fastest holder growth. */
  mostHolders: WeekStock | null;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Turn a stock plus its candles and holder detail into one WeekStock. Pure, so it can be tested without the network. */
export function weekStock(s: Stock, candles: Candle[], detail?: Detail): WeekStock {
  const days = candles.slice(-14);
  const now = days.slice(-7), prev = days.slice(0, Math.max(0, days.length - 7));
  const haveBoth = now.length === 7 && prev.length === 7;
  const volumeNow = now.length ? sum(now.map((d) => d.v)) : null;
  const volumePrev = haveBoth ? sum(prev.map((d) => d.v)) : null;
  return {
    symbol: s.symbol, name: s.name, price: s.price, change7d: s.change7d,
    closes: days.slice(-8).map((d) => d.c),
    volumeNow, volumePrev,
    volumeShift: volumeNow !== null && volumePrev !== null && volumePrev > 0 ? ((volumeNow - volumePrev) / volumePrev) * 100 : null,
    holders: detail?.holders ?? null,
    holdersChange: detail?.holdersChange7d ?? null,
  };
}

const best = (xs: WeekStock[], by: (s: WeekStock) => Maybe, dir: 1 | -1): WeekStock | null => {
  const ranked = xs.filter((s) => by(s) !== null).sort((a, b) => dir * (by(b)! - by(a)!));
  return ranked[0] ?? null;
};

/** The highlights of a set of stocks' weeks. A highlight is null when nothing qualifies, so the video skips that scene. */
export function weekFacts(label: string, stocks: WeekStock[]): WeekFacts {
  const top = best(stocks, (s) => s.change7d, 1);
  const bottom = best(stocks, (s) => s.change7d, -1);
  const gainer = top && top.change7d! > 0 ? top : null;
  const loser = bottom && bottom.change7d! < 0 ? bottom : null;
  const busiest = best(stocks, (s) => s.volumeShift, 1);
  const mostHolders = best(stocks, (s) => s.holdersChange, 1);
  return {
    label, stocks, // A rise below 0 is not a gain, and a fall above 0 is not a loss.
    gainer, loser,
    busiest: busiest && busiest.volumeShift! > 0 ? busiest : null,
    mostHolders: mostHolders && mostHolders.holdersChange! > 0 ? mostHolders : null,
  };
}
