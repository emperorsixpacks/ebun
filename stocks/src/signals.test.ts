import { test } from "node:test";
import assert from "node:assert/strict";
import { biggestWeekMoves, deepSignals, listSignals, signalsFor, whatsMoving } from "./signals.js";
import type { Stock } from "./data.js";

const stock = (o: Partial<Stock> = {}): Stock => ({ id: "t", symbol: "tslax", name: "Tesla", image: null, address: "A", price: 350, change24h: 0.5, change7d: -3, volume24h: 100_000, liquidity: 2_000_000, marketCap: null, change1h: null, pressure24h: null, takeaway: "", ...o });
const kinds = (s: ReturnType<typeof listSignals>) => s.map((x) => x.kind);

test("a quiet stock raises no signals", () => {
  assert.deepEqual(listSignals(stock()), []);
  assert.deepEqual(listSignals(stock({ change24h: null, liquidity: null, volume24h: null })), [], "missing data never raises one");
});

test("big moves in 24h and in the last hour are flagged with the numbers", () => {
  const s = listSignals(stock({ change24h: -6.25, change1h: 2.4 }));
  assert.deepEqual(kinds(s), ["move", "hour"]);
  assert.equal(s[0]!.text, "TSLAX is down 6.25% in 24h");
  assert.equal(s[1]!.text, "TSLAX moved +2.40% in the last hour");
  assert.deepEqual(kinds(listSignals(stock({ change24h: 4.9 }))), [], "just under the line");
});

test("buying or selling pressure needs enough transactions to mean anything", () => {
  assert.deepEqual(kinds(listSignals(stock({ pressure24h: { buys: 60, sells: 10, buyers: 9, sellers: 4 } }))), [], "70 transactions is too few");
  const buying = listSignals(stock({ pressure24h: { buys: 800, sells: 300, buyers: 90, sellers: 50 } }));
  assert.equal(buying[0]!.text, "Buying dominated: 800 buys against 300 sells in 24h");
  assert.equal(buying[0]!.level, "note", "background only, not an alert");
  assert.deepEqual(kinds(listSignals(stock({ pressure24h: { buys: 300, sells: 800, buyers: 50, sellers: 90 } }))), ["selling"]);
  assert.deepEqual(kinds(listSignals(stock({ pressure24h: { buys: 500, sells: 500, buyers: 60, sellers: 60 } }))), []);
});

test("price and participants pulling in opposite directions is flagged", () => {
  const down = listSignals(stock({ change24h: -3, pressure24h: { buys: 600, sells: 600, buyers: 120, sellers: 80 } }));
  assert.equal(down[0]!.kind, "divergence");
  assert.equal(down[0]!.text, "TSLAX is down 3.00% but 120 buyers outnumber 80 sellers");
  const up = listSignals(stock({ change24h: 3, pressure24h: { buys: 600, sells: 600, buyers: 80, sellers: 120 } }));
  assert.equal(up[0]!.text, "TSLAX is up 3.00% but 120 sellers outnumber 80 buyers");
});

test("heavy trading against the pool and thin pools are flagged", () => {
  // Trading a bit under the pool's size a day is ordinary for these tokens, so it is not flagged. Well over it is.
  assert.equal(listSignals(stock({ volume24h: 1_500_000, liquidity: 2_000_000 })).some((x) => x.kind === "turnover"), false);
  assert.equal(listSignals(stock({ volume24h: 3_400_000, liquidity: 2_000_000 }))[0]!.text, "TSLAX traded 1.7x its pool liquidity today, so the price can jump");
  const thin = listSignals(stock({ liquidity: 90_000, volume24h: 1000 }));
  assert.deepEqual(kinds(thin), ["thin"]);
  assert.equal(thin[0]!.level, "note");
});

test("volume against its recent average, holder moves and distance from the high need history", () => {
  const candles = [1, 2, 3, 4, 5, 6, 7].map((i) => ({ t: i, c: 1, v: i === 7 ? 3000 : 1000 }));
  const s = deepSignals(stock(), { candles });
  assert.equal(s[0]!.kind, "volume");
  assert.match(s[0]!.text, /3\.0x its average of the previous 6 days \(\$3\.0K against \$1\.0K a day\)/);
  assert.deepEqual(deepSignals(stock(), { candles: candles.slice(0, 3) }), [], "three days is not enough history");
  const detail = { holders: 71694, holdersChange7d: -2.6, topPool: null };
  assert.equal(deepSignals(stock(), { detail })[0]!.text, "Holders are down 2.60% this week, to 71,694");
  const profile = (athChangePct: number) => ({ athChangePct }) as never;
  assert.match(deepSignals(stock(), { profile: profile(-28.7) }).map((x) => x.text).join(), /^$/, "28.7% below the high is not far enough to mention");
  assert.equal(deepSignals(stock(), { profile: profile(-41.2) })[0]!.text, "TSLAX is 41.2% below its all-time high");
  assert.equal(deepSignals(stock(), { profile: profile(-1.5) })[0]!.text, "TSLAX is within 1.5% of its all-time high");
});

test("a pool too small to trust gets a thin-liquidity note and no move, buying or turnover signals", () => {
  const s = listSignals(stock({ liquidity: 8_000, change24h: -99.5, change1h: 40, volume24h: 200_000, pressure24h: { buys: 900, sells: 100, buyers: 80, sellers: 20 } }));
  assert.deepEqual(kinds(s), ["thin"]);
  assert.deepEqual(whatsMoving([stock({ liquidity: 8_000, change24h: -99.5 })]), [], "and it is never listed as moving");
});

test("the watch-level signals come first, and what's moving ranks stocks by how many they have", () => {
  const busy = stock({ symbol: "nvdax", change24h: 7, change1h: 3, volume24h: 5_000_000 });
  const calm = stock({ symbol: "spyx" });
  const mid = stock({ symbol: "gldx", change24h: -5.5, volume24h: 9_000_000 });
  const moving = whatsMoving([calm, mid, busy]);
  assert.deepEqual(moving.map((m) => m.stock.symbol), ["nvdax", "gldx"], "the calm stock is left out");
  assert.ok(signalsFor(stock({ liquidity: 600_000, change24h: 9 }))[0]!.level === "watch");
});

test("the week's biggest moves skip thin and unknown pools, and rank by size of move either way", () => {
  const rows = biggestWeekMoves([
    stock({ symbol: "deadx", change7d: -30, liquidity: 4_000 }),
    stock({ symbol: "nolqx", change7d: 25, liquidity: null }),
    stock({ symbol: "calmx", change7d: 1.2, liquidity: 2_000_000 }),
    stock({ symbol: "dropx", change7d: -11, liquidity: 900_000 }),
    stock({ symbol: "risex", change7d: 13, liquidity: 1_600_000 }),
    stock({ symbol: "nonex", change7d: null, liquidity: 5_000_000 }),
  ]);
  assert.deepEqual(rows.map((s) => s.symbol), ["risex", "dropx", "calmx"]);
  assert.equal(biggestWeekMoves([stock({ change7d: 9, liquidity: 1_000_000 }), stock({ change7d: 8, liquidity: 1_000_000 })], 1).length, 1);
});
