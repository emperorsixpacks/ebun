import { price } from "./format.js";
import type { WeekFacts, WeekStock } from "./week.js";

export type SceneKind = "intro" | "gainer" | "loser" | "busiest" | "holders" | "roundup" | "outro";

export interface Scene {
  kind: SceneKind;
  /** What the narrator says, and the caption shown on screen. Every number in it comes from `facts`. */
  text: string;
  /** The stock this scene is about, if any. */
  symbol?: string;
}

const pc = (v: number) => `${Math.abs(v).toFixed(1)} percent`;
const nm = (s: WeekStock) => s.name.replace(/\s*xStock$/i, "");
const compact = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n >= 1e3 ? `${Math.round(n / 1e3)} thousand` : String(Math.round(n)));

/**
 * The video's scenes and narration, written by rules from the week's CoinGecko data.
 * A scene appears only when there is something true to say, and each line stays short enough to speak in one go.
 */
export function weekScript(f: WeekFacts): Scene[] {
  if (!f.stocks.length) return [];
  const scenes: Scene[] = [];
  const what = f.label === "Your watchlist" ? "your watchlist" : "the market";
  scenes.push({ kind: "intro", text: `Here's your week in tokenized stocks, across ${f.stocks.length === 1 ? "one stock" : `${f.stocks.length} stocks`} on ${what}.` });

  if (f.gainer) scenes.push({ kind: "gainer", symbol: f.gainer.symbol, text: `Your biggest gainer was ${nm(f.gainer)}, up ${pc(f.gainer.change7d!)}${f.gainer.price !== null ? `, now ${price(f.gainer.price)}` : ""}.` });
  if (f.loser) scenes.push({ kind: "loser", symbol: f.loser.symbol, text: `The biggest drop was ${nm(f.loser)}, down ${pc(f.loser.change7d!)}${f.loser.price !== null ? `, now ${price(f.loser.price)}` : ""}.` });
  if (f.busiest) scenes.push({ kind: "busiest", symbol: f.busiest.symbol, text: `Trading in ${nm(f.busiest)} picked up: ${pc(f.busiest.volumeShift!)} more volume than the week before.` });
  if (f.mostHolders) {
    const h = f.mostHolders;
    scenes.push({ kind: "holders", symbol: h.symbol, text: `${nm(h)} is attracting holders: up ${pc(h.holdersChange!)} this week${h.holders !== null ? `, to ${compact(h.holders)}` : ""}.` });
  }
  if (f.stocks.length > 1) {
    const list = [...f.stocks].filter((s) => s.change7d !== null).sort((a, b) => b.change7d! - a.change7d!).slice(0, 5);
    if (list.length > 1) scenes.push({ kind: "roundup", text: `Across the board: ${list.map((s) => `${nm(s)} ${s.change7d! >= 0 ? "up" : "down"} ${pc(s.change7d!)}`).slice(0, 3).join(", ")}.` });
  }
  scenes.push({ kind: "outro", text: "That's your week. Data provided by CoinGecko. This isn't financial advice." });
  return scenes;
}
