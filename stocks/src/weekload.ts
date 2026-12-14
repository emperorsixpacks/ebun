import { dailyCandles, stockDetail, type Stock } from "./data.js";
import { weekFacts, weekStock, type WeekFacts, type WeekStock } from "./week.js";

const MAX_STOCKS = 12;

/**
 * Gather a week's CoinGecko data for someone's watchlist, or for the busiest stocks when they have none.
 * A stock whose history can't be fetched is kept with what we do have, so one failure doesn't empty the video.
 */
export async function loadWeek(all: Stock[], watched: string[]): Promise<WeekFacts> {
  const mine = all.filter((s) => watched.includes(s.symbol.toLowerCase()));
  const set = (mine.length ? mine : all).slice(0, MAX_STOCKS);
  const out: WeekStock[] = [];
  for (let i = 0; i < set.length; i += 4) {
    const batch = await Promise.all(
      set.slice(i, i + 4).map(async (s) => {
        const [c, d] = await Promise.allSettled([dailyCandles(s.address, 14), stockDetail(s.address)]);
        return weekStock(s, c.status === "fulfilled" ? c.value : [], d.status === "fulfilled" ? d.value : undefined);
      }),
    );
    out.push(...batch);
  }
  return weekFacts(mine.length ? "Your watchlist" : "The market", out);
}
