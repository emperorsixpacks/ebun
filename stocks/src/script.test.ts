import { test } from "node:test";
import assert from "node:assert/strict";
import { weekScript } from "./script.js";
import { weekFacts, type WeekStock } from "./week.js";

const w = (o: Partial<WeekStock> & { symbol: string }): WeekStock => ({ name: o.symbol.toUpperCase() + " xStock", price: 100, change7d: null, closes: [], volumeNow: null, volumePrev: null, volumeShift: null, holders: null, holdersChange: null, ...o });

test("every scene is built from fetched numbers and nothing else", () => {
  const f = weekFacts("Your watchlist", [
    w({ symbol: "aaax", change7d: 8.27, price: 45.5, volumeShift: 120, holders: 71706, holdersChange: 1.6 }),
    w({ symbol: "bbbx", change7d: -13.9, price: 350.1 }),
  ]);
  const s = weekScript(f);
  assert.deepEqual(s.map((x) => x.kind), ["intro", "gainer", "loser", "busiest", "holders", "roundup", "outro"]);
  assert.match(s[1]!.text, /AAAX, up 8\.3 percent, now \$45\.50/);
  assert.match(s[2]!.text, /BBBX, down 13\.9 percent, now \$350\.10/);
  assert.match(s[3]!.text, /120\.0 percent more volume/);
  assert.match(s[4]!.text, /up 1\.6 percent this week, to 72 thousand/);
  assert.match(s.at(-1)!.text, /CoinGecko/);
});

test("scenes with nothing true to say are left out, and an empty week makes no video", () => {
  const s = weekScript(weekFacts("The market", [w({ symbol: "solo", change7d: 2 })]));
  assert.deepEqual(s.map((x) => x.kind), ["intro", "gainer", "outro"]);
  assert.deepEqual(weekScript(weekFacts("x", [])), []);
});

test("each line is short enough to be spoken in one go", () => {
  const f = weekFacts("Your watchlist", Array.from({ length: 6 }, (_, i) => w({ symbol: `s${i}x`, change7d: i - 2, name: "A Fairly Long Company Name xStock" })));
  for (const sc of weekScript(f)) assert.ok(sc.text.length <= 200, `${sc.kind}: ${sc.text.length}`);
});
