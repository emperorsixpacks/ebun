import { esc, pct, price, type Maybe } from "./format.js";

export interface Point { t: number; c: number }
export const RANGES = ["24h", "7d", "30d", "90d"] as const;
export type Range = (typeof RANGES)[number];
export const isRange = (v: string): v is Range => (RANGES as readonly string[]).includes(v);

export interface ChartInput { symbol: string; name: string; range: Range; points: Point[]; width?: number; height?: number }

export const changeOver = (p: Point[]): Maybe => (p.length >= 2 && p[0]!.c > 0 ? ((p[p.length - 1]!.c - p[0]!.c) / p[0]!.c) * 100 : null);

/** Where each point sits on the plot, shared by the SVG image and the interactive embed. */
export function layout(points: Point[], w: number, h: number, pad = { l: 16, r: 16, t: 70, b: 34 }) {
  const lo = Math.min(...points.map((p) => p.c)), hi = Math.max(...points.map((p) => p.c));
  const span = hi - lo || hi || 1;
  const t0 = points[0]!.t, t1 = points[points.length - 1]!.t || t0 + 1;
  return points.map((p) => ({
    x: pad.l + ((p.t - t0) / (t1 - t0 || 1)) * (w - pad.l - pad.r),
    y: pad.t + (1 - (p.c - lo) / span) * (h - pad.t - pad.b),
  }));
}

/** A self-contained SVG (no scripts, no external files) that email clients can show as an image. */
export function chartSvg({ symbol, name, range, points, width = 640, height = 320 }: ChartInput): string {
  const head = (extra: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(symbol)} price, ${range}" font-family="system-ui,-apple-system,Segoe UI,sans-serif">` +
    `<rect width="${width}" height="${height}" rx="12" fill="#EEF1EA"/>` +
    `<text x="16" y="30" font-size="18" font-weight="700" fill="#0F2A22">${esc(name)}</text>` +
    `<text x="${width - 16}" y="30" font-size="13" text-anchor="end" fill="#4a6359">${esc(symbol.toUpperCase())} · ${range}</text>` +
    extra +
    `<text x="16" y="${height - 12}" font-size="11" fill="#4a6359">Data provided by CoinGecko · onchain Solana prices</text></svg>`;

  if (points.length < 2) {
    return head(`<text x="${width / 2}" y="${height / 2}" font-size="15" text-anchor="middle" fill="#4a6359">Chart not available</text>`);
  }
  const xy = layout(points, width, height);
  const line = xy.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const base = height - 34;
  const area = `${line} L${xy[xy.length - 1]!.x.toFixed(1)} ${base} L${xy[0]!.x.toFixed(1)} ${base} Z`;
  const chg = changeOver(points);
  const colour = chg !== null && chg < 0 ? "#C8372D" : "#1F7A50";
  const last = points[points.length - 1]!.c;
  return head(
    `<text x="16" y="58" font-size="26" font-weight="800" fill="#0F2A22">${price(last)}</text>` +
      `<text x="${width - 16}" y="58" font-size="15" font-weight="700" text-anchor="end" fill="${colour}">${pct(chg)}</text>` +
      `<path d="${area}" fill="${colour}" fill-opacity="0.12"/>` +
      `<path d="${line}" fill="none" stroke="${colour}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`,
  );
}
