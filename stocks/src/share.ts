import { esc, pct, price, usd, type Maybe } from "./format.js";
import { changeOver, layout, type Point } from "./chart.js";
import type { Detail, Stock } from "./data.js";
import type { Signal } from "./signals.js";

export const CARD_W = 1200, CARD_H = 630;
const FONT = "Liberation Sans, sans-serif";
export type Theme = "light" | "dark";
export const isTheme = (v: string | undefined): v is Theme => v === "light" || v === "dark";

const PALETTE = {
  light: { bg: "#EEF1EA", ink: "#0F2A22", soft: "#4a6359", up: "#1F7A50", down: "#C8372D", gold: "#F0B429", line: "#0F2A22" },
  dark: { bg: "#0F2A22", ink: "#EEF1EA", soft: "#9DB5A9", up: "#3FCB8C", down: "#FF6B5E", gold: "#F0B429", line: "#EEF1EA" },
} as const;
const pal = (t: Theme) => PALETTE[t];
const colour = (v: Maybe, t: Theme) => (v !== null && v < 0 ? pal(t).down : pal(t).up);

/** Break text into lines of at most `max` characters, at spaces. */
export function wrap(text: string, max: number, lines = 2): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/)) {
    if ((cur + " " + w).trim().length > max && cur) { out.push(cur); cur = w; } else cur = (cur + " " + w).trim();
  }
  if (cur) out.push(cur);
  if (out.length > lines) { out.length = lines; out[lines - 1] = out[lines - 1]!.replace(/[ ,.]*\S*$/, "") + "…"; }
  return out;
}

const frame = (inner: string, t: Theme) => {
  const c = pal(t);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}" font-family="${FONT}">` +
    `<rect width="${CARD_W}" height="${CARD_H}" fill="${c.bg}"/><rect x="0" y="0" width="${CARD_W}" height="10" fill="${c.gold}"/>${inner}` +
    `<text x="60" y="610" font-size="18" fill="${c.soft}">Data provided by CoinGecko · onchain Solana · ebun stocks</text></svg>`;
};

const stat = (x: number, label: string, value: string, t: Theme) =>
  `<text x="${x}" y="522" font-size="18" fill="${pal(t).soft}">${esc(label)}</text><text x="${x}" y="556" font-size="30" font-weight="700" fill="${pal(t).ink}">${esc(value)}</text>`;

/**
 * The 1200x630 share card for one stock. `progress` (0 to 1) draws only part of the line, which is how the animated GIF is made;
 * 1 is the finished card.
 */
export function stockCardSvg(s: Stock, points: Point[], d: Detail | undefined, range: string, progress = 1, theme: Theme = "light"): string {
  const c = pal(theme);
  const n = points.length;
  const xy = n >= 2 ? layout(points, CARD_W, CARD_H, { l: 60, r: 60, t: 190, b: 235 }) : [];
  const upto = n >= 2 ? Math.max(1, Math.round(progress * (n - 1))) : 0;
  const shown = points.slice(0, upto + 1);
  const chg = n >= 2 ? changeOver(shown) : null;
  const col = colour(chg, theme);
  const head = shown.length ? shown[shown.length - 1]!.c : s.price;

  let chart = `<text x="${CARD_W / 2}" y="300" font-size="26" text-anchor="middle" fill="${c.soft}">Chart not available</text>`;
  if (n >= 2) {
    const pts = xy.slice(0, upto + 1);
    const line = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
    const base = CARD_H - 235;
    const area = `${line} L${pts[pts.length - 1]!.x.toFixed(1)} ${base} L${pts[0]!.x.toFixed(1)} ${base} Z`;
    chart = `<path d="${area}" fill="${col}" fill-opacity="0.13"/><path d="${line}" fill="none" stroke="${col}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>` +
      `<circle cx="${pts[pts.length - 1]!.x.toFixed(1)}" cy="${pts[pts.length - 1]!.y.toFixed(1)}" r="9" fill="${col}"/>`;
  }
  const take = wrap(s.takeaway, 78, 2).map((l, i) => `<text x="60" y="${436 + i * 32}" font-size="25" fill="${c.ink}">${esc(l)}</text>`).join("");
  const pool = d?.topPool ? `${d.topPool.name.replace(/\s*\d+(\.\d+)?%$/, "")}${d.topPool.share !== null ? ` (${Math.round(d.topPool.share)}%)` : ""}` : "not available";
  return frame(
    `<text x="60" y="78" font-size="44" font-weight="700" fill="${c.ink}">${esc(s.name)}</text>` +
      `<text x="${CARD_W - 60}" y="78" font-size="26" text-anchor="end" fill="${c.soft}">${esc(s.symbol.toUpperCase())} · ${esc(range)}</text>` +
      `<text x="60" y="158" font-size="84" font-weight="700" fill="${c.ink}">${price(head)}</text>` +
      `<text x="${CARD_W - 60}" y="158" font-size="48" font-weight="700" text-anchor="end" fill="${col}">${pct(chg)}</text>` +
      chart + take +
      stat(60, "24h volume", usd(s.volume24h), theme) + stat(330, "Pool liquidity", usd(s.liquidity), theme) +
      stat(640, "Holders", d?.holders != null ? Math.round(d.holders).toLocaleString("en-US") : "not available", theme) + stat(850, "Top pool", pool, theme),
    theme,
  );
}

