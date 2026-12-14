import { num, type Maybe } from "./format.js";

type Raw = Record<string, unknown> | undefined | null;
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const int = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Who traded in a window: counts of buy and sell transactions and of distinct buyers and sellers. */
export interface Pressure { buys: number; sells: number; buyers: number; sellers: number }

export interface PoolFacts {
  change1h: Maybe;
  change24h: Maybe;
  pressure24h: Pressure | null;
  pressure1h: Pressure | null;
  createdAt: string | null;
}

const pressureOf = (w: unknown): Pressure | null => {
  const t = obj(w);
  const [buys, sells, buyers, sellers] = [int(t.buys), int(t.sells), int(t.buyers), int(t.sellers)];
  return buys === null || sells === null || buyers === null || sellers === null ? null : { buys, sells, buyers, sellers };
};

/** The useful parts of a pool's attributes from CoinGecko's onchain data: price change, buying and selling, and age. */
export function parsePool(attrs: Raw): PoolFacts {
  const a = obj(attrs), change = obj(a.price_change_percentage), tx = obj(a.transactions);
  return {
    change1h: num(change.h1 as string), change24h: num(change.h24 as string),
    pressure24h: pressureOf(tx.h24), pressure1h: pressureOf(tx.h1),
    createdAt: typeof a.pool_created_at === "string" ? a.pool_created_at : null,
  };
}

/** One plain sentence on whether buying or selling dominated, or null when there was too little trading to say. */
export function pressureSentence(p: Pressure | null, window = "24h"): string | null {
  if (!p || p.buys + p.sells < 40) return null;
  const ratio = p.buys / Math.max(1, p.sells);
  if (ratio >= 1.25) return `Buys outnumbered sells ${p.buys.toLocaleString("en-US")} to ${p.sells.toLocaleString("en-US")} in ${window}`;
  if (ratio <= 0.8) return `Sells outnumbered buys ${p.sells.toLocaleString("en-US")} to ${p.buys.toLocaleString("en-US")} in ${window}`;
  return `Buying and selling were balanced in ${window} (${p.buys.toLocaleString("en-US")} buys, ${p.sells.toLocaleString("en-US")} sells)`;
}

const flag = (v: unknown): boolean | null => (v === "yes" || v === true ? true : v === "no" || v === false ? false : null);

/** CoinGecko's token info: safety score and its parts, holder spread, and what the issuer can still do with the token. */
export interface TokenProfile {
  gtScore: Maybe;
  gtDetails: { pool: Maybe; transaction: Maybe; creation: Maybe; info: Maybe; holders: Maybe } | null;
  holders: Maybe;
  top10Pct: Maybe;
  /** Whether more of the token can still be created, and whether holders' accounts can be frozen. null when unknown. */
  mintable: boolean | null;
  freezable: boolean | null;
  website: string | null;
  twitter: string | null;
}

export function parseTokenInfo(attrs: Raw): TokenProfile {
  const a = obj(attrs), d = obj(a.gt_score_details), h = obj(a.holders), dist = obj(h.distribution_percentage);
  const sites = Array.isArray(a.websites) ? a.websites.filter((w): w is string => typeof w === "string" && /^https?:\/\//.test(w)) : [];
  return {
    gtScore: num(a.gt_score as number),
    gtDetails: Object.keys(d).length ? { pool: num(d.pool as number), transaction: num(d.transaction as number), creation: num(d.creation as number), info: num(d.info as number), holders: num(d.holders as number) } : null,
    holders: num(h.count as number), top10Pct: num(dist.top_10 as string),
    mintable: flag(a.mint_authority), freezable: flag(a.freeze_authority),
    website: sites[0] ?? null, twitter: typeof a.twitter_handle === "string" && a.twitter_handle ? a.twitter_handle : null,
  };
}

/** The coin-level numbers a person looks for: size, rank, how far below its high, and longer moves. */
export interface CoinFacts { rank: Maybe; marketCap: Maybe; athUsd: Maybe; athChangePct: Maybe; change30d: Maybe; change1y: Maybe }

export function parseCoin(coin: Raw): CoinFacts {
  const c = obj(coin), m = obj(c.market_data);
  const usd = (k: string) => num(obj(m[k]).usd as number);
  return {
    rank: num(c.market_cap_rank as number), marketCap: usd("market_cap"), athUsd: usd("ath"), athChangePct: usd("ath_change_percentage"),
    change30d: num(m.price_change_percentage_30d as number), change1y: num(m.price_change_percentage_1y as number),
  };
}

export interface Trade { at: string; kind: "buy" | "sell"; usd: number; dex: string }

/** Recent trades of a token, newest first, ignoring dust and trades CoinGecko flags as anomalous. `kind` is from the token's side. */
export function parseTrades(list: unknown, tokenAddress: string, minUsd = 100, max = 8): Trade[] {
  if (!Array.isArray(list)) return [];
  const out: Trade[] = [];
  for (const row of list) {
    const a = obj(obj(row).attributes);
    const usd = num(a.volume_in_usd as string), at = a.block_timestamp;
    if (usd === null || usd < minUsd || a.is_anomalous === true || typeof at !== "string") continue;
    // `kind` in CoinGecko's data is from the point of view of the pair's base token. Work out the token's side from which way it moved.
    const bought = a.to_token_address === tokenAddress, sold = a.from_token_address === tokenAddress;
    if (!bought && !sold) continue;
    out.push({ at, kind: bought ? "buy" : "sell", usd, dex: typeof a.pool_dex === "string" ? a.pool_dex : "" });
  }
  return out.sort((x, y) => y.at.localeCompare(x.at)).slice(0, max);
}

export interface CategoryStat { name: string; marketCap: Maybe; change24h: Maybe; volume24h: Maybe }

/** Market-wide numbers for CoinGecko categories, by id. Missing categories are left out. */
export function parseCategories(list: unknown, ids: string[]): Record<string, CategoryStat> {
  const out: Record<string, CategoryStat> = {};
  if (!Array.isArray(list)) return out;
  for (const row of list) {
    const c = obj(row), id = String(c.id ?? "");
    if (ids.includes(id)) out[id] = { name: String(c.name ?? id), marketCap: num(c.market_cap as number), change24h: num(c.market_cap_change_24h as number), volume24h: num(c.volume_24h as number) };
  }
  return out;
}
