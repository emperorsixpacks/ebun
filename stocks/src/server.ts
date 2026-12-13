import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { chartSvg, isRange, type Range } from "./chart.js";
import { findStock, listStocks, priceSeries } from "./data.js";
import { dashboard, embedPage, stockPage } from "./pages.js";

export const app = new Hono();
app.use("/api/*", cors());
app.use("/embed/*", cors());

const origin = (url: string) => process.env.PUBLIC_URL?.replace(/\/$/, "") ?? new URL(url).origin;
const rangeOf = (v: string | undefined): Range => (v && isRange(v) ? v : "7d");
const failed = (c: { text: (s: string, n: 502) => Response }) => c.text("CoinGecko data is unavailable right now. Try again shortly.", 502);

app.get("/health", (c) => c.json({ ok: true }));

app.get("/", async (c) => {
  try { return c.html(dashboard(await listStocks())); } catch (e) { console.error(e); return failed(c); }
});

app.get("/s/:symbol", async (c) => {
  try {
    const s = await findStock(c.req.param("symbol"));
    return s ? c.html(stockPage(s, rangeOf(c.req.query("range")), origin(c.req.url))) : c.text("No such stock.", 404);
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
    return c.json({ symbol: s.symbol, range, source: "CoinGecko", points: await priceSeries(s.address, range) });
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
    const points = await priceSeries(s.address, range).catch(() => []);
    c.header("Content-Type", "image/svg+xml; charset=utf-8");
    c.header("Cache-Control", "public, max-age=300");
    return c.body(chartSvg({ symbol: s.symbol, name: s.name, range, points }));
  } catch (e) { console.error(e); return failed(c); }
});

if (process.env.NODE_ENV !== "test" && !process.argv[1]?.endsWith(".test.ts")) {
  const port = Number(process.env.PORT ?? 8790);
  serve({ fetch: app.fetch, port }, () => console.log(`Ebun Stocks on :${port}`));
}
