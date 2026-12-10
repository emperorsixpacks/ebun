import Coingecko from "@coingecko/coingecko-typescript";
import { env } from "./env.js";
import { HttpError } from "./errors.js";

let client: Coingecko | undefined;
function sdk(): Coingecko {
  if (client) return client;
  const e = env();
  const common = { timeout: 10_000, maxRetries: 2 };
  return (client = new Coingecko(
    e.COINGECKO_PLAN === "pro"
      ? { ...common, proAPIKey: e.COINGECKO_API_KEY, environment: "pro" }
      : { ...common, demoAPIKey: e.COINGECKO_API_KEY, environment: "demo" },
  ));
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
  const r = await rates();
  const fiat = r[currency.toLowerCase()]?.value, usd = r.usd?.value;
  if (!fiat || !usd) throw new HttpError(502, `No exchange rate for ${currency} right now.`);
  return usd / fiat;
}

export interface TokenInfo { priceUsd: number; reserveUsd: number }

/** USD price and pooled liquidity for Solana tokens, from CoinGecko's onchain data. Unknown tokens are omitted. This endpoint needs an API key (a free Demo key works). */
export async function tokenInfo(mints: string[]): Promise<Record<string, TokenInfo>> {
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
