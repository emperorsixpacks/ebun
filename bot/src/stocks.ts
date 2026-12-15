import type { Bot } from "grammy";
import type { InlineQueryResult } from "grammy/types";
import { db, describePayment, listPayments, refreshCard } from "@ebun/api";
import { DAILY_CAP, alertMessage, alertable, dailyCandles, deepSignals, esc, findStock, listSignals, listStocks, pct, pressureSentence, price, recapText, usd, type Stock } from "@ebun/stocks";

/** "nvda" and "nvdax" both mean NVIDIA xStock. */
async function lookup(raw: string): Promise<Stock | undefined> {
  const k = raw.trim().toLowerCase().replace(/^\$/, "");
  return k ? (await findStock(k)) ?? (await findStock(`${k}x`)) : undefined;
}

const row = (s: Stock) => `<b>${esc(s.symbol.toUpperCase())}</b>  ${price(s.price)}  (${pct(s.change24h)} today, ${pct(s.change7d)} 7d)`;
const watched = async (userId: number) => (await db().query<{ symbol: string }>("select symbol from watchlist where user_id = $1 order by added_at", [userId])).rows.map((r) => r.symbol);
const unavailable = "CoinGecko data is unavailable right now. Try again in a minute.";

/** Make the message unfold the card for `path` (a large picture above the text). Without a public stocks address there is nothing to link to. */
const card = (stocksUrl: string | undefined, path: string) =>
  stocksUrl ? { link_preview_options: { url: `${stocksUrl}${path}`, prefer_large_media: true, show_above_text: true } } : { link_preview_options: { is_disabled: true } };
const shareLine = (stocksUrl: string | undefined, path: string) => (stocksUrl ? `\nShare it: ${stocksUrl}${path}` : "");
const listPath = (symbols: string[]) => (symbols.length ? `/l?s=${symbols.join(",")}` : "/m");

