import Coingecko from "@coingecko/coingecko-typescript";
import { num, type Maybe } from "./format.js";
import { trackedFetch } from "./usage.js";
import { takeaway } from "./takeaway.js";
import type { Point, Range } from "./chart.js";

export interface Stock {
  id: string;
  symbol: string;
  name: string;
  image: string | null;
  address: string;
  price: Maybe;
  change24h: Maybe;
  change7d: Maybe;
  volume24h: Maybe;
  liquidity: Maybe;
  takeaway: string;
}

let client: Coingecko | undefined;
const sdk = (): Coingecko => {
  if (client) return client;
  const key = process.env.COINGECKO_API_KEY;
  const common = { timeout: 15_000, maxRetries: 2, fetch: trackedFetch };
  return (client = new Coingecko(
    process.env.COINGECKO_PLAN === "pro" ? { ...common, proAPIKey: key, environment: "pro" } : { ...common, demoAPIKey: key, environment: "demo" },
  ));
};

const store = new Map<string, { at: number; value: unknown }>();
const inflight = new Map<string, Promise<unknown>>();

/** Cache with a time limit. Concurrent callers share one request, and if CoinGecko fails the last good copy is served. */
export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const p = load()
    .then((value) => { store.set(key, { at: Date.now(), value }); return value; })
    .catch((e) => { if (hit) return hit.value as T; throw e; })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

const CATEGORY = "xstocks-ecosystem";

/** coin id -> Solana mint, from CoinGecko's own platform data. One call covers every coin. */
const solanaMints = () =>
  cached("platforms", 6 * 3600_000, async () => {
    const list = (await sdk().coins.list.get({ include_platform: true })) as { id: string; platforms?: Record<string, string> }[];
    const m = new Map<string, string>();
    for (const c of list) if (c.platforms?.solana) m.set(c.id, c.platforms.solana);
    return m;
  });

export const listStocks = () =>
  cached("stocks", 60_000, async (): Promise<Stock[]> => {
    const [markets, mints] = await Promise.all([
      (sdk().coins.markets.get({ vs_currency: "usd", category: CATEGORY, per_page: 250, price_change_percentage: "24h,7d" }) as unknown) as Promise<Record<string, unknown>[]>,
      solanaMints(),
    ]);
    const onSolana = markets.filter((c) => mints.has(String(c.id)));

    // Onchain price, pool liquidity and volume for up to 30 mints per request.
    const onchain = new Map<string, { price: Maybe; liquidity: Maybe; volume: Maybe }>();
    for (let i = 0; i < onSolana.length; i += 30) {
      const batch = onSolana.slice(i, i + 30).map((c) => mints.get(String(c.id))!);
      try {
        const r = (await sdk().onchain.networks.tokens.multi.getAddresses(batch.join(","), { network: "solana" })) as {
          data: { attributes: { address: string; price_usd?: string; total_reserve_in_usd?: string; volume_usd?: { h24?: string } } }[];
        };
        for (const d of r.data) onchain.set(d.attributes.address, { price: num(d.attributes.price_usd), liquidity: num(d.attributes.total_reserve_in_usd), volume: num(d.attributes.volume_usd?.h24) });
      } catch (e) {
        console.error("onchain batch failed:", e instanceof Error ? e.message : e);
      }
    }

    return onSolana.map((c) => {
      const address = mints.get(String(c.id))!;
      const oc = onchain.get(address);
      const facts = {
        symbol: String(c.symbol),
        change24h: num(c.price_change_percentage_24h_in_currency ?? c.price_change_percentage_24h),
        change7d: num(c.price_change_percentage_7d_in_currency),
        volume24h: oc?.volume ?? num(c.total_volume),
        liquidity: oc?.liquidity ?? null,
      };
      return { id: String(c.id), name: String(c.name), image: typeof c.image === "string" ? c.image : null, address, price: oc?.price ?? num(c.current_price), ...facts, takeaway: takeaway(facts) };
    }).sort((a, b) => (b.volume24h ?? -1) - (a.volume24h ?? -1));
  });

