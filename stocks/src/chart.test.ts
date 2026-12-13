import { test } from "node:test";
import assert from "node:assert/strict";
import { changeOver, chartSvg, isRange } from "./chart.js";

const pts = [100, 102, 101, 108].map((c, i) => ({ t: 1000 + i * 86400, c }));

test("the SVG shows the latest price, the change and CoinGecko attribution, with no scripts", () => {
  const svg = chartSvg({ symbol: "nvdax", name: "NVIDIA xStock", range: "7d", points: pts });
  assert.match(svg, /^<svg /);
  assert.match(svg, /\$108\.00/);
  assert.match(svg, /\+8\.00%/);
  assert.match(svg, /CoinGecko/);
  assert.doesNotMatch(svg, /<script|href=/);
});

test("a falling series is red and a missing series says so", () => {
  const down = chartSvg({ symbol: "x", name: "X", range: "7d", points: [{ t: 1, c: 10 }, { t: 2, c: 8 }] });
  assert.match(down, /#C8372D/);
  const none = chartSvg({ symbol: "x", name: "X", range: "7d", points: [] });
  assert.match(none, /Chart not available/);
  assert.doesNotMatch(none, /<path/);
});

test("text from outside is escaped", () => {
  assert.match(chartSvg({ symbol: "a", name: "<b>&", range: "7d", points: [] }), /&lt;b&gt;&amp;/);
});

test("change and range helpers", () => {
  assert.equal(changeOver(pts), 8);
  assert.equal(changeOver([]), null);
  assert.ok(isRange("30d") && !isRange("1y"));
});
