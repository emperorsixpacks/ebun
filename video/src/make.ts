// Make a week's video from live CoinGecko data: npx tsx --env-file=../.env src/make.ts out.mp4 [nvdax tslax ...]
import { listStocks, loadWeek } from "@ebun/stocks";
import { renderWeek } from "./render.js";

const [out = "week.mp4", ...watched] = process.argv.slice(2);
const t0 = Date.now();
const facts = await loadWeek(await listStocks(), watched.map((s) => s.toLowerCase()));
console.log(`${facts.label}: ${facts.stocks.length} stocks. gainer=${facts.gainer?.symbol} loser=${facts.loser?.symbol} busiest=${facts.busiest?.symbol} holders=${facts.mostHolders?.symbol}  (${Date.now() - t0}ms)`);
const made = await renderWeek(facts, out, "./.work");
if (!made) { console.log("Nothing to make a video from."); process.exit(1); }
console.log(`Wrote ${made.file}: ${made.seconds.toFixed(1)}s, ${made.scenes.length} scenes, ${made.voiced ? "with voice" : "no voice"} (${Date.now() - t0}ms total)`);
for (const s of made.scenes) console.log(" ", s.seconds.toFixed(1).padStart(5), s.kind.padEnd(8), s.text);