export const findStock = async (key: string) => {
  const k = key.toLowerCase();
  return (await listStocks()).find((s) => s.symbol.toLowerCase() === k || s.id === k);
};

const SERIES: Record<Range, { timeframe: "hour" | "day"; limit: number }> = {
  "24h": { timeframe: "hour", limit: 24 },
  "7d": { timeframe: "day", limit: 7 },
  "30d": { timeframe: "day", limit: 30 },
  "90d": { timeframe: "day", limit: 90 },
};

/** Closing prices from the onchain OHLCV, oldest first. */
export const priceSeries = (address: string, range: Range) =>
  cached(`ohlcv:${address}:${range}`, 5 * 60_000, async (): Promise<Point[]> => {
    const { timeframe, limit } = SERIES[range];
    const r = (await sdk().onchain.networks.tokens.ohlcv.getTimeframe(timeframe, { network: "solana", token_address: address, limit })) as {
      data: { attributes: { ohlcv_list: number[][] } };
    };
    return r.data.attributes.ohlcv_list
      .filter((row) => Number.isFinite(row[0]) && Number.isFinite(row[4]))
      .map((row) => ({ t: row[0]!, c: row[4]! }))
      .sort((a, b) => a.t - b.t);
  });

export interface Detail {
  holders: Maybe;
  holdersChange7d: Maybe;
  topPool: { name: string; reserveUsd: Maybe; share: Maybe } | null;
}

/** Extra CoinGecko onchain detail for one stock: holder count and its 7-day change, and where most of the liquidity sits. */
export const stockDetail = (address: string) =>
  cached(`detail:${address}`, 10 * 60_000, async (): Promise<Detail> => {
    const [h, p] = await Promise.allSettled([
      sdk().onchain.networks.tokens.holdersChart.get(address, { network: "solana", days: "7" }) as unknown as Promise<{ data: { attributes: { token_holders_list: unknown } } }>,
      sdk().onchain.networks.tokens.pools.get(address, { network: "solana" }) as unknown as Promise<{ data: { attributes: { name: string; reserve_in_usd?: string } }[] }>,
    ]);
    let holders: Maybe = null, holdersChange7d: Maybe = null;
    if (h.status === "fulfilled") {
      const list = h.value.data.attributes.token_holders_list;
      // Each entry is [timestamp, holders]; tolerate a string payload by treating it as missing.
      if (Array.isArray(list) && list.length >= 2) {
        const first = num((list[0] as unknown[])[1]), last = num((list[list.length - 1] as unknown[])[1]);
        holders = last;
        holdersChange7d = first && last !== null ? ((last - first) / first) * 100 : null;
      }
    }
    let topPool: Detail["topPool"] = null;
    if (p.status === "fulfilled" && p.value.data.length) {
      const pools = p.value.data.map((x) => ({ name: x.attributes.name, reserve: num(x.attributes.reserve_in_usd) }));
      const total = pools.reduce((s, x) => s + (x.reserve ?? 0), 0);
      const top = pools.reduce((a, b) => ((b.reserve ?? -1) > (a.reserve ?? -1) ? b : a));
      topPool = { name: top.name, reserveUsd: top.reserve, share: total > 0 && top.reserve !== null ? (top.reserve / total) * 100 : null };
    }
    return { holders, holdersChange7d, topPool };
  });

export interface Candle { t: number; c: number; v: number }

/** Daily candles with volume, oldest first. Two weeks of them show this week's trading against last week's. */
export const dailyCandles = (address: string, days = 14) =>
  cached(`candles:${address}:${days}`, 30 * 60_000, async (): Promise<Candle[]> => {
    const r = (await sdk().onchain.networks.tokens.ohlcv.getTimeframe("day", { network: "solana", token_address: address, limit: days })) as unknown as {
      data: { attributes: { ohlcv_list: number[][] } };
    };
    return r.data.attributes.ohlcv_list
      .filter((row) => Number.isFinite(row[0]) && Number.isFinite(row[4]))
      .map((row) => ({ t: row[0]!, c: row[4]!, v: Number.isFinite(row[5]) ? row[5]! : 0 }))
      .sort((a, b) => a.t - b.t);
  });
