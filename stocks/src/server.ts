import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { chartSvg, isRange, type Range } from "./chart.js";
import { signalsFor } from "./signals.js";
import { cached, categoryStats, dailyCandles, findStock, listStocks, priceHistorySummary, priceSeries, recentTrades, stockDetail, stockProfile, type Stock } from "./data.js";
import { dashboard, emailPreviewPage, embedPage, groupEmail, groupPage, stockEmail, stockPage, usagePage } from "./pages.js";
import { coingeckoUsage, type Usage } from "./usage.js";
import { isTheme, listCardSvg, stockCardSvg } from "./share.js";
import { toGif, toPng } from "./render.js";

export const app = new Hono();
app.use("/api/*", cors());
app.use("/embed/*", cors());

const origin = (url: string) => process.env.PUBLIC_URL?.replace(/\/$/, "") ?? new URL(url).origin;
const rangeOf = (v: string | undefined): Range => (v && isRange(v) ? v : "7d");
const failed = (c: { text: (s: string, n: 502) => Response }) => c.text("CoinGecko data is unavailable right now. Try again shortly.", 502);

app.get("/health", (c) => c.json({ ok: true }));

/** The usage of the API service too, when its address is known, so the page covers both products. */
const apiUsage = async (): Promise<Usage | null> => {
  const base = process.env.API_URL?.replace(/\/$/, "");
  if (!base) return null;
  try { const r = await fetch(`${base}/usage`, { signal: AbortSignal.timeout(5000) }); return r.ok ? ((await r.json()) as Usage) : null; } catch { return null; }
};

app.get("/api/usage", (c) => c.json(coingeckoUsage()));
app.get("/coingecko", async (c) => c.html(usagePage([{ name: "Ebun Stocks", usage: coingeckoUsage() }, ...(process.env.API_URL ? [{ name: "Ebun Pay", usage: await apiUsage() }] : [])])));

app.get("/", async (c) => {
  try {
    // The category numbers are context; the page still works without them.
    const [stocks, cats] = await Promise.all([listStocks(), categoryStats().catch(() => ({}))]);
    return c.html(dashboard(stocks, cats));
  } catch (e) { console.error(e); return failed(c); }
});

app.get("/s/:symbol", async (c) => {
  try {
    const s = await findStock(c.req.param("symbol"));
    if (!s) return c.text("No such stock.", 404);
    // The longer view and the latest trades are extras: a failure leaves their panels out instead of failing the page.
    const [profile, trades, candles, detail, history] = await Promise.all([stockProfile(s).catch(() => undefined), recentTrades(s.address).catch(() => undefined), dailyCandles(s.address, 8).catch(() => undefined), stockDetail(s.address).catch(() => undefined), priceHistorySummary(s).catch(() => undefined)]);
    return c.html(stockPage(s, rangeOf(c.req.query("range")), origin(c.req.url), { profile, trades, history, signals: signalsFor(s, { candles, detail, profile }) }));
  } catch (e) { console.error(e); return failed(c); }
});

app.get("/api/stocks", async (c) => {
  try { return c.json({ source: "CoinGecko", stocks: await listStocks() }); } catch (e) { console.error(e); return failed(c); }
});

app.get("/api/stocks/:symbol/chart", async (c) => {
  try {
    const s = await findStock(c.req.param("symbol"));
    if (!s) return c.json({ error: "No such stock." }, 404);
    const range = rangeOf(c.req.query("range"));
    c.header("Cache-Control", "public, max-age=120");
    return c.json({ symbol: s.symbol, range, source: "CoinGecko", points: await priceSeries(s.address, range, s.id) });
  } catch (e) { console.error(e); return c.json({ error: "CoinGecko data is unavailable right now." }, 502); }
});

/** /embed/nvdax.svg is the picture for emails; /embed/nvdax is the interactive page for web pages. */
app.get("/embed/:name", async (c) => {
  const name = c.req.param("name");
  const svg = name.endsWith(".svg");
  try {
    const s = await findStock(svg ? name.slice(0, -4) : name);
    if (!s) return c.text("No such stock.", 404);
    const range = rangeOf(c.req.query("range"));
    if (!svg) return c.html(embedPage(s, range));
    // A failed series still returns a valid image saying the chart isn't available.
    const points = await priceSeries(s.address, range, s.id).catch(() => []);
    c.header("Content-Type", "image/svg+xml; charset=utf-8");
    c.header("Cache-Control", "public, max-age=300");
    return c.body(chartSvg({ symbol: s.symbol, name: s.name, range, points }));
  } catch (e) { console.error(e); return failed(c); }
});

const biggestMoves = async (): Promise<Stock[]> =>
  [...(await listStocks())].filter((s) => s.change7d !== null).sort((a, b) => Math.abs(b.change7d!) - Math.abs(a.change7d!)).slice(0, 8);

