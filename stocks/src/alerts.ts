import { esc, pct, price } from "./format.js";
import type { Stock } from "./data.js";
import type { Signal } from "./signals.js";

/** Only "watch" signals are worth interrupting someone for. */
export const alertable = (signals: Signal[]): Signal[] => signals.filter((s) => s.level === "watch");

/** The most alerts one person gets in a day. */
export const DAILY_CAP = 6;

/** The Telegram message for a watched stock that tripped signals. Every line comes from CoinGecko's numbers. */
export function alertMessage(s: Stock, signals: Signal[]): string {
  return [
    `<b>${esc(s.symbol.toUpperCase())}</b>  ${price(s.price)}  (${pct(s.change24h)} today, ${pct(s.change7d)} 7d)`,
    ...signals.map((x) => `• ${esc(x.text)}`),
    "",
    "<i>Data provided by CoinGecko. This describes what happened; it isn't advice. /alerts off to stop these.</i>",
  ].join("\n");
}
