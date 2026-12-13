import { esc, pct, price, usd, type Maybe } from "./format.js";
import { changeOver, layout, type Point } from "./chart.js";
import type { Detail, Stock } from "./data.js";

export const CARD_W = 1200, CARD_H = 630;
const FONT = "Liberation Sans, sans-serif";
const INK = "#0F2A22", SOFT = "#4a6359", PAPER = "#EEF1EA", UP = "#1F7A50", DOWN = "#C8372D", GOLD = "#F0B429";
const colour = (v: Maybe) => (v !== null && v < 0 ? DOWN : UP);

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

const frame = (inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}" font-family="${FONT}">` +
  `<rect width="${CARD_W}" height="${CARD_H}" fill="${PAPER}"/><rect x="0" y="0" width="${CARD_W}" height="10" fill="${GOLD}"/>${inner}` +
  `<text x="60" y="610" font-size="18" fill="${SOFT}">Data from CoinGecko · onchain Solana · ebun stocks</text></svg>`;

const stat = (x: number, label: string, value: string) =>
  `<text x="${x}" y="522" font-size="18" fill="${SOFT}">${esc(label)}</text><text x="${x}" y="556" font-size="30" font-weight="700" fill="${INK}">${esc(value)}</text>`;

/**
 * The 1200x630 share card for one stock. `progress` (0 to 1) draws only part of the line, which is how the animated GIF is made;
 * 1 is the finished card.
 */
export function stockCardSvg(s: Stock, points: Point[], d: Detail | undefined, range: string, progress = 1): string {
  const n = points.length;
  const xy = n >= 2 ? layout(points, CARD_W, CARD_H, { l: 60, r: 60, t: 190, b: 235 }) : [];
  const upto = n >= 2 ? Math.max(1, Math.round(progress * (n - 1))) : 0;
  const shown = points.slice(0, upto + 1);
  const chg = n >= 2 ? changeOver(shown) : null;
  const col = colour(chg);
  const head = shown.length ? shown[shown.length - 1]!.c : s.price;

  let chart = `<text x="${CARD_W / 2}" y="300" font-size="26" text-anchor="middle" fill="${SOFT}">Chart not available</text>`;
  if (n >= 2) {
    const pts = xy.slice(0, upto + 1);
    const line = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
    const base = CARD_H - 235;
    const area = `${line} L${pts[pts.length - 1]!.x.toFixed(1)} ${base} L${pts[0]!.x.toFixed(1)} ${base} Z`;
    chart = `<path d="${area}" fill="${col}" fill-opacity="0.13"/><path d="${line}" fill="none" stroke="${col}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>` +
      `<circle cx="${pts[pts.length - 1]!.x.toFixed(1)}" cy="${pts[pts.length - 1]!.y.toFixed(1)}" r="9" fill="${col}"/>`;
  }
  const take = wrap(s.takeaway, 78, 2).map((l, i) => `<text x="60" y="${436 + i * 32}" font-size="25" fill="${INK}">${esc(l)}</text>`).join("");
  const pool = d?.topPool ? `${d.topPool.name.replace(/\s*\d+(\.\d+)?%$/, "")}${d.topPool.share !== null ? ` (${Math.round(d.topPool.share)}%)` : ""}` : "not available";
  return frame(
    `<text x="60" y="78" font-size="44" font-weight="700" fill="${INK}">${esc(s.name)}</text>` +
      `<text x="${CARD_W - 60}" y="78" font-size="26" text-anchor="end" fill="${SOFT}">${esc(s.symbol.toUpperCase())} · ${esc(range)}</text>` +
      `<text x="60" y="158" font-size="84" font-weight="700" fill="${INK}">${price(head)}</text>` +
      `<text x="${CARD_W - 60}" y="158" font-size="48" font-weight="700" text-anchor="end" fill="${col}">${pct(chg)}</text>` +
      chart + take +
      stat(60, "24h volume", usd(s.volume24h)) + stat(330, "Pool liquidity", usd(s.liquidity)) +
      stat(640, "Holders", d?.holders != null ? Math.round(d.holders).toLocaleString("en-US") : "not available") + stat(850, "Top pool", pool),
  );
}

/** A grid card for several stocks: the week's moves side by side. Used for the market, a watchlist, or a recap. */
export function listCardSvg(title: string, stocks: Stock[]): string {
  const rows = stocks.slice(0, 8);
  const maxMove = Math.max(1, ...rows.map((s) => Math.abs(s.change7d ?? 0)));
  const body = rows.map((s, i) => {
    const y = 150 + i * 56;
    const v = s.change7d;
    const w = v === null ? 0 : Math.max(4, (Math.abs(v) / maxMove) * 250);
    const barX = v !== null && v < 0 ? 900 - w : 900;
    return `<text x="60" y="${y}" font-size="30" font-weight="700" fill="${INK}">${esc(s.symbol.toUpperCase())}</text>` +
      `<text x="250" y="${y}" font-size="28" fill="${INK}">${price(s.price)}</text>` +
      `<text x="470" y="${y}" font-size="28" font-weight="700" fill="${colour(v)}">${pct(v)}</text>` +
      `<rect x="${barX}" y="${y - 24}" width="${w}" height="26" rx="4" fill="${colour(v)}" fill-opacity="0.85"/>`;
  }).join("");
  return frame(
    `<text x="60" y="78" font-size="44" font-weight="700" fill="${INK}">${esc(title)}</text>` +
      `<text x="250" y="118" font-size="18" fill="${SOFT}">PRICE</text><text x="470" y="118" font-size="18" fill="${SOFT}">7 DAYS</text><line x1="900" y1="128" x2="900" y2="${150 + 7 * 56 - 24}" stroke="${SOFT}" stroke-opacity="0.35"/>` +
      (rows.length ? body : `<text x="60" y="200" font-size="28" fill="${SOFT}">Nothing to show right now</text>`),
  );
}
