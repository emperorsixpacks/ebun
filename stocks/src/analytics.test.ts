import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCategories, parseCoin, parsePool, parseTokenInfo, parseTrades, pressureSentence } from "./analytics.js";

const pool = { pool_created_at: "2026-02-11T11:43:11Z", price_change_percentage: { h1: "-0.891", h24: "0.027" }, transactions: { h1: { buys: 67, sells: 107, buyers: 17, sellers: 13 }, h24: { buys: 1216, sells: 1196, buyers: 345, sellers: 376 } } };

test("a pool's price change, buying and selling, and age are read as CoinGecko gives them", () => {
  const p = parsePool(pool);
  assert.equal(p.change24h, 0.027);
  assert.equal(p.change1h, -0.891);
  assert.deepEqual(p.pressure24h, { buys: 1216, sells: 1196, buyers: 345, sellers: 376 });
  assert.equal(p.createdAt, "2026-02-11T11:43:11Z");
});

test("missing or odd pool data becomes null, never a made-up number", () => {
  const p = parsePool({ transactions: { h24: { buys: 5 } } });
  assert.deepEqual([p.change24h, p.pressure24h, p.createdAt], [null, null, null]);
  assert.deepEqual(parsePool(undefined).pressure1h, null);
});

test("the buying-versus-selling sentence says only what the counts show", () => {
  assert.match(pressureSentence({ buys: 300, sells: 100, buyers: 50, sellers: 40 })!, /Buys outnumbered sells 300 to 100 in 24h/);
  assert.match(pressureSentence({ buys: 100, sells: 300, buyers: 5, sellers: 9 })!, /Sells outnumbered buys 300 to 100/);
  assert.match(pressureSentence({ buys: 1216, sells: 1196, buyers: 1, sellers: 1 })!, /balanced in 24h \(1,216 buys, 1,196 sells\)/);
  assert.equal(pressureSentence({ buys: 10, sells: 5, buyers: 3, sellers: 2 }), null, "too little trading to say anything");
  assert.equal(pressureSentence(null), null);
});

test("token info: safety score parts, holder spread, and what the issuer can still do", () => {
  const t = parseTokenInfo({ gt_score: 76.1, gt_score_details: { pool: 57.1, transaction: 80, creation: 100, info: 100, holders: 87.5 }, holders: { count: 71691, distribution_percentage: { top_10: "66.7527" } }, mint_authority: "yes", freeze_authority: "no", websites: ["javascript:alert(1)", "https://xstocks.com"], twitter_handle: "xStocksFi" });
  assert.equal(t.gtScore, 76.1);
  assert.equal(t.gtDetails?.creation, 100);
  assert.equal(t.top10Pct, 66.7527);
  assert.equal(t.holders, 71691);
  assert.deepEqual([t.mintable, t.freezable], [true, false]);
  assert.equal(t.website, "https://xstocks.com", "only http(s) links are kept");
  const empty = parseTokenInfo({ mint_authority: "unknown" });
  assert.deepEqual([empty.mintable, empty.gtScore, empty.gtDetails, empty.website], [null, null, null, null]);
});

test("coin facts: rank, market cap, distance below the high, and longer moves", () => {
  const c = parseCoin({ market_cap_rank: 338, market_data: { market_cap: { usd: 57560409 }, ath: { usd: 496.55 }, ath_change_percentage: { usd: -28.66814 }, price_change_percentage_30d: -8.79, price_change_percentage_1y: -22.33 } });
  assert.deepEqual(c, { rank: 338, marketCap: 57560409, athUsd: 496.55, athChangePct: -28.66814, change30d: -8.79, change1y: -22.33 });
  assert.equal(parseCoin({}).rank, null);
});

test("trades: the token's own side, no dust, no anomalies, newest first", () => {
  const TSLA = "Xs1", OTHER = "Other";
  const row = (o: Record<string, unknown>) => ({ attributes: { pool_dex: "orca", is_anomalous: false, ...o } });
  const list = [
    row({ block_timestamp: "2026-12-14T10:00:00Z", from_token_address: OTHER, to_token_address: TSLA, volume_in_usd: "500.5" }),
    row({ block_timestamp: "2026-12-14T11:00:00Z", from_token_address: TSLA, to_token_address: OTHER, volume_in_usd: "1200" }),
    row({ block_timestamp: "2026-12-14T12:00:00Z", from_token_address: OTHER, to_token_address: TSLA, volume_in_usd: "20" }),
    row({ block_timestamp: "2026-12-14T13:00:00Z", from_token_address: OTHER, to_token_address: TSLA, volume_in_usd: "9999", is_anomalous: true }),
    row({ block_timestamp: "2026-12-14T14:00:00Z", from_token_address: "A", to_token_address: "B", volume_in_usd: "5000" }),
  ];
  const t = parseTrades(list, TSLA);
  assert.deepEqual(t.map((x) => [x.kind, x.usd]), [["sell", 1200], ["buy", 500.5]]);
  assert.deepEqual(parseTrades("nope", TSLA), []);
});

test("category stats are picked out by id", () => {
  const s = parseCategories([{ id: "tokenized-stock", name: "Tokenized Stocks", market_cap: 2.6e9, market_cap_change_24h: 0.24, volume_24h: 3.9e8 }, { id: "other", name: "x" }], ["tokenized-stock", "xstocks-ecosystem"]);
  assert.deepEqual(Object.keys(s), ["tokenized-stock"]);
  assert.equal(s["tokenized-stock"]!.marketCap, 2.6e9);
});
