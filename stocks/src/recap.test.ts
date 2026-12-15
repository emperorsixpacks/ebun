import { test } from "node:test";
import assert from "node:assert/strict";
import { recapText } from "./recap.js";
import type { Stock } from "./data.js";

const s = (symbol: string, change7d: number | null, volume24h: number | null = 1000): Stock => ({
  id: symbol, symbol, name: symbol, image: null, address: "a", price: 10, change24h: 0, change7d, volume24h, liquidity: 1e6, marketCap: null, change1h: null, pressure24h: null, takeaway: "",
});
const all = [s("aaax", 8), s("bbbx", -5), s("cccx", 2, 9_000_000), s("dddx", null)];

test("tracked stocks only, split into up and down, with the busiest named", () => {
  const t = recapText(all, ["aaax", "bbbx", "cccx"]);
  assert.match(t, /Your week/);
  assert.match(t, /Up\n<b>AAAX<\/b> \+8\.00%[\s\S]*<b>CCCX<\/b> \+2\.00%/);
  assert.match(t, /Down\n<b>BBBX<\/b> -5\.00%/);
  assert.match(t, /Busiest today: <b>CCCX<\/b> with \$9\.00M/);
  assert.doesNotMatch(t, /DDDX/);
});

test("with nothing tracked it falls back to the market, and a missing 7d change is left out", () => {
  const t = recapText(all, []);
  assert.match(t, /This week in tokenized stocks/);
  assert.doesNotMatch(t, /DDDX/);
});

test("attribution is always there, and names are escaped", () => {
  assert.match(recapText(all, []), /Data provided by CoinGecko/);
  assert.match(recapText([s("<x>", 3)], []), /&lt;X&gt;/);
});
