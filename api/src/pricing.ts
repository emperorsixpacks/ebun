import { HttpError } from "./errors.js";

export const USDC_DECIMALS = 6;

/** USDC base units (6dp) the merchant must receive for a bill. Rounded up so we never short them. */
export function usdcRequired(billAmount: number, usdPerFiat: number, usdcUsd: number): bigint {
  if (!(billAmount > 0 && usdPerFiat > 0 && usdcUsd > 0)) throw new HttpError(502, "Prices are unavailable right now. Try again shortly.");
  return BigInt(Math.ceil((billAmount * usdPerFiat) / usdcUsd * 10 ** USDC_DECIMALS));
}

/** First guess at how much of the input token to sell: price-implied amount plus a safety margin. */
export function initialInAmount(required: bigint, inputPriceUsd: number, usdcUsd: number, decimals: number, marginBps: number): bigint {
  const usd = (Number(required) / 10 ** USDC_DECIMALS) * usdcUsd;
  const units = Math.ceil((usd / inputPriceUsd) * (1 + marginBps / 10_000) * 10 ** decimals);
  if (!Number.isFinite(units) || units <= 0) throw new HttpError(422, "Can't price this token.");
  return BigInt(units);
}

/** Jupiter /build is exact-in only, so we scale the input until the guaranteed minimum output lands just above `required`. */
export function nextInAmount(inAmount: bigint, minOut: bigint, required: bigint): bigint {
  if (minOut <= 0n) throw new HttpError(422, "No route for this token.");
  return (inAmount * required * 1003n) / (minOut * 1000n) + 1n;
}

/** Accept when the guaranteed minimum covers the bill without overshooting by more than `maxOverBps`. */
export function withinTolerance(minOut: bigint, required: bigint, maxOverBps = 200): boolean {
  return minOut >= required && minOut * 10_000n <= required * BigInt(10_000 + maxOverBps);
}

interface TokenBalance { mint: string; owner?: string; uiTokenAmount: { amount: string } }
/** Net USDC the merchant gained in a transaction, from its pre/post token balances. */
export function merchantUsdcDelta(
  meta: { preTokenBalances?: TokenBalance[] | null; postTokenBalances?: TokenBalance[] | null } | null | undefined,
  merchant: string,
  usdcMint: string,
): bigint {
  const sum = (list?: TokenBalance[] | null) =>
    (list ?? []).filter((b) => b.owner === merchant && b.mint === usdcMint).reduce((a, b) => a + BigInt(b.uiTokenAmount.amount), 0n);
  return sum(meta?.postTokenBalances) - sum(meta?.preTokenBalances);
}

/**
 * How far a swap's quoted output is from what CoinGecko's price says it should be, as a fraction of the amount spent.
 * 0.01 means the buyer gets 1% less than CoinGecko's price implies; negative means they get more.
 * This catches a route that is quietly worse than the market, which the price-impact figure alone can miss.
 */
export function shortfall(spentUsd: number, outUnits: number, outDecimals: number, outPriceUsd: number): number {
  if (!(spentUsd > 0 && outPriceUsd > 0)) throw new HttpError(502, "Prices are unavailable right now. Try again shortly.");
  return 1 - ((outUnits / 10 ** outDecimals) * outPriceUsd) / spentUsd;
}

/** The most one purchase may be: the fixed cap, or 1% of the stock's pool liquidity from CoinGecko if that is smaller, so one buyer can't be the pool. */
export function buyCeiling(maxUsd: number, liquidityUsd: number | null): number {
  if (liquidityUsd === null || !(liquidityUsd > 0)) return maxUsd;
  return Math.min(maxUsd, Math.floor(liquidityUsd * 0.01));
}

/**
 * How far apart two CoinGecko prices for the same token are, as a fraction of the first.
 * The coin price and the onchain pool price come from different CoinGecko endpoints; if they disagree a lot, one is stale or the pool is off-market.
 */
export function priceGap(a: number, b: number): number {
  if (!(a > 0 && b > 0)) throw new HttpError(502, "Prices are unavailable right now. Try again shortly.");
  return Math.abs(a - b) / a;
}
