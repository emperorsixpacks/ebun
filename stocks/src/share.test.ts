import { test } from "node:test";
import assert from "node:assert/strict";
import { listCardSvg, movingCardSvg, reasonFor, stockCardSvg, wrap } from "./share.js";
import { listSignals } from "./signals.js";
import { toGif, toPng } from "./render.js";
import type { Stock } from "./data.js";

const stock: Stock = { id: "nvidia-xstock", symbol: "nvdax", name: "NVIDIA xStock", image: null, address: "a", price: 127.67, change24h: -0.1, change7d: -4.6, volume24h: 2_170_000, liquidity: 3_950_000, marketCap: null, change1h: null, pressure24h: null, takeaway: "NVDAX is flat today (-0.13%), down 4.63% over 7 days." };
const pts = Array.from({ length: 12 }, (_, i) => ({ t: 1000 + i * 3600, c: 130 - i * 0.3 + (i % 3) }));

test("the stock card shows real figures and says 'not available' for missing detail", () => {
  const svg = stockCardSvg(stock, pts, undefined, "7d");
  assert.match(svg, /NVIDIA xStock/);
  assert.match(svg, /\$2\.17M/);
  assert.match(svg, /Holders<\/text><text[^>]*>not available/);
  assert.match(svg, /Data provided by CoinGecko/);
  assert.doesNotMatch(svg, /<script/);
});

test("with no chart data the card says so instead of inventing a line", () => {
  assert.match(stockCardSvg(stock, [], undefined, "7d"), /Chart not available/);
});

test("a partly drawn card has a shorter line than the finished one", () => {
  const len = (s: string) => (s.match(/stroke-width="5"/) ? s.match(/<path d="(M[^"]+)" fill="none"/)![1]!.length : 0);
  assert.ok(len(stockCardSvg(stock, pts, undefined, "7d", 0.3)) < len(stockCardSvg(stock, pts, undefined, "7d", 1)));
});

test("the list card ranks what it is given and escapes names", () => {
  const svg = listCardSvg("<Week>", [stock, { ...stock, symbol: "tslax", change7d: null }], { a: pts });
  assert.match(svg, /&lt;Week&gt;/);
  assert.match(svg, /TSLAX/);
  assert.match(svg, /not available/);
});

test("wrap keeps lines short and ends with an ellipsis when it must cut", () => {
  assert.deepEqual(wrap("one two three", 100), ["one two three"]);
  const w = wrap("alpha beta gamma delta epsilon zeta", 12, 2);
  assert.equal(w.length, 2);
  assert.match(w[1]!, /…$/);
});

test("PNG output has the PNG signature and text is actually drawn", () => {
  const png = toPng(stockCardSvg(stock, pts, undefined, "7d"));
  assert.deepEqual([...png.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.ok(png.length > 20_000, "a card with text and a chart is not a blank image");
});

test("GIF output is animated: header, several frames, loops", () => {
  const frames = [0.2, 0.5, 1].map((p) => stockCardSvg(stock, pts, undefined, "7d", p));
  const gif = toGif(frames, 300);
  assert.equal(Buffer.from(gif.slice(0, 6)).toString("ascii"), "GIF89a");
  const imageSeparators = [...gif].filter((b, i, a) => b === 0x2c && a[i - 1] === 0x00).length;
  assert.ok(imageSeparators >= 3, "one image block per frame");
});

test("the list card draws a small chart per stock, and says so when a week of prices is missing", () => {
  const withSeries = listCardSvg("Week", [stock], { [stock.address]: pts });
  assert.match(withSeries, /stroke-width="3\.5"/);
  const without = listCardSvg("Week", [stock], {});
  assert.doesNotMatch(without, /stroke-width="3\.5"/);
  assert.match(without, /not available/);
});

test("the dark theme swaps the background and text colours but keeps the data", () => {
  const light = stockCardSvg(stock, pts, undefined, "7d");
  const dark = stockCardSvg(stock, pts, undefined, "7d", 1, "dark");
  assert.match(light, /fill="#EEF1EA"\/>/);
  assert.match(dark, /<rect width="1200" height="630" fill="#0F2A22"\/>/);
  assert.match(dark, /\$2\.17M/);
  assert.notEqual(light, dark);
});


test("the what's-moving card lists each stock with its 24h move and a short reason, and says when nothing moves", () => {
  const s: Stock = { ...stock, change24h: -6.1, change1h: -2.4, liquidity: 2_000_000, pressure24h: null };
  const svg = movingCardSvg([{ stock: s, signals: listSignals(s) }]);
  assert.match(svg, /What&#39;s moving today|What's moving today/);
  assert.match(svg, /-6\.10%/);
  assert.match(svg, /in the last hour/);
  assert.match(movingCardSvg([]), /Nothing is moving more than usual/);
  assert.match(reasonFor(s, listSignals(s)), /-2\.40% in the last hour/);
});
