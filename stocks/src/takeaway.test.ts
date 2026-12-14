import { test } from "node:test";
import assert from "node:assert/strict";
import { takeaway } from "./takeaway.js";

const base = { symbol: "nvdax", change24h: 0.5, change7d: 4, volume24h: 1_000_000, liquidity: 4_000_000 };

test("a flat day is described as flat, with the week's move", () => {
  assert.equal(takeaway(base), "NVDAX is flat today (+0.50%), up 4.00% over 7 days.");
});

test("a big move is named, and so is high turnover against liquidity", () => {
  const t = takeaway({ ...base, change24h: -5.2, volume24h: 3_000_000, liquidity: 4_000_000 });
  assert.match(t, /^NVDAX fell 5\.20% in 24h, up 4\.00% over 7 days\./);
  assert.match(t, /traded 0\.8x its pool liquidity/);
});

test("thin liquidity is called out", () => {
  assert.match(takeaway({ ...base, liquidity: 100_000 }), /Liquidity is thin \(\$100\.0K\)/);
});

test("missing numbers are skipped, never invented", () => {
  assert.equal(takeaway({ symbol: "x", change24h: null, change7d: null, volume24h: null, liquidity: null }), "Not enough data for a takeaway on X.");
  const t = takeaway({ symbol: "x", change24h: null, change7d: 2, volume24h: null, liquidity: null });
  assert.equal(t, "X is up 2.00% over 7 days.");
  assert.doesNotMatch(t, /traded|Liquidity/);
});

test("the takeaway adds who is buying or selling when CoinGecko has the counts", () => {
  const f = { symbol: "tslax", change24h: 0.5, change7d: -13, volume24h: 1, liquidity: 2_000_000 };
  assert.match(takeaway({ ...f, pressure24h: { buys: 900, sells: 300, buyers: 90, sellers: 60 } }), /Buys outnumbered sells 900 to 300 in 24h\.$/);
  assert.equal(takeaway({ ...f, pressure24h: null }), takeaway(f), "no counts, no sentence");
  assert.equal(takeaway({ ...f, pressure24h: { buys: 10, sells: 2, buyers: 1, sellers: 1 } }), takeaway(f), "too little trading to say");
});
