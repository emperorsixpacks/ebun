import { test } from "node:test";
import assert from "node:assert/strict";
import { groupPage, stockPage } from "./pages.js";
import type { Stock } from "./data.js";

const s: Stock = { id: "t", symbol: "tslax", name: "Tesla <xStock>", image: null, address: "A1", price: 349.95, change24h: 0.1, change7d: -13.9, volume24h: 1_240_000, liquidity: 2_010_000, takeaway: "TSLAX is down 13.90% over 7 days." };

test("a stock link unfolds into a card: preview tags point at the PNG, with a Twitter large card", () => {
  const html = stockPage(s, "7d", "https://stocks.example");
  assert.match(html, /<meta property="og:image" content="https:\/\/stocks\.example\/share\/tslax\.png\?range=7d">/);
  assert.match(html, /<meta property="og:image:width" content="1200">/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  assert.match(html, /og:title" content="Tesla &lt;xStock&gt;: \$349\.95 \(-13\.90% 7d\)"/);
  assert.doesNotMatch(html, /Tesla <xStock>/, "names are escaped everywhere");
});

test("the page offers sharing, an animated image for email, and the interactive chart", () => {
  const html = stockPage(s, "30d", "https://stocks.example");
  for (const needle of ["Copy link", "t.me/share/url", "wa.me/", "twitter.com/intent/tweet", "Copy for email", "/share/tslax.gif?range=30d", 'src="/embed/tslax?range=30d"']) assert.ok(html.includes(needle), needle);
  assert.match(html, /CoinGecko/);
});

test("a shared list page names its picture and escapes the title", () => {
  const html = groupPage({ title: "<Mine>", blurb: "b", stocks: [s], origin: "https://x.io", path: "/l?s=tslax", imagePath: "/share/list.png?s=tslax" });
  assert.match(html, /og:image" content="https:\/\/x\.io\/share\/list\.png\?s=tslax"/);
  assert.match(html, /&lt;Mine&gt;/);
});
