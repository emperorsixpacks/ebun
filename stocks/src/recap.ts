import { esc, NA, pct, price, usd } from "./format.js";
import type { Stock } from "./data.js";

const line = (s: Stock) => `<b>${esc(s.symbol.toUpperCase())}</b> ${pct(s.change7d)} · ${price(s.price)}`;

/**
 * The weekly recap as Telegram HTML: biggest movers over 7 days among the stocks being tracked
 * (or the busiest stocks when nothing is tracked). Only numbers fetched from CoinGecko appear.
 */
export function recapText(all: Stock[], watched: string[]): string {
  const mine = all.filter((s) => watched.includes(s.symbol.toLowerCase()));
  const set = mine.length ? mine : all.slice(0, 10);
  const head = mine.length ? "Your week in tokenized stocks" : "This week in tokenized stocks";
  const moved = set.filter((s) => s.change7d !== null).sort((a, b) => b.change7d! - a.change7d!);
  const up = moved.filter((s) => s.change7d! > 0).slice(0, 3);
  const down = moved.filter((s) => s.change7d! < 0).slice(-3).reverse();
  const busiest = [...set].filter((s) => s.volume24h !== null).sort((a, b) => b.volume24h! - a.volume24h!)[0];

  const out = [`<b>${head}</b>`, ""];
  if (up.length) out.push("Up", ...up.map(line), "");
  if (down.length) out.push("Down", ...down.map(line), "");
  if (!up.length && !down.length) out.push(`No 7-day moves ${NA} for these stocks right now.`, "");
  if (busiest) out.push(`Busiest today: <b>${esc(busiest.symbol.toUpperCase())}</b> with ${usd(busiest.volume24h)} traded`);
  out.push("", `<i>Data provided by CoinGecko. Not financial advice.</i>`);
  return out.join("\n");
}
