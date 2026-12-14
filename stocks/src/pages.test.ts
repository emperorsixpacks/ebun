import { test } from "node:test";
import assert from "node:assert/strict";
import { dashboard, emailBlock, emailPreviewPage, groupEmail, groupPage, stockEmail, stockPage, usagePage } from "./pages.js";
import type { Stock } from "./data.js";

const s: Stock = { id: "t", symbol: "tslax", name: "Tesla <xStock>", image: null, address: "A1", price: 349.95, change24h: 0.1, change7d: -13.9, volume24h: 1_240_000, liquidity: 2_010_000, marketCap: null, change1h: null, pressure24h: null, takeaway: "TSLAX is down 13.90% over 7 days." };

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
  for (const needle of ["Copy link", "t.me/share/url", "wa.me/", "twitter.com/intent/tweet", "Copy for email (still)", "Copy for email (animated)", "ClipboardItem", "/share/tslax.gif?range=30d", 'src="/embed/tslax?range=30d"']) assert.ok(html.includes(needle), needle);
  assert.match(html, /CoinGecko/);
});

test("a shared list page names its picture and escapes the title", () => {
  const html = groupPage({ title: "<Mine>", blurb: "b", stocks: [s], origin: "https://x.io", path: "/l?s=tslax", imagePath: "/share/list.png?s=tslax" });
  assert.match(html, /og:image" content="https:\/\/x\.io\/share\/list\.png\?s=tslax"/);
  assert.match(html, /&lt;Mine&gt;/);
});

test("the email block is table-based with inline styles, a linked picture, and the numbers as text for blocked images", () => {
  const html = emailBlock({ title: "Tesla <x>", alt: "TSLA $349.95 (-13.9% 7d)", image: "https://s.io/share/tslax.png", link: "https://s.io/s/tslax", summary: "TSLAX is down 13.90% over 7 days." });
  assert.match(html, /^<table role="presentation" width="600"/);
  assert.match(html, /<a href="https:\/\/s\.io\/s\/tslax"><img src="https:\/\/s\.io\/share\/tslax\.png" width="600" alt="TSLA \$349\.95/);
  assert.match(html, /TSLAX is down 13\.90% over 7 days\./);
  assert.match(html, /CoinGecko/);
  assert.doesNotMatch(html, /<script|<style|<svg|class=/, "mail apps strip these");
  assert.match(html, /Tesla &lt;x&gt;/);
});

test("the stock email carries the key numbers as real text, in both still and animated versions", () => {
  const m = stockEmail(s, "7d", "https://s.io");
  for (const html of [m.still, m.animated]) {
    for (const needle of ["$349.95", "-13.90%", "$1.24M", "$2.01M", "Pool liquidity", "Open the interactive chart"]) assert.ok(html.includes(needle), needle);
  }
  assert.match(m.still, /share\/tslax\.png\?range=7d/);
  assert.match(m.animated, /share\/tslax\.gif\?range=7d/);
  assert.match(m.plain, /https:\/\/s\.io\/s\/tslax\?range=7d$/);
});

test("the group email is a text table with one row per stock, colouring losses red", () => {
  const m = groupEmail({ title: "Week", blurb: "b", stocks: [s, { ...s, symbol: "nvdax", change7d: 4.2 }], link: "https://s.io/m", image: "https://s.io/share/market.png" });
  assert.equal((m.still.match(/<tr><td style="padding:6px 0;border-top/g) ?? []).length, 2);
  assert.match(m.still, /color:#C8372D">-13\.90%/);
  assert.match(m.still, /color:#1F7A50">\+4\.20%/);
  assert.match(m.still, /See them all/);
});

test("the preview page offers copy, select, and HTML code for each version", () => {
  const html = emailPreviewPage({ title: "T", back: "/s/x", variants: [{ label: "Still", html: "<table><tr><td>hi</td></tr></table>" }], plain: "p" });
  for (const needle of ["Copy this", "Select it for me", "Copy the HTML code", "ClipboardItem", 'id="v0"']) assert.ok(html.includes(needle), needle);
});

test("a stock page links to the email preview for hand-copying", () => {
  assert.match(stockPage(s, "7d", "https://s.io"), /href="\/email\/tslax\?range=7d"/);
});

test("the page offers the phone's own share sheet and a dark card", () => {
  const html = stockPage(s, "7d", "https://s.io");
  assert.match(html, /navigator\.share/);
  assert.match(html, /url:"https:\/\/s\.io\/s\/tslax\?range=7d"/);
  assert.match(html, /share\/tslax\.png\?range=7d&amp;theme=dark|share\/tslax\.png\?range=7d&theme=dark/);
});

test("a hostile stock name cannot break out of the page's script", () => {
  const html = stockPage({ ...s, name: "</script><img src=x onerror=alert(1)>" }, "7d", "https://s.io");
  const script = html.slice(html.indexOf("function nativeShare"), html.indexOf("function cp("));
  assert.ok(!script.includes("</script>") && !script.includes("<img"), script);
  assert.match(script, /\\u003c\/script>/);
});

test("the CoinGecko usage page lists every endpoint with its live count", () => {
  const html = usagePage([
    { name: "Ebun Stocks", usage: { since: "2026-12-14T00:00:00.000Z", requests: 7, failed: 1, endpoints: [{ endpoint: "/coins/markets", requests: 5, failed: 1 }, { endpoint: "/onchain/networks/solana/tokens/:address/ohlcv/:timeframe", requests: 2, failed: 0 }] } },
    { name: "Ebun Pay", usage: null },
  ]);
  assert.match(html, /How Ebun uses CoinGecko/);
  assert.match(html, /<code>\/coins\/markets<\/code>[\s\S]*?<td>5<\/td><td><span class="down">1<\/span><\/td>/);
  assert.match(html, /<code>\/ohlc<\/code>[\s\S]*?<td>2<\/td>/);
  assert.match(html, /Counts for Ebun Pay could not be read/);
  assert.match(html, /<b>7<\/b>/);
});

const profile = { gtScore: 76.1, gtDetails: { pool: 57, transaction: 80, creation: 100, info: 100, holders: 87.5 }, holders: 71691, top10Pct: 66.75, mintable: true, freezable: false, website: "https://xstocks.com", twitter: "xStocksFi", rank: 338, marketCap: 57_560_409, athUsd: 496, athChangePct: -28.7, change30d: -8.8, change1y: -22.3, categories: [] };

test("a stock page shows buying versus selling, size, safety and issuer controls, and the latest trades, all from CoinGecko", () => {
  const html = stockPage({ ...s, pressure24h: { buys: 1216, sells: 1196, buyers: 345, sellers: 376 }, change1h: -0.89 }, "7d", "https://s.io", { profile, trades: [{ at: "2026-12-14T10:51:32Z", kind: "buy", usd: 396, dex: "raydium-clmm" }] });
  assert.match(html, /Buying and selling, 24h/);
  assert.match(html, /<b class="up">1,216<\/b>/);
  assert.match(html, /Price in the last hour: <span class="down">-0\.89%/);
  assert.match(html, /CoinGecko rank<\/span><b class="">#338/);
  assert.match(html, /Top 10 wallets hold<\/span><b class="">66\.8%/);
  assert.match(html, /Issuer can create more<\/span><b class="">yes/);
  assert.match(html, /Issuer can freeze accounts<\/span><b class="">no/);
  assert.match(html, /Score parts: pool 57, trading 80, age 100/);
  assert.match(html, /Latest trades[\s\S]*10:51:32[\s\S]*raydium-clmm/);
  assert.match(html, /href="https:\/\/x\.com\/xStocksFi"/);
});

test("with nothing from CoinGecko the extra panels are left out, not filled with guesses", () => {
  const html = stockPage(s, "7d", "https://s.io");
  assert.ok(!/Buying and selling, 24h|Size and history|Latest trades|Issuer can/.test(html));
});

test("an issuer site that isn't a web link is never rendered", () => {
  const html = stockPage(s, "7d", "https://s.io", { profile: { ...profile, website: null, twitter: null } });
  assert.ok(!/Issuer site/.test(html));
});

test("the dashboard shows category totals and each stock's share of buys", () => {
  const html = dashboard([{ ...s, pressure24h: { buys: 300, sells: 100, buyers: 1, sellers: 1 } }], { "tokenized-stock": { name: "Tokenized Stocks", marketCap: 2.6e9, change24h: 0.27, volume24h: 3.96e8 } });
  assert.match(html, /Tokenized Stocks<\/b>: \$2\.60B market cap/);
  assert.match(html, /75% buys/);
  assert.ok(!/Category figures/.test(dashboard([s])), "no category line without data");
});

test("the dashboard lists what's moving, and the stock page lists its signals, each from a rule", () => {
  const moving = { ...s, symbol: "nvdax", change24h: 7.5 };
  const calm = { ...s, symbol: "calmx", volume24h: 1000 };
  const dash = dashboard([moving, calm]);
  assert.match(dash, /What's moving[\s\S]*NVDAX<\/b><\/a> is up 7\.50% in 24h/);
  assert.ok(!/CALMX<\/b><\/a>/.test(dash), "a calm stock isn't listed");
  assert.ok(!/What's moving/.test(dashboard([calm])), "nothing moving, no strip");
  const page = stockPage(s, "7d", "https://s.io", { signals: [{ kind: "move", level: "watch", text: "TSLAX is down 6.25% in 24h" }, { kind: "high", level: "note", text: "TSLAX is 41.2% below its all-time high" }] });
  assert.match(page, /Signals[\s\S]*<li style="font-weight:600">TSLAX is down 6\.25% in 24h<\/li><li>TSLAX is 41\.2% below/);
  assert.ok(!/<h2>Signals/.test(stockPage(s, "7d", "https://s.io")), "no signals, no panel");
});