export function registerStocks(bot: Bot, stocksUrl?: string, webappUrl?: string) {
  /** The buttons under a reply: open the page, and Share, which opens Telegram's chat picker with an inline query already typed. */
  const open = (path = "", share?: string, buy?: string) => {
    const row = [
      // A Mini App button works only in a private chat, so the caller passes `buy` only there.
      ...(buy && webappUrl ? [{ text: "Buy", web_app: { url: `${webappUrl}/?buy=${buy}` } }] : []),
      ...(stocksUrl ? [{ text: "Open the dashboard", url: `${stocksUrl}${path}` }] : []),
      ...(stocksUrl && share ? [{ text: "Share", switch_inline_query: share }] : []),
    ];
    return row.length ? { reply_markup: { inline_keyboard: [row] } } : {};
  };

  bot.command("stocks", async (ctx) => {
    try {
      const top = (await listStocks()).slice(0, 8);
      await ctx.reply(["<b>Most traded tokenized stocks on Solana</b>", "", ...top.map(row), "", "Track one: /watch nvda · Details: /stock nvda · Buy: /buy nvda", "<i>Data provided by CoinGecko.</i>"].join("\n"), { parse_mode: "HTML", ...open("", "movers"), ...card(stocksUrl, "/m") });
    } catch { await ctx.reply(unavailable); }
  });

  bot.command("stock", async (ctx) => {
    try {
      const s = await lookup(ctx.match);
      if (!s) return void (await ctx.reply("Which stock? e.g. /stock nvda. See /stocks for the list."));
      await ctx.reply([`<b>${esc(s.name)}</b>`, row(s), `24h volume ${usd(s.volume24h)} · pool liquidity ${usd(s.liquidity)} · market cap ${usd(s.marketCap)}`, ...(pressureSentence(s.pressure24h) ? [esc(`${pressureSentence(s.pressure24h)}.`)] : []), "", esc(s.takeaway), "", "<i>Data provided by CoinGecko.</i>"].join("\n") + shareLine(stocksUrl, `/s/${s.symbol}`), { parse_mode: "HTML", ...open(`/s/${s.symbol}`, s.symbol, ctx.chat.type === "private" ? s.symbol.toLowerCase() : undefined), ...card(stocksUrl, `/s/${s.symbol}`) });
    } catch { await ctx.reply(unavailable); }
  });

  bot.command("buy", async (ctx) => {
    try {
      const s = await lookup(ctx.match);
      if (!s) return void (await ctx.reply("Which stock? e.g. /buy nvda. See /stocks for the list."));
      if (!webappUrl) return void (await ctx.reply("Buying isn't set up yet."));
      if (ctx.chat.type !== "private") return void (await ctx.reply(`To buy ${s.symbol.toUpperCase()}, message me directly and send /buy ${s.symbol.toLowerCase().replace(/x$/, "")}.`));
      await ctx.reply([`<b>${esc(s.name)}</b>`, row(s), "", "Pay with any token in your wallet. The stock goes straight into your own wallet; Ebun never holds it.", "", "<i>Data provided by CoinGecko. Tokenized stocks may be restricted in your country.</i>"].join("\n"), { parse_mode: "HTML", ...open(`/s/${s.symbol}`, s.symbol, s.symbol.toLowerCase()), ...card(stocksUrl, `/s/${s.symbol}`) });
    } catch { await ctx.reply(unavailable); }
  });

  bot.command("watch", async (ctx) => {
    try {
      const s = await lookup(ctx.match);
      if (!s) return void (await ctx.reply("Which stock? e.g. /watch nvda. See /stocks for the list."));
      await db().query("insert into watchlist (user_id, symbol) values ($1, $2) on conflict do nothing", [ctx.from!.id, s.symbol.toLowerCase()]);
      await ctx.reply(`Watching ${s.symbol.toUpperCase()}. You'll get a recap every Monday, and a message when something moves. /watchlist to see them all, /alerts off to stop the messages.`);
    } catch { await ctx.reply(unavailable); }
  });

  bot.command("unwatch", async (ctx) => {
    const s = await lookup(ctx.match);
    const sym = (s?.symbol ?? ctx.match.trim()).toLowerCase();
    const r = await db().query("delete from watchlist where user_id = $1 and symbol = $2", [ctx.from!.id, sym]);
    await ctx.reply(r.rowCount ? `Stopped watching ${sym.toUpperCase()}.` : "That one isn't on your list.");
  });

  /** /payments [word] lists payments received; /sent [word] lists payments made. The word matches the note, the person or the token. */
  for (const direction of ["received", "sent"] as const) {
    bot.command(direction === "received" ? "payments" : "sent", async (ctx) => {
      const search = ctx.match.trim() || undefined;
      const rows = await listPayments(ctx.from!.id, { direction, search, limit: 10 });
      if (!rows.length) return void (await ctx.reply(search ? `No ${direction} payments match "${search}".` : direction === "received" ? "No payments yet. When someone pays one of your bills it shows up here." : "You haven't paid anything yet."));
      const when = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
      await ctx.reply([search ? `${direction === "received" ? "Received" : "Sent"}, matching "${search}":` : direction === "received" ? "Payments you received:" : "Payments you sent:", "", ...rows.map((p) => `${when(p.at)}: ${describePayment(p)}${p.signature ? `\nhttps://solscan.io/tx/${p.signature}` : ""}`)].join("\n\n"), { link_preview_options: { is_disabled: true } });
    });
  }

  bot.command("watchlist", async (ctx) => {
    try {
      const mine = await watched(ctx.from!.id);
      if (!mine.length) return void (await ctx.reply("Your list is empty. Add stocks with /watch nvda, or browse /stocks."));
      const all = await listStocks();
      await ctx.reply(["<b>Your watchlist</b>", "", ...mine.map((m) => { const s = all.find((x) => x.symbol.toLowerCase() === m); return s ? row(s) : `${esc(m.toUpperCase())}  not available`; }), "", "<i>Data provided by CoinGecko.</i>"].join("\n") + shareLine(stocksUrl, listPath(mine)), { parse_mode: "HTML", ...open("", "mine"), ...card(stocksUrl, listPath(mine)) });
    } catch { await ctx.reply(unavailable); }
  });

  bot.command("share", async (ctx) => {
    try {
      const arg = ctx.match.trim();
      if (!stocksUrl) return void (await ctx.reply("Sharing isn't switched on yet."));
      if (!arg) {
        const mine = await watched(ctx.from!.id);
        return void (await ctx.reply(`${mine.length ? "Your watchlist" : "This week's biggest moves"}, as a card anyone can open:${shareLine(stocksUrl, listPath(mine))}`, card(stocksUrl, listPath(mine))));
      }
      const s = await lookup(arg);
      if (!s) return void (await ctx.reply("Which stock? e.g. /share nvda"));
      await ctx.reply(`${s.name}, as a card anyone can open:${shareLine(stocksUrl, `/s/${s.symbol}`)}`, card(stocksUrl, `/s/${s.symbol}`));
    } catch { await ctx.reply(unavailable); }
  });

  bot.command("alerts", async (ctx) => {
    const arg = String(ctx.match ?? "").trim().toLowerCase();
    if (arg === "on" || arg === "off") {
      await db().query("update users set alerts_off = $2 where telegram_id = $1", [ctx.from!.id, arg === "off"]);
      return void (await ctx.reply(arg === "off" ? "No more alerts. /alerts on brings them back." : "Alerts are on. I'll message you when a stock you watch makes a big move, trades far above its usual volume, or buyers and sellers pull against the price."));
    }
    const mine = await watched(ctx.from!.id);
    const off = (await db().query<{ alerts_off: boolean }>("select alerts_off from users where telegram_id = $1", [ctx.from!.id])).rows[0]?.alerts_off;
    await ctx.reply(`Alerts are ${off ? "off" : "on"}${mine.length ? ` for ${mine.map((m) => m.toUpperCase()).join(", ")}` : ". Watch a stock first: /watch nvda"}. /alerts ${off ? "on" : "off"} to switch.`);
  });

  bot.command("recap", async (ctx) => {
    const arg = ctx.match.trim().toLowerCase();
    if (arg === "off" || arg === "on") {
      await db().query("update users set recap_off = $2 where telegram_id = $1", [ctx.from!.id, arg === "off"]);
      return void (await ctx.reply(arg === "off" ? "No more weekly recaps. /recap on brings them back." : "Weekly recaps are on. They arrive on Mondays."));
    }
    try {
      const mine = await watched(ctx.from!.id);
      await ctx.reply(recapText(await listStocks(), mine) + shareLine(stocksUrl, listPath(mine)), { parse_mode: "HTML", ...open("", "mine"), ...card(stocksUrl, listPath(mine)) });
    } catch { await ctx.reply(unavailable); }
  });
}

/**
 * Inline results for @bot <something> in any chat: a stock by ticker or name, "movers" for the week, "mine" for the watchlist.
 * Returns undefined when the query isn't about stocks (empty, or starts with a number, which is a bill).
 */
export async function inlineStocks(q: string, userId: number, stocksUrl?: string): Promise<InlineQueryResult[] | undefined> {
  const text = q.trim().toLowerCase();
  if (!stocksUrl || !text || /^\d/.test(text)) return undefined;
  const result = (id: string, title: string, description: string, path: string, body: string): InlineQueryResult => ({
    type: "article", id, title, description,
    input_message_content: { message_text: `${body}\n${stocksUrl}${path}`, link_preview_options: { url: `${stocksUrl}${path}`, prefer_large_media: true, show_above_text: true } },
  });
  if (["movers", "market", "week"].includes(text)) return [result("m", "This week's biggest moves", "Tokenized stocks on Solana", "/m", "Biggest moves in tokenized stocks this week:")];
  if (["mine", "list", "watchlist"].includes(text)) {
    const mine = await watched(userId);
    return [result("l", mine.length ? "My watchlist" : "This week's biggest moves", mine.length ? mine.map((m) => m.toUpperCase()).join(", ") : "You aren't watching any yet", listPath(mine), mine.length ? "My tokenized stocks:" : "Biggest moves in tokenized stocks this week:")];
  }
  const key = text.replace(/^(stock|share)\s+/, "").replace(/^\$/, "");
  const all = await listStocks();
  return all
    .filter((s) => s.symbol.toLowerCase().startsWith(key) || s.name.toLowerCase().includes(key))
    .slice(0, 8)
    .map((s) => result(`s-${s.symbol}`, `${s.name} ${price(s.price)}`, `${pct(s.change7d)} over 7 days`, `/s/${s.symbol}`, `${s.name}: ${s.takeaway}`));
}

const MONDAY = 1, SEND_HOUR_UTC = 9;

/**
 * Every 30 minutes: on Monday morning (UTC), send the recap to everyone who has started the bot and hasn't had one this week.
 * Nobody has to ask for it. People tracking stocks get their own; everyone else gets the market's. /recap off stops it.
 */
export function startRecapScheduler(bot: Bot, stocksUrl?: string) {
  async function tick() {
    const now = new Date();
    if (now.getUTCDay() !== MONDAY || now.getUTCHours() < SEND_HOUR_UTC) return;
    try {
      // Claim the users first, so a restart mid-send can't send twice.
      const due = await db().query<{ telegram_id: string }>(
        `update users set recap_sent_at = now()
         where recap_off = false and (recap_sent_at is null or recap_sent_at < now() - interval '6 days')
         returning telegram_id`,
      );
      if (!due.rows.length) return;
      const all = await listStocks();
      for (const u of due.rows) {
        const id = Number(u.telegram_id);
        try {
          const mine = await watched(id);
          const tip = mine.length ? "" : "Track the ones you care about with /watch nvda and this becomes yours.\n";
          await bot.api.sendMessage(id, `${recapText(all, mine)}\n\n${tip}/recap off to stop these.${shareLine(stocksUrl, listPath(mine))}`, { parse_mode: "HTML", ...card(stocksUrl, listPath(mine)) });
        }
        catch (e) { console.error("recap not delivered to", id, e instanceof Error ? e.message : e); }
      }
    } catch (e) { console.error("recap run failed:", e instanceof Error ? e.message : e); }
  }
  setInterval(tick, 30 * 60_000).unref();
}


/**
 * Every 15 minutes: check each watched stock against CoinGecko's numbers and message the people watching it when it trips a signal
 * (a big move, a fast hour, price against buyers and sellers, trading far above its pool or its recent volume).
 * One alert per person, stock and kind of signal per day, and at most DAILY_CAP a day. /alerts off stops them.
 */
export function startAlerts(bot: Bot, stocksUrl?: string, webappUrl?: string) {
  async function tick() {
    try {
      const people = await db().query<{ id: string; symbols: string[] }>(
        `select u.telegram_id as id, array_agg(w.symbol) as symbols from users u join watchlist w on w.user_id = u.telegram_id
         where u.alerts_off = false group by u.telegram_id`,
      );
      if (!people.rows.length) return;
      const all = await listStocks();
      const bySymbol = new Map(all.map((s) => [s.symbol.toLowerCase(), s]));
      // Each distinct watched stock is analysed once, however many people watch it.
      const signals = new Map<string, ReturnType<typeof listSignals>>();
      for (const sym of new Set(people.rows.flatMap((p) => p.symbols))) {
        const s = bySymbol.get(sym);
        if (!s) continue;
        const candles = await dailyCandles(s.address, 8).catch(() => undefined);
        signals.set(sym, alertable([...listSignals(s), ...deepSignals(s, { candles })]));
      }
      for (const p of people.rows) {
        const id = Number(p.id);
        let sentToday = Number((await db().query<{ n: string }>("select count(*) as n from alerts_sent where user_id = $1 and day = current_date", [id])).rows[0]!.n);
        for (const sym of p.symbols) {
          const s = bySymbol.get(sym), found = signals.get(sym) ?? [];
          if (!s || !found.length || sentToday >= DAILY_CAP) continue;
          // Claim each kind of signal before sending, so a restart mid-run can't send it twice.
          const fresh = [];
          for (const sig of found) {
            const claimed = await db().query("insert into alerts_sent (user_id, symbol, kind) values ($1, $2, $3) on conflict do nothing returning kind", [id, sym, sig.kind]);
            if (claimed.rowCount && sentToday + fresh.length < DAILY_CAP) fresh.push(sig);
          }
          if (!fresh.length) continue;
          sentToday += fresh.length;
          const keyboard = [
            ...(webappUrl ? [{ text: "Buy", web_app: { url: `${webappUrl}/?buy=${sym}` } }] : []),
            ...(stocksUrl ? [{ text: "Details", url: `${stocksUrl}/s/${sym}` }] : []),
          ];
          try { await bot.api.sendMessage(id, alertMessage(s, fresh), { parse_mode: "HTML", ...(keyboard.length ? { reply_markup: { inline_keyboard: [keyboard] } } : {}), ...card(stocksUrl, `/s/${sym}`) }); }
          catch (e) { console.error("alert not delivered to", id, e instanceof Error ? e.message : e); }
        }
      }
    } catch (e) { console.error("alerts run failed:", e instanceof Error ? e.message : e); }
  }
  setInterval(tick, 15 * 60_000).unref();
  void tick();
}

/** Every minute, rewrite the card of any bill whose time ran out so its Pay button disappears. */
export function startBillExpiry() {
  async function tick() {
    try {
      // Claim before editing, so a restart never edits the same card twice.
      const { rows } = await db().query<{ ref: string }>(
        "update bills set expiry_shown = true where status = 'open' and expires_at <= now() and expiry_shown = false returning ref",
      );
      for (const r of rows) await refreshCard(r.ref);
    } catch (e) { console.error("Bill expiry sweep failed:", e); }
  }
  setInterval(tick, 60_000).unref();
  void tick();
}
