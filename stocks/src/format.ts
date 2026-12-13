/** A number that may be missing. Missing data is shown as "not available", never guessed. */
export type Maybe = number | null;

export const num = (v: unknown): Maybe => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

export const NA = "not available";

export const usd = (v: Maybe): string => {
  if (v === null) return NA;
  if (Math.abs(v) >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (Math.abs(v) >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (Math.abs(v) >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${v.toFixed(v >= 1 ? 2 : 4)}`;
};

export const price = (v: Maybe): string =>
  v === null ? NA : `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: v >= 1 ? 2 : 6 })}`;

export const pct = (v: Maybe): string => (v === null ? NA : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`);

export const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
