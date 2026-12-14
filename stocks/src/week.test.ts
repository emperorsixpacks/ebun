import { test } from "node:test";
import assert from "node:assert/strict";
import { weekFacts, weekStock } from "./week.js";
import type { Candle, Stock } from "./data.js";

const stock = (symbol: string, change7d: number | null): Stock => ({ id: symbol, symbol, name: symbol.toUpperCase(), image: null, address: symbol, price: 10, change24h: 0, change7d, volume24h: 1, liquidity: 1, marketCap: null, change1h: null, pressure24h: null, takeaway: "" });
const days = (volumes: number[]): Candle[] => volumes.map((v, i) => ({ t: 1000 + i * 86400, c: 10 + i, v }));
const prev = [100, 100, 100, 100, 100, 100, 100]; // 700 the week before

test("volume shift compares this week's trading with the week before", () => {
  const w = weekStock(stock("aaax", 5), days([...prev, 200, 200, 200, 200, 200, 200, 200]));
  assert.equal(w.volumeNow, 1400);
  assert.equal(w.volumePrev, 700);
  assert.equal(w.volumeShift, 100);
  assert.equal(w.closes.length, 8);
});

test("with less than two weeks of candles the shift is unknown, not guessed", () => {
  const w = weekStock(stock("aaax", 5), days([100, 100, 100, 100, 100, 100, 100]));
  assert.equal(w.volumePrev, null);
  assert.equal(w.volumeShift, null);
  assert.equal(weekStock(stock("b", null), []).volumeNow, null);
});

test("highlights pick the right stock for each, and leave a slot empty when nothing qualifies", () => {
  const a = weekStock(stock("aaax", 8), days([...prev, ...prev.map((x) => x * 3)]), { holders: 100, holdersChange7d: 2, topPool: null });
  const b = weekStock(stock("bbbx", -5), days([...prev, ...prev]), { holders: 50, holdersChange7d: 9, topPool: null });
  const f = weekFacts("Your watchlist", [a, b]);
  assert.equal(f.gainer?.symbol, "aaax");
  assert.equal(f.loser?.symbol, "bbbx");
  assert.equal(f.busiest?.symbol, "aaax");
  assert.equal(f.mostHolders?.symbol, "bbbx");

  const allUp = weekFacts("x", [weekStock(stock("c", 3), []), weekStock(stock("d", 1), [])]);
  assert.equal(allUp.gainer?.symbol, "c");
  assert.equal(allUp.loser, null, "nobody fell, so there is no loser scene");
  assert.equal(allUp.busiest, null);
  assert.equal(allUp.mostHolders, null);
});

test("a single stock is a gainer or a loser, never both", () => {
  const f = weekFacts("x", [weekStock(stock("only", -4), [])]);
  assert.equal(f.gainer, null);
  assert.equal(f.loser?.symbol, "only");
});
