import Coingecko from "@coingecko/coingecko-typescript";
import { trackedFetch } from "@ebun/stocks";
import { env } from "./env.js";
import { HttpError } from "./errors.js";
import type { Safety } from "./risk.js";

let client: Coingecko | undefined;
function sdk(): Coingecko {
  if (client) return client;
  const e = env();
  const common = { timeout: 10_000, maxRetries: 2, fetch: trackedFetch };
  return (client = new Coingecko(
    e.COINGECKO_PLAN === "pro"
      ? { ...common, proAPIKey: e.COINGECKO_API_KEY, environment: "pro" }
      : { ...common, demoAPIKey: e.COINGECKO_API_KEY, environment: "demo" },
  ));
}

const recent = new Map<string, { at: number; value: unknown }>();
const running = new Map<string, Promise<unknown>>();

/**
 * Share a CoinGecko answer for a few seconds, and share one request between callers who ask at the same moment.
 * Unlike a long-lived cache it never serves an old answer when CoinGecko fails: a stale price must not end up in a quote.
 */
export function brief<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = recent.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return Promise.resolve(hit.value as T);
  const inflight = running.get(key);
  if (inflight) return inflight as Promise<T>;
  const p = load().then((value) => { recent.set(key, { at: Date.now(), value }); return value; }).finally(() => running.delete(key));
  running.set(key, p);
  return p;
}

const unavailable = (e: unknown) => {
  console.error("CoinGecko request failed:", e);
  return new HttpError(502, "Price service unavailable. Try again shortly.");
};

let ratesCache: { at: number; rates: Record<string, { value: number }> } | undefined;
async function rates() {
  if (ratesCache && Date.now() - ratesCache.at < 60_000) return ratesCache.rates;
  try {
    const { rates } = await sdk().exchangeRates.get();
    ratesCache = { at: Date.now(), rates: rates as Record<string, { value: number }> };
    return ratesCache.rates;
  } catch (e) { throw unavailable(e); }
}

/** USD per 1 unit of a fiat currency. /exchange_rates quotes everything per 1 BTC, so USD/fiat = usd_rate / fiat_rate. */
export async function usdPerFiat(currency: string): Promise<number> {
  // A dollar bill needs no conversion. (What a USDC is worth in dollars is still read from CoinGecko when the quote is priced.)
  if (currency.toUpperCase() === "USD") return 1;
  const r = await rates();
  const fiat = r[currency.toLowerCase()]?.value, usd = r.usd?.value;
  if (!fiat || !usd) throw new HttpError(502, `No exchange rate for ${currency} right now.`);
  return usd / fiat;
}

export interface TokenInfo { priceUsd: number; reserveUsd: number }

/** USD price and pooled liquidity for Solana tokens, from CoinGecko's onchain data. Unknown tokens are omitted. This endpoint needs an API key (a free Demo key works). */
export const tokenInfo = (mints: string[]): Promise<Record<string, TokenInfo>> => brief(`info:${[...mints].sort().join(",")}`, 5_000, () => loadTokenInfo(mints));

async function loadTokenInfo(mints: string[]): Promise<Record<string, TokenInfo>> {
  if (!env().COINGECKO_API_KEY) throw new HttpError(502, "Token prices aren't configured on the server (COINGECKO_API_KEY).");
  try {
    const { data } = await sdk().onchain.simple.networks.tokenPrice.getAddresses(mints.join(","), { network: "solana", include_total_reserve_in_usd: true });
    const prices = data.attributes.token_prices as Record<string, string | null>;
    const reserves = (data.attributes.total_reserve_in_usd ?? {}) as Record<string, string | null>;
    const out: Record<string, TokenInfo> = {};
    for (const m of mints) {
      const price = Number(prices[m]);
      if (price > 0) out[m] = { priceUsd: price, reserveUsd: Number(reserves[m] ?? 0) };
    }
    return out;
  } catch (e) { throw e instanceof HttpError ? e : unavailable(e); }
}

export interface TokenData extends TokenInfo { symbol: string; name: string; decimals: number; logo?: string }

/** Name, symbol, decimals, logo, price and liquidity for many tokens at once. Unpriced tokens are omitted. */
export const tokensData = (mints: string[]): Promise<Record<string, TokenData>> => brief(`data:${[...mints].sort().join(",")}`, 15_000, () => loadTokensData(mints));

async function loadTokensData(mints: string[]): Promise<Record<string, TokenData>> {
  if (!env().COINGECKO_API_KEY) throw new HttpError(502, "Token prices aren't configured on the server (COINGECKO_API_KEY).");
  const out: Record<string, TokenData> = {};
  try {
    for (let i = 0; i < mints.length; i += 20) {
      const { data } = await sdk().onchain.networks.tokens.multi.getAddresses(mints.slice(i, i + 20).join(","), { network: "solana" });
      for (const t of data) {
        const a = t.attributes as { address: string; symbol: string; name: string; decimals: number; image_url?: string; price_usd?: string; total_reserve_in_usd?: string };
        const priceUsd = Number(a.price_usd);
        if (priceUsd > 0) out[a.address] = { symbol: a.symbol, name: a.name, decimals: a.decimals, logo: a.image_url, priceUsd, reserveUsd: Number(a.total_reserve_in_usd ?? 0) };
      }
    }
    return out;
  } catch (e) { throw unavailable(e); }
}

const safetyCache = new Map<string, { at: number; value: Safety | "unverified" }>();

/** CoinGecko's safety data for one token (GT score, honeypot flag). Cached 10 minutes. Fails closed as "unverified". */
export async function tokenSafety(mint: string): Promise<Safety | "unverified"> {
  const hit = safetyCache.get(mint);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.value;
  let value: Safety | "unverified";
  try {
    const { data } = await sdk().onchain.networks.tokens.info.get(mint, { network: "solana" });
    const a = data.attributes as { gt_score?: number | null; is_honeypot?: boolean | string };
    const hp = a.is_honeypot;
    value = {
      gtScore: typeof a.gt_score === "number" ? a.gt_score : null,
      honeypot: hp === true || hp === "yes" ? true : hp === false || hp === "no" ? false : "unknown",
    };
  } catch (e) {
    console.error("CoinGecko token info failed:", e);
    return "unverified"; // not cached, so a blip doesn't block a token for 10 minutes
  }
  safetyCache.set(mint, { at: Date.now(), value });
  return value;
}
