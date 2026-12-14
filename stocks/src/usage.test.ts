import { test } from "node:test";
import assert from "node:assert/strict";
import { coingeckoUsage, endpointOf, trackedFetch } from "./usage.js";

test("endpoint names drop the version, the query, and any address or number", () => {
  assert.equal(endpointOf("https://pro-api.coingecko.com/api/v3/exchange_rates"), "/exchange_rates");
  assert.equal(endpointOf("https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB/info?x=1"), "/onchain/networks/solana/tokens/:address/info");
  assert.equal(endpointOf("https://x/api/v3/onchain/networks/solana/tokens/XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB/ohlcv/day?limit=14"), "/onchain/networks/solana/tokens/:address/ohlcv/:timeframe");
  assert.equal(endpointOf("https://x/api/v3/onchain/networks/solana/tokens/multi/XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB,XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp"), "/onchain/networks/solana/tokens/multi/:addresses");
  assert.equal(endpointOf("https://x/api/v3/onchain/networks/solana/tokens/multi/XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB"), "/onchain/networks/solana/tokens/multi/:addresses");
  assert.equal(endpointOf("https://x/api/v3/coins/tesla-xstock?localization=false"), "/coins/:id");
  assert.equal(endpointOf("https://x/api/v3/coins/tesla-xstock/market_chart?days=90"), "/coins/:id/market_chart");
  assert.equal(endpointOf("https://x/api/v3/coins/categories"), "/coins/categories");
  assert.equal(endpointOf("https://x/api/v3/coins/markets?category=xstocks-ecosystem"), "/coins/markets");
});

test("every request is counted by endpoint, and failures are counted too", async () => {
  const real = globalThis.fetch;
  let status = 200;
  globalThis.fetch = (async () => new Response("{}", { status })) as typeof fetch;
  try {
    await trackedFetch("https://x/api/v3/test_endpoint");
    await trackedFetch("https://x/api/v3/test_endpoint");
    status = 500;
    await trackedFetch("https://x/api/v3/test_endpoint");
    globalThis.fetch = (async () => { throw new Error("offline"); }) as typeof fetch;
    await assert.rejects(trackedFetch("https://x/api/v3/test_endpoint"), /offline/);
  } finally { globalThis.fetch = real; }
  const row = coingeckoUsage().endpoints.find((e) => e.endpoint === "/test_endpoint");
  assert.deepEqual(row, { endpoint: "/test_endpoint", requests: 4, failed: 2 });
});