/** A small line for one row of the list card: the stock's last week, scaled to its own range. Empty when there's no data. */
function sparkline(points: Point[] | undefined, x: number, y: number, w: number, h: number, col: string): string {
  if (!points || points.length < 2) return `<text x="${x}" y="${y + h - 2}" font-size="22" fill="#7d8f86">not available</text>`;
  const lo = Math.min(...points.map((p) => p.c)), hi = Math.max(...points.map((p) => p.c)), span = hi - lo || 1;
  const t0 = points[0]!.t, t1 = points[points.length - 1]!.t;
  const xy = points.map((p) => [x + ((p.t - t0) / (t1 - t0 || 1)) * w, y + (1 - (p.c - lo) / span) * h] as const);
  const line = xy.map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(" ");
  const last = xy[xy.length - 1]!;
  return `<path d="${line}" fill="none" stroke="${col}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="5" fill="${col}"/>`;
}

/** A card for several stocks: price, the week's move, and a small chart of the week each. For the market, a watchlist, or a recap. */
export function listCardSvg(title: string, stocks: Stock[], series: Record<string, Point[]> = {}, theme: Theme = "light"): string {
  const c = pal(theme);
  const rows = stocks.slice(0, 8);
  const body = rows.map((s, i) => {
    const y = 156 + i * 55;
    const v = s.change7d;
    return `<text x="60" y="${y}" font-size="30" font-weight="700" fill="${c.ink}">${esc(s.symbol.toUpperCase())}</text>` +
      `<text x="250" y="${y}" font-size="28" fill="${c.ink}">${price(s.price)}</text>` +
      `<text x="520" y="${y}" font-size="28" font-weight="700" fill="${colour(v, theme)}">${pct(v)}</text>` +
      sparkline(series[s.address], 760, y - 28, 380, 30, colour(v, theme));
  }).join("");
  return frame(
    `<text x="60" y="78" font-size="44" font-weight="700" fill="${c.ink}">${esc(title)}</text>` +
      `<text x="250" y="118" font-size="18" fill="${c.soft}">PRICE</text><text x="520" y="118" font-size="18" fill="${c.soft}">7 DAYS</text><text x="760" y="118" font-size="18" fill="${c.soft}">THE WEEK</text>` +
      (rows.length ? body : `<text x="60" y="200" font-size="28" fill="${c.soft}">Nothing to show right now</text>`),
    theme,
  );
}

/** One short phrase for why a stock is on the "what's moving" card, from the strongest thing the data says about it. */
export function reasonFor(s: Stock, signals: Signal[]): string {
  const has = (k: Signal["kind"]) => signals.some((x) => x.kind === k);
  const p = s.pressure24h;
  if (has("hour") && s.change1h !== null) return `${pct(s.change1h)} in the last hour`;
  if (has("divergence") && p) return s.change24h !== null && s.change24h < 0 ? `down, but ${p.buyers} buyers vs ${p.sellers} sellers` : `up, but ${p.sellers} sellers vs ${p.buyers} buyers`;
  if (has("turnover") && s.volume24h !== null && s.liquidity) return `traded ${(s.volume24h / s.liquidity).toFixed(1)}x its pool today`;
  if (has("volume")) return "volume well above its usual";
  if (p && (has("buying") || has("selling"))) return `${p.buys} buys vs ${p.sells} sells today`;
  if (has("move")) return "a big move in 24 hours";
  const first = signals[0]?.text ?? "";
  return first.length > 56 ? `${first.slice(0, 55)}…` : first;
}

/** "What's moving today": the stocks that tripped a signal, each with its 24h move, why it is listed, and its week as a small chart. */
export function movingCardSvg(rows: { stock: Stock; signals: Signal[] }[], series: Record<string, Point[]> = {}, theme: Theme = "light", date = new Date()): string {
  const c = pal(theme);
  const shown = rows.slice(0, 5);
  // Fewer rows get more room, so the card never looks half empty.
  const step = shown.length <= 3 ? 120 : shown.length === 4 ? 100 : 82;
  const when = date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const body = shown.map(({ stock: s, signals }, i) => {
    const y = 184 + i * step;
    const v = s.change24h;
    return `<line x1="60" y1="${y - 46}" x2="1140" y2="${y - 46}" stroke="${c.line}" stroke-opacity="0.12"/>` +
      `<text x="60" y="${y}" font-size="38" font-weight="700" fill="${c.ink}">${esc(s.symbol.toUpperCase())}</text>` +
      `<text x="60" y="${y + 26}" font-size="20" fill="${c.soft}">${esc(reasonFor(s, signals))}</text>` +
      `<text x="590" y="${y}" font-size="28" fill="${c.ink}">${price(s.price)}</text>` +
      `<text x="590" y="${y + 26}" font-size="18" fill="${c.soft}">price</text>` +
      `<text x="790" y="${y}" font-size="40" font-weight="700" fill="${colour(v, theme)}">${pct(v)}</text>` +
      `<text x="790" y="${y + 26}" font-size="18" fill="${c.soft}">24 hours</text>` +
      sparkline(series[s.address], 960, y - 30, 180, 44, colour(v, theme));
  }).join("");
  return frame(
    `<text x="60" y="78" font-size="46" font-weight="700" fill="${c.ink}">What's moving today</text>` +
      `<text x="60" y="112" font-size="22" fill="${c.soft}">${esc(when)} · tokenized stocks on Solana · not financial advice</text>` +
      (shown.length ? body : `<text x="60" y="230" font-size="32" fill="${c.soft}">Nothing is moving more than usual right now.</text>`),
          theme,
  );
}