/** Up to 8 stocks named in ?s=nvdax,tslax. Unknown names are ignored. */
const picked = async (q: string | undefined): Promise<Stock[]> => {
  const want = [...new Set((q ?? "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean))].slice(0, 8);
  const all = await listStocks();
  return want.map((w) => all.find((s) => s.symbol.toLowerCase() === w || s.symbol.toLowerCase() === `${w}x`)).filter((s): s is Stock => !!s);
};

app.get("/m", async (c) => {
  try { return c.html(groupPage({ title: "Biggest moves in tokenized stocks this week", blurb: "The tokenized stocks on Solana that moved the most over 7 days.", stocks: await biggestMoves(), origin: origin(c.req.url), path: "/m", imagePath: "/share/market.png" })); }
  catch (e) { console.error(e); return failed(c); }
});

app.get("/l", async (c) => {
  try {
    const stocks = await picked(c.req.query("s"));
    if (!stocks.length) return c.text("Name some stocks, e.g. /l?s=nvdax,tslax", 400);
    const s = stocks.map((x) => x.symbol).join(",");
    return c.html(groupPage({ title: "My tokenized stocks", blurb: `${stocks.map((x) => x.symbol.toUpperCase()).join(", ")}: price and the week's move.`, stocks, origin: origin(c.req.url), path: `/l?s=${s}`, imagePath: `/share/list.png?s=${s}` }));
  } catch (e) { console.error(e); return failed(c); }
});

/** /email/nvdax, /email/market, /email/list?s=nvdax,tslax: the email version, to copy from. */
app.get("/email/:name", async (c) => {
  const name = c.req.param("name"), o = origin(c.req.url);
  try {
    if (name === "market" || name === "list") {
      const list = name === "market";
      const stocks = list ? await biggestMoves() : await picked(c.req.query("s"));
      if (!stocks.length) return c.text("Name some stocks, e.g. /email/list?s=nvdax,tslax", 400);
      const s = stocks.map((x) => x.symbol).join(",");
      const g = list
        ? { title: "Biggest moves in tokenized stocks this week", blurb: "The tokenized stocks on Solana that moved the most over 7 days.", path: "/m", img: "/share/market.png" }
        : { title: "My tokenized stocks", blurb: `${stocks.map((x) => x.symbol.toUpperCase()).join(", ")}: price and the week's move.`, path: `/l?s=${s}`, img: `/share/list.png?s=${s}` };
      const m = groupEmail({ title: g.title, blurb: g.blurb, stocks, link: `${o}${g.path}`, image: `${o}${g.img}` });
      return c.html(emailPreviewPage({ title: g.title, back: g.path, variants: [{ label: "Email version", html: m.still }], plain: m.plain }));
    }
    const s = await findStock(name);
    if (!s) return c.text("No such stock.", 404);
    const m = stockEmail(s, rangeOf(c.req.query("range")), o);
    return c.html(emailPreviewPage({ title: s.name, back: `/s/${encodeURIComponent(s.symbol)}`, variants: [{ label: "Animated (Gmail, Apple Mail)", html: m.animated }, { label: "Still picture (safest, and Outlook)", html: m.still }], plain: m.plain }));
  } catch (e) { console.error(e); return failed(c); }
});

/** The pictures behind the share links: /share/nvdax.png, /share/nvdax.gif (animated), /share/market.png, /share/list.png?s=... */
app.get("/share/:name", async (c) => {
  const m = /^([a-z0-9._-]+)\.(png|gif)$/i.exec(c.req.param("name"));
  if (!m) return c.text("Not found.", 404);
  const [, key, ext] = m as unknown as [string, string, "png" | "gif"];
  c.header("Cache-Control", "public, max-age=600");
  const send = (bytes: Uint8Array, type: string) => { c.header("Content-Type", type); return c.body(bytes as unknown as ArrayBuffer); };
  const theme = isTheme(c.req.query("theme")) ? (c.req.query("theme") as "light" | "dark") : "light";
  const weeks = async (stocks: Stock[]) => Object.fromEntries(await Promise.all(stocks.slice(0, 8).map(async (s) => [s.address, await priceSeries(s.address, "7d", s.id).catch(() => [])] as const)));
  try {
    if (key === "market" && ext === "png") { const m = await biggestMoves(); return send(toPng(listCardSvg("Biggest moves this week", m, await weeks(m), theme)), "image/png"); }
    if (key === "list" && ext === "png") { const l = await picked(c.req.query("s")); return send(toPng(listCardSvg("My tokenized stocks", l, await weeks(l), theme)), "image/png"); }
    const s = await findStock(key);
    if (!s) return c.text("No such stock.", 404);
    const range = rangeOf(c.req.query("range"));
    const [points, detail] = await Promise.all([priceSeries(s.address, range, s.id).catch(() => []), stockDetail(s.address).catch(() => undefined)]);
    if (ext === "png") return send(toPng(stockCardSvg(s, points, detail, range, 1, theme)), "image/png");
    const frames = 24;
    const gif = await cached(`gif:${s.address}:${range}:${theme}`, 10 * 60_000, async () =>
      toGif(Array.from({ length: frames }, (_, i) => stockCardSvg(s, points, detail, range, (i + 1) / frames, theme)), 600));
    return send(gif, "image/gif");
  } catch (e) { console.error(e); return failed(c); }
});

if (process.env.NODE_ENV !== "test" && !process.argv[1]?.endsWith(".test.ts")) {
  const port = Number(process.env.PORT ?? 8790);
  serve({ fetch: app.fetch, port }, () => console.log(`Ebun Stocks on :${port}`));
}
