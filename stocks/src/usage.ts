/** Counts every CoinGecko request this process makes, by endpoint, so the product can show how it uses the API. */

const counts = new Map<string, { n: number; failed: number; last: number }>();
const started = Date.now();

/** A request URL as an endpoint name: the version prefix and query are dropped, and addresses and numbers become placeholders. */
export function endpointOf(url: string): string {
  let path: string;
  try { path = new URL(url).pathname; } catch { path = url; }
  return path
    .replace(/^\/api\/v3/, "")
    .replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, ":address") // Solana mint and pool addresses
    .replace(/:address(,:address)+/g, ":addresses") // a comma-separated batch of addresses
    .replace(/(multi|token_price)\/:address$/, "$1/:addresses")
    .replace(/(?<=\/)(day|hour|minute)$/, ":timeframe")
    .replace(/^\/coins\/(?!markets|list|categories)[^/]+/, "/coins/:id") // a coin id such as tesla-xstock
    .replace(/\/\d+(?=\/|$)/g, "/:n") || "/";
}

/** A fetch that counts. Hand it to the SDK as its `fetch` option. */
export const trackedFetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const key = endpointOf(url);
  const row = counts.get(key) ?? { n: 0, failed: 0, last: 0 };
  row.n++; row.last = Date.now();
  counts.set(key, row);
  try {
    const res = await fetch(input, init);
    if (!res.ok) row.failed++;
    return res;
  } catch (e) { row.failed++; throw e; }
}) as typeof fetch;

export interface Usage { since: string; requests: number; failed: number; endpoints: { endpoint: string; requests: number; failed: number }[] }

export const coingeckoUsage = (): Usage => {
  const endpoints = [...counts].map(([endpoint, r]) => ({ endpoint, requests: r.n, failed: r.failed })).sort((a, b) => b.requests - a.requests);
  return { since: new Date(started).toISOString(), requests: endpoints.reduce((a, e) => a + e.requests, 0), failed: endpoints.reduce((a, e) => a + e.failed, 0), endpoints };
};

/** What each CoinGecko endpoint is used for. The usage page joins this with the live counts. */
export const ENDPOINT_PURPOSE: { match: string; product: "Ebun Pay" | "Ebun Stocks"; purpose: string; exact?: boolean }[] = [
  { match: "/exchange_rates", product: "Ebun Pay", purpose: "Turns a bill in NGN, EUR, GBP, CAD, AUD, MYR or PHP into dollars (a USD bill needs no conversion)." },
  { match: "/onchain/simple/networks/solana/token_price", product: "Ebun Pay", purpose: "USD price and pool liquidity of the token someone pays with, and of USDC, for the quote." },
  { match: "/onchain/networks/solana/tokens/multi", product: "Ebun Pay", purpose: "Names, logos, decimals, prices and liquidity for everything a wallet holds, to rank what can pay. For every tokenized stock it also returns the main pool: price change, buys and sells, and market cap." },
  { match: "/onchain/networks/solana/tokens/:address/info", product: "Ebun Pay", purpose: "CoinGecko's safety score and honeypot flag, used to block risky tokens, with the reason shown. For stocks also the score's parts, holder spread and whether the issuer can mint or freeze." },
  { match: "/coins/markets", product: "Ebun Stocks", purpose: "The tokenized-stock list: price, 24h and 7d change and volume for the xStocks category." },
  { match: "/coins/categories", product: "Ebun Stocks", purpose: "Market cap, 24h change and volume of the whole tokenized-stocks category, shown on the dashboard." },
  { match: "/coins/:id", exact: true, product: "Ebun Stocks", purpose: "Market cap rank, distance from the all-time high, and the 30-day and 1-year moves on each stock page." },
  { match: "/market_chart", product: "Ebun Stocks", purpose: "Fills in the price chart for stocks with too little onchain history, so fewer show \"not available\"." },
  { match: "/trades", product: "Ebun Stocks", purpose: "The latest trades on each stock page, from CoinGecko's onchain trade feed." },
  { match: "/coins/list", product: "Ebun Stocks", purpose: "Maps each stock to its Solana token address." },
  { match: "/ohlc", product: "Ebun Stocks", purpose: "Price history for the charts, the week sparklines and the weekly video, and daily volume for week-over-week trading." },
  { match: "/holders_chart", product: "Ebun Stocks", purpose: "Holder count and how it moved this week." },
  { match: "/pools", product: "Ebun Stocks", purpose: "Where most of a stock's liquidity sits." },
];
