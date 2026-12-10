import { env } from "./env.js";
import { HttpError } from "./errors.js";

async function cg<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const e = env();
  const pro = e.COINGECKO_PLAN === "pro";
  const url = new URL(`${pro ? "https://pro-api.coingecko.com" : "https://api.coingecko.com"}/api/v3${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const headers: Record<string, string> = { accept: "application/json" };
  if (e.COINGECKO_API_KEY) headers[pro ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = e.COINGECKO_API_KEY;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new HttpError(502, `Price service unavailable (${res.status}). Try again shortly.`);
  return (await res.json()) as T;
}

let ratesCache: { at: number; rates: Record<string, { value: number }> } | undefined;
async function rates() {
  if (ratesCache && Date.now() - ratesCache.at < 60_000) return ratesCache.rates;
  const { rates } = await cg<{ rates: Record<string, { value: number }> }>("/exchange_rates");
  ratesCache = { at: Date.now(), rates };
  return rates;
}

/** USD per 1 unit of a fiat currency. /exchange_rates quotes everything per 1 BTC, so USD/fiat = usd_rate / fiat_rate. */
export async function usdPerFiat(currency: string): Promise<number> {
  const r = await rates();
  const fiat = r[currency.toLowerCase()]?.value, usd = r.usd?.value;
  if (!fiat || !usd) throw new HttpError(502, `No exchange rate for ${currency} right now.`);
  return usd / fiat;
}

export interface TokenInfo { priceUsd: number; reserveUsd: number }

/** USD price and pooled liquidity for Solana tokens, from CoinGecko's onchain (GeckoTerminal) data. Unknown tokens are omitted. */
export async function tokenInfo(mints: string[]): Promise<Record<string, TokenInfo>> {
  const { data } = await cg<{ data: { attributes: { token_prices: Record<string, string | null>; total_reserve_in_usd?: Record<string, string | null> } } }>(
    `/onchain/simple/networks/solana/token_price/${mints.join(",")}`,
    { include_total_reserve_in_usd: "true" },
  );
  const out: Record<string, TokenInfo> = {};
  for (const m of mints) {
    const price = Number(data.attributes.token_prices[m]);
    if (price > 0) out[m] = { priceUsd: price, reserveUsd: Number(data.attributes.total_reserve_in_usd?.[m] ?? 0) };
  }
  return out;
}
