export const C = { bg: "#0F2A22", paper: "#EEF1EA", soft: "#9DB5A9", gold: "#F0B429", up: "#3FCB8C", down: "#FF6B5E", panel: "#16382E" };
export const FONT = "Lib, Liberation Sans, Arial, sans-serif";

export const usd = (v: number | null) => (v === null ? "not available" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toFixed(2)}`);
export const price = (v: number | null) => (v === null ? "not available" : `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: v >= 1 ? 2 : 6 })}`);
export const pct = (v: number | null) => (v === null ? "not available" : `${v > 0 ? "+" : ""}${v.toFixed(1)}%`);
export const tone = (v: number | null) => (v !== null && v < 0 ? C.down : C.up);
