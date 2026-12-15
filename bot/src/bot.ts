import { Bot, InlineKeyboard, InputFile, type Context } from "grammy";
import { CURRENCIES, claimWaiting, nameOf, billCard, cardKeyboard, claimable, reserved, createBill, getBill, getMembers, getSlots, hasPayoutWallet, joinBill, lockBill, parseInlineBill, refreshCard, setBillMessage, setPayoutWallet, upsertUser, type Bill, type Target } from "@ebun/api";
import { createAgent, looksLikeBill } from "./agent.js";
import { createAnalyst } from "./analyst.js";
import { planNotifications } from "./notify.js";
import { MAX_TRIES, PENDING_MINUTES, allowed, parsePayRequest, type Pending } from "./payme.js";
import { groupMessageLink } from "./grouplink.js";
import { esc, senderHtml } from "./sender.js";
import { richText } from "./richtext.js";
import { qrPng } from "./qr.js";
import { loadSession, saveExchange, type Turn } from "./session.js";
import { db } from "@ebun/api";
import { findStock, listStocks, movingCardSvg, priceSeries, toPng, whatsMoving } from "@ebun/stocks";
import { inlineStocks, registerStocks } from "./stocks.js";

export interface BotConfig { token: string; groqKey: string; groqModel: string; webappUrl?: string; stocksUrl?: string }

export function createBot(cfg: BotConfig) {
  const bot = new Bot(cfg.token);
  const agent = createAgent(cfg.groqKey, cfg.groqModel);
  const analyst = createAnalyst(cfg.groqKey, cfg.groqModel, async (id) => (await db().query<{ symbol: string }>("select symbol from watchlist where user_id = $1 order by added_at", [id])).rows.map((x) => x.symbol));

  bot.use(async (ctx, next) => {
    if (ctx.from) await upsertUser({ id: ctx.from.id, username: ctx.from.username, firstName: ctx.from.first_name });
    await next();
  });

  const link = (ctx: Context, ref: string) => `https://t.me/${ctx.me.username}?start=${ref}`;
  const inGroup = (ctx: Context) => ctx.chat?.type === "group" || ctx.chat?.type === "supergroup";

  /** Post a bill's card with its buttons, and remember the message so it can be updated as people join and pay. */
  async function postBill(ctx: Context, bill: Bill) {
    const slots = await getSlots(bill.ref);
    const card = billCard(bill, slots, await getMembers(bill.ref));
    // A bill made out to named people is delivered to them directly, and only they can pay it. The link is shown only if someone could not be reached (see messagePeople); the QR button stays for the rest.
    const shareLine = inGroup(ctx) || reserved(slots) ? "" : `\n\nShare this link, or forward this message:\n${link(ctx, bill.ref)}`;
    const sent = await ctx.reply(`${card}${shareLine}`, {
      reply_markup: { inline_keyboard: cardKeyboard(bill, ctx.me.username!, slots, cfg.webappUrl) },
    });
    await setBillMessage(bill.ref, sent.chat.id, sent.message_id);
    if (!inGroup(ctx)) await messagePeople(ctx, bill, slots);
    else if (ctx.chat && "title" in ctx.chat) {
      // Tagged people in a group get the bill privately too, with the group's name and a link back to it so they can check it is real.
      const chat = ctx.chat as { id: number; title: string; username?: string };
      await messagePeople(ctx, bill, slots, { title: chat.title, link: groupMessageLink(chat.id, sent.message_id, chat.username) });
    }
  }

  /**
   * In a private chat the bill is for the people the creator named. Message each one the pay link directly.
   * Telegram only lets a bot write to someone who has started it, so anyone else is listed for the creator to send the link to.
   */
  async function messagePeople(ctx: Context, bill: Bill, slots: Awaited<ReturnType<typeof getSlots>>, group?: { title: string; link?: string }) {
    const named = slots.filter((x) => x.userId !== null || x.username !== null);
    if (!named.length) return;
    const ids = named.map((x) => x.userId).filter((x): x is number => x !== null);
    const names = named.map((x) => x.username).filter((x): x is string => x !== null);
    const rows = (await db().query<{ telegram_id: string; username: string | null }>(
      "select telegram_id, username from users where telegram_id = any($1::bigint[]) or lower(username) = any($2::text[])", [ids, names],
    )).rows;
    const plan = planNotifications(named, rows.map((r) => ({ telegramId: Number(r.telegram_id), username: r.username })), ctx.from!.id);
    const fromHtml = senderHtml({ id: ctx.from!.id, name: [ctx.from!.first_name, ctx.from!.last_name].filter(Boolean).join(" "), username: ctx.from!.username });
    const done: string[] = [], manual = [...plan.manual];
    for (const r of plan.reach) {
      try {
        await bot.api.sendMessage(r.telegramId, `${fromHtml} billed you ${r.amount.toLocaleString()} ${esc(bill.currency)}${bill.note ? ` for ${esc(bill.note)}` : ""}${group ? ` in the group “${esc(group.title)}”` : ""}.${group ? (group.link ? `\nSee the bill in the group: ${esc(group.link)}` : "\nOpen that group in Telegram to see the bill there.") : ""}\nTap their name to check it's really them.\nPay with any Solana token, in one tap:`, {
          parse_mode: "HTML", link_preview_options: { is_disabled: true },
          // The DM is a private chat, so Pay can open the app straight away instead of sending them through /start.
          reply_markup: { inline_keyboard: [[cfg.webappUrl ? { text: "Pay", web_app: { url: `${cfg.webappUrl}/?bill=${bill.ref}` } } : { text: "Pay", url: link(ctx, bill.ref) }]] },
        });
        done.push(r.label);
      } catch { manual.push(r.label); } // they blocked the bot, or the chat is gone
    }
    // In a group nobody needs a note back: the card is right there and the tagged people tap Pay on it.
    if (group || (!done.length && !manual.length)) return;
    await ctx.reply([
      done.length ? `Messaged ${done.join(", ")} with their pay link.` : "",
      manual.length ? `I can't message ${manual.join(", ")}: they haven't started me yet. Send them this link instead:\n${link(ctx, bill.ref)}` : "",
    ].filter(Boolean).join("\n"));
  }

  /** The people @-tagged in a message. Only they get a share, so a group bill never charges everyone by accident. */
  function tagged(ctx: Context) {
    const msg = ctx.msg;
    const targets: Target[] = [];
    let selfTagged = false;
    const seen = new Set<string>();
    for (const e of msg?.entities ?? []) {
      if (e.type === "mention") {
        const username = msg!.text!.slice(e.offset + 1, e.offset + e.length);
        const key = username.toLowerCase();
        if (key === ctx.me.username?.toLowerCase() || seen.has(key)) continue;
        seen.add(key);
        if (key === ctx.from?.username?.toLowerCase()) selfTagged = true;
        else targets.push({ username, name: `@${username}` });
      } else if (e.type === "text_mention" && e.user && !e.user.is_bot) {
        if (e.user.id === ctx.from?.id) selfTagged = true;
        else if (!seen.has(`id${e.user.id}`)) { seen.add(`id${e.user.id}`); targets.push({ userId: e.user.id, name: e.user.first_name, username: e.user.username }); }
      }
    }
    return { targets, selfTagged: selfTagged && targets.length > 0 };
  }

  /** The analyst: reads CoinGecko's data through its tools, answers, and offers buttons. It can't act by itself. */
  async function ask(ctx: Context, question: string, history: Turn[] = [], remember?: (reply: string) => void) {
    await ctx.replyWithChatAction("typing");
    let res;
    try { res = await analyst(question, ctx.from!.id, history); }
    catch (e) { console.error("analyst failed:", e instanceof Error ? e.message : e); return ctx.reply("I couldn't look that up just now. Try again in a moment."); }
    const kb = new InlineKeyboard();
    for (const p of res.proposals.slice(0, 3)) {
      if (p.kind === "watch") kb.text(`Watch ${p.symbol.toUpperCase()}`, `aw:${p.symbol}`).row();
      else if (p.kind === "unwatch") kb.text(`Stop watching ${p.symbol.toUpperCase()}`, `au:${p.symbol}`).row();
      else if (p.kind === "setting") kb.text(`Turn ${p.setting === "alerts" ? "alerts" : "the weekly recap"} ${p.value}`, `as:${p.setting}:${p.value}`).row();
      else if (cfg.webappUrl && ctx.chat?.type === "private") kb.webApp(`Look at buying ${p.symbol.toUpperCase()}`, `${cfg.webappUrl}/?buy=${p.symbol}`).row();
    }
    // What the person will remember seeing, so "yes" or "do that" next turn makes sense to the agent.
    const offered = res.proposals.map((p) => (p.kind === "setting" ? `turn ${p.setting} ${p.value}` : `${p.kind} ${p.symbol.toUpperCase()}`));
    remember?.(offered.length ? `${res.text}\n[Buttons offered: ${offered.join(", ")}]` : res.text);
    const confirm = kb.inline_keyboard.some((row) => row.length) ? "\n\n<i>Tap the button to confirm.</i>" : "";
    const foot = res.looked.length ? "\n\n<i>Data provided by CoinGecko. Not financial advice.</i>" : "";
    const symbols = await listStocks().then((all) => all.map((s) => s.symbol.toUpperCase())).catch(() => [] as string[]);
    const body = richText(res.text, symbols) + confirm + foot;
    const reply_markup = kb.inline_keyboard.some((row) => row.length) ? kb : undefined;
    // For "what's moving", send the picture with the answer. A caption holds about 1,000 characters; a longer answer follows as its own message.
    if (res.looked.includes("market_overview")) {
      const card = await movingCard().catch((e) => { console.error("moving card failed:", e instanceof Error ? e.message : e); return undefined; });
      if (card) {
        if (body.length <= 1000) return ctx.replyWithPhoto(new InputFile(card, "moving.png"), { caption: body, parse_mode: "HTML", reply_markup });
        await ctx.replyWithPhoto(new InputFile(card, "moving.png"));
      }
    }
    return ctx.reply(body, { parse_mode: "HTML", reply_markup });
  }

  /** The "what's moving today" picture, from the same signals the analyst reads. Nothing when nothing is moving. */
  async function movingCard(): Promise<Uint8Array | undefined> {
    const rows = whatsMoving(await listStocks(), 5);
    if (!rows.length) return undefined;
    const series = Object.fromEntries(await Promise.all(rows.map(async (r) => [r.stock.address, await priceSeries(r.stock.address, "7d", r.stock.id).catch(() => [])])));
    return toPng(movingCardSvg(rows, series));
  }

  bot.callbackQuery(/^aw:([a-z0-9]{1,20})$/, async (ctx) => {
    const s = await findStock(ctx.match[1]!);
    if (!s) return ctx.answerCallbackQuery({ text: "I can't find that stock any more." });
    await db().query("insert into watchlist (user_id, symbol) values ($1, $2) on conflict do nothing", [ctx.from.id, s.symbol.toLowerCase()]);
    return ctx.answerCallbackQuery({ text: `Watching ${s.symbol.toUpperCase()}. You'll get alerts when it moves.` });
  });

  bot.callbackQuery(/^au:([a-z0-9]{1,20})$/, async (ctx) => {
    await db().query("delete from watchlist where user_id = $1 and symbol = $2", [ctx.from.id, ctx.match[1]]);
    return ctx.answerCallbackQuery({ text: `Stopped watching ${ctx.match[1]!.toUpperCase()}.` });
  });

  bot.callbackQuery(/^as:(alerts|recap):(on|off)$/, async (ctx) => {
    const [, setting, value] = ctx.match;
    await db().query(`update users set ${setting === "alerts" ? "alerts_off" : "recap_off"} = $2 where telegram_id = $1`, [ctx.from.id, value === "off"]);
    return ctx.answerCallbackQuery({ text: `${setting === "alerts" ? "Alerts" : "The weekly recap"} ${value === "off" ? "off" : "on"}.` });
  });

  // A QR code for a bill's pay link, to show someone in person. Anyone who can see the card may ask for it: the link is the same one on the card.
  bot.callbackQuery(/^qr:([\w-]{3,40})$/, async (ctx) => {
    const bill = await getBill(ctx.match[1]!);
    if (!bill || bill.status !== "open") return ctx.answerCallbackQuery({ text: "This bill isn't open for payment." });
    await ctx.answerCallbackQuery();
    const url = link(ctx, bill.ref);
    return ctx.replyWithPhoto(new InputFile(await qrPng(url), "pay.png"), {
      caption: `Scan to pay ${bill.amount.toLocaleString()} ${bill.currency}${bill.note ? ` for ${bill.note}` : ""}\n${url}`,
    });
  });

  // Your pay-me code: anyone who scans it says how much and pays you with any Solana token. Good for a freelancer or a shop counter.
  bot.command("qr", async (ctx) => {
    if (inGroup(ctx)) return ctx.reply("Send /qr to me in a private chat.");
    const me = ctx.from!.id;
    if (!(await hasPayoutWallet(me))) return ctx.reply("Set where you get paid first: /wallet <address>. Then /qr gives you a code anyone can pay.");
    const url = `https://t.me/${ctx.me.username}?start=to_${me}`;
    return ctx.replyWithPhoto(new InputFile(await qrPng(url), "pay-me.png"), {
      caption: `Your pay-me code. Anyone who scans it says how much and pays you with any Solana token. You get USDC in your wallet.\n${url}`,
    });
  });

  bot.command("ask", async (ctx) => {
    if (!ctx.match.trim()) return ctx.reply("Ask me about tokenized stocks, e.g. /ask what's moving today? or /ask compare NVDAX and SPYX");
    const me = ctx.from!.id, q = ctx.match.trim();
    const history = ctx.chat?.type === "private" ? await loadSession(me) : [];
    return ask(ctx, q, history, (reply) => { if (ctx.chat?.type === "private") void saveExchange(me, history, q, reply); });
  });

  /** People who scanned a pay-me code and are about to say how much, and how many requests each has made lately. */
  const pending = new Map<number, Pending>();
  const madeAt = new Map<number, number[]>();

  /** The step after scanning a pay-me code: read the amount and make a bill for the person who is owed. Returns undefined to let the message be handled normally. */
  async function payMeStep(ctx: Context, text: string) {
    const me = ctx.from!.id, p = pending.get(me);
    if (!p) return undefined;
    if (Date.now() > p.until) { pending.delete(me); return undefined; }
    if (/^\s*(cancel|stop|never ?mind|no)\s*$/i.test(text)) { pending.delete(me); return ctx.reply("Okay, cancelled."); }
    const req = parsePayRequest(text);
    if (!req) {
      p.tries += 1;
      if (p.tries >= MAX_TRIES) { pending.delete(me); return ctx.reply("I couldn't read an amount, so I've cancelled this. Scan the code again when you're ready."); }
      return ctx.reply(`I couldn't read that. Write the amount and currency, like 15000 NGN lunch. Currencies: ${CURRENCIES.join(", ")}. Or say cancel.`);
    }
    const gate = allowed(madeAt.get(me) ?? [], Date.now());
    if (!gate.ok) return ctx.reply("That's a lot of requests in the last hour. Try again a little later.");
    try {
      // The bill belongs to the person being paid, so the money goes to their wallet and they are told when it arrives.
      const bill = await createBill({ creatorId: p.payeeId, currency: req.currency, amount: req.amount, note: req.note || `Payment to ${p.name}`, creatorIn: false });
      pending.delete(me);
      madeAt.set(me, [...gate.kept, Date.now()]);
      const [slots, members] = await Promise.all([getSlots(bill.ref), getMembers(bill.ref)]);
      return ctx.reply(`Paying ${p.name}\n\n${billCard(bill, slots, members)}`, {
        reply_markup: cfg.webappUrl ? new InlineKeyboard().webApp("Pay", `${cfg.webappUrl}/?bill=${bill.ref}`) : undefined,
      });
    } catch (e) { return ctx.reply(`I couldn't make that request: ${(e as Error).message}`); }
  }

  async function createFromText(ctx: Context, text: string) {
    if (ctx.chat?.type === "private") { const handled = await payMeStep(ctx, text); if (handled) return handled; }
    await ctx.replyWithChatAction("typing");
    const people = tagged(ctx);
    // The tags are handled separately, so the model sees the bill without them.
    const clean = people.targets.length || people.selfTagged ? text.replace(/@\w+/g, " ").replace(/\s+/g, " ").trim() : text;
    // A private chat is a conversation: the agent sees the last few exchanges. In a group it sees only this message, so nothing leaks between chats.
    const me = ctx.from!.id;
    const history = ctx.chat?.type === "private" ? await loadSession(me) : [];
    const keep = (reply: string) => { if (ctx.chat?.type === "private") void saveExchange(me, history, clean, reply); };
    const result = await agent(me, clean, ctx.chat!.id, people, history);
    // Not a bill: it may be a question about stocks, which the analyst answers from CoinGecko's data.
    if (!result.bill && result.noCall && !people.targets.length && !looksLikeBill(clean)) return ask(ctx, clean, history, keep);
    if (!result.bill) { keep(result.text); return ctx.reply(result.text); }
    keep(`Created a bill for ${result.bill.amount.toLocaleString()} ${result.bill.currency}${result.bill.note ? ` (${result.bill.note})` : ""}.`);
    return postBill(ctx, result.bill);
  }

  /** Bills waiting for this person, as one message with a Pay button each. They were tagged in a group before the bot knew who they are. */
  async function showWaiting(ctx: Context, waiting: { ref: string; amount: number; currency: string; note: string; creatorId: number }[]) {
    if (!waiting.length || !cfg.webappUrl) return;
    const kb = new InlineKeyboard();
    const lines: string[] = [];
    for (const w of waiting.slice(0, 5)) {
      const from = await nameOf(w.creatorId);
      lines.push(`${from}: ${w.amount.toLocaleString()} ${w.currency}${w.note ? ` for ${w.note}` : ""}`);
      kb.webApp(`Pay ${from} ${w.amount.toLocaleString()} ${w.currency}`, `${cfg.webappUrl}/?bill=${w.ref}`).row();
    }
    await ctx.reply(`${waiting.length === 1 ? "You have a bill waiting" : `You have ${waiting.length} bills waiting`}, from when you were tagged in a group:\n${lines.join("\n")}`, { reply_markup: kb });
  }

  bot.command("start", async (ctx) => {
    const ref = ctx.match;
    // Learn who this tagged @username really is, and tie any bills reserved for it to their account.
    const waiting = await claimWaiting(ctx.from!.id, ctx.from!.username).catch(() => []);
    if (ref === "wallet") return ctx.reply("Send /wallet followed by the Solana address where you want to receive USDC.\nThen type @" + ctx.me.username + " 15000 NGN lunch in any chat to send a bill.");
    if (!ref) {
      if (waiting.length) await showWaiting(ctx, waiting);
      return ctx.reply("Hi, I'm Ebun. I turn a bill into a link anyone can pay with any Solana token.\n\nSet where you get paid: /wallet <address>\nThen say what you're owed: “bill 15000 NGN for lunch”.\nSplit it: “60k NGN dinner split 4 ways”, “dinner 60k: Ada 25k, Tunde 35k”, “60k dinner, whoever's in”, or tag people: “/bill 60k NGN dinner @ada @tunde”.\nIn any chat, type @" + ctx.me.username + " 15000 NGN lunch to send a bill, no need to add me.");
    }
    // A pay-me code: "to_<their id>". The person scanning says how much; the money goes to the code's owner.
    const payee = /^to_(\d{1,15})$/.exec(ref);
    if (payee) {
      const payeeId = Number(payee[1]);
      if (payeeId === ctx.from!.id) return ctx.reply("That's your own pay-me code. Show it to the person paying you, or send /qr to see it again.");
      const who = (await db().query<{ first_name: string | null; username: string | null }>("select first_name, username from users where telegram_id = $1", [payeeId])).rows[0];
      if (!who || !(await hasPayoutWallet(payeeId))) return ctx.reply("I can't find where to send that payment. Ask them for a new code.");
      const name = who.first_name || (who.username ? `@${who.username}` : "them");
      pending.set(ctx.from!.id, { payeeId, name, until: Date.now() + PENDING_MINUTES * 60_000, tries: 0 });
      return ctx.reply(`Paying ${name}. How much?\nWrite the amount and currency, like 15000 NGN lunch.\nYou can pay with any Solana token. Currencies: ${CURRENCIES.join(", ")}.`);
    }
    const bill = await getBill(ref);
    if (!bill) return ctx.reply("I couldn't find that bill. Check the link or ask for a new one.");

    const me = ctx.from!.id;
    const [slots, members] = await Promise.all([getSlots(bill.ref), getMembers(bill.ref)]);
    const card = billCard(bill, slots, members);
    if (bill.status === "collecting") return ctx.reply(`${card}\n\nOnce the host locks the split, tap the link again to pay your share.`);
    if (bill.status !== "open" || !cfg.webappUrl) return ctx.reply(card);
    if (slots.some((s) => s.payerId === me)) return ctx.reply(`${card}\n\nYou've already paid your share.`);
    const options = slots.filter((s) => claimable(s, me, ctx.from!.username));
    if (!options.length) return ctx.reply(`${card}\n\n${bill.mode === "join" ? "You didn't join this split, so there's no share for you to pay." : slots.some((s) => s.userId !== null || s.username !== null) ? "This bill is for specific people, and you're not one of them." : "Every share has been taken."}`);
    // Say who it is from, since this message arrives in a private chat with no sign of where the link came from.
    // For a bill made in a group, name the group too. Telegram only tells us the title while the bot is still in it.
    const chat = bill.chatId !== null && bill.chatId < 0 ? await ctx.api.getChat(bill.chatId).catch(() => undefined) : undefined;
    const group = chat && "title" in chat ? chat.title : undefined;
    const where = bill.chatId !== null && chat ? groupMessageLink(bill.chatId, bill.messageId, "username" in chat ? chat.username : undefined) : undefined;
    const creator = (await db().query<{ first_name: string | null; username: string | null }>("select first_name, username from users where telegram_id = $1", [bill.creatorId])).rows[0];
    const who = senderHtml({ id: bill.creatorId, name: creator?.first_name || (creator?.username ? `@${creator.username}` : "Someone"), username: creator?.username });
    const from = `From ${who}${group ? ` in the group “${esc(group)}”` : ""}\n${where ? `See the bill in the group: ${esc(where)}\n` : group ? "Open that group in Telegram to see the bill there.\n" : ""}`;
    const mine = bill.mode === "custom" ? "" : `Your share: ${options[0]!.amount.toLocaleString()} ${bill.currency}\n`;
    return ctx.reply(`${from}${esc(mine)}\n${esc(card)}`, {
      parse_mode: "HTML", link_preview_options: { is_disabled: true },
      reply_markup: new InlineKeyboard().webApp(slots.length > 1 ? "Pay my share" : "Pay", `${cfg.webappUrl}/?bill=${bill.ref}`),
    });
  });

  // The Pay button on a bill reserved for specific people: only they are sent on to pay.
  bot.callbackQuery(/^pay:(.+)$/, async (ctx) => {
    const ref = ctx.match[1]!;
    const bill = await getBill(ref);
    if (!bill || bill.status !== "open") return ctx.answerCallbackQuery({ text: "This bill is no longer open.", show_alert: true });
    const slots = await getSlots(ref);
    if (slots.some((s) => s.payerId === ctx.from.id)) return ctx.answerCallbackQuery({ text: "You've already paid your share.", show_alert: true });
    if (!slots.some((s) => claimable(s, ctx.from.id, ctx.from.username))) {
      const names = slots.filter((s) => s.status === "open" && s.label).map((s) => s.label).join(", ");
      return ctx.answerCallbackQuery({ text: `This bill is for ${names || "specific people"}. You're not one of them.`.slice(0, 200), show_alert: true });
    }
    return ctx.answerCallbackQuery({ url: `https://t.me/${ctx.me.username}?start=${ref}` });
  });

  bot.callbackQuery(/^join:(.+)$/, async (ctx) => {
    const ref = ctx.match[1]!;
    if (!(await joinBill(ref, ctx.from.id))) return ctx.answerCallbackQuery({ text: "This split is already locked.", show_alert: true });
    await ctx.answerCallbackQuery({ text: "You're in." });
    await refreshCard(ref);
  });

  bot.callbackQuery(/^lock:(.+)$/, async (ctx) => {
    const ref = ctx.match[1]!;
    try {
      await lockBill(ref, ctx.from.id);
    } catch (e) {
      return ctx.answerCallbackQuery({ text: (e as Error).message, show_alert: true });
    }
    await ctx.answerCallbackQuery({ text: "Locked. Everyone can pay their share now." });
    await refreshCard(ref);
  });

  // Inline mode: type @bot 15000 NGN lunch in any chat, pick the result, and the bill is sent there.
  // Inline queries fire on every keystroke, so nothing is created until the person actually picks the result.
  const n = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const hint = (title: string, text: string) => ({ type: "article" as const, id: "hint", title, description: text, input_message_content: { message_text: `${title}\n${text}` } });

  bot.on("inline_query", async (ctx) => {
    const opts = { cache_time: 0, is_personal: true };
    // Anything that isn't an amount is a stock search, and sharing a stock needs no payout wallet.
    try {
      const stocks = await inlineStocks(ctx.inlineQuery.query, ctx.from.id, cfg.stocksUrl);
      if (stocks) return ctx.answerInlineQuery(stocks, { cache_time: 30, is_personal: true });
    } catch (e) { console.error("inline stocks failed:", e instanceof Error ? e.message : e); }
    if (!(await hasPayoutWallet(ctx.from.id))) {
      return ctx.answerInlineQuery([], { ...opts, button: { text: "Set where you get paid first", start_parameter: "wallet" } });
    }
    const o = opts;
    const q = ctx.inlineQuery.query.trim();

    const parsed = parseInlineBill(q);
    if (!parsed) return ctx.answerInlineQuery([hint("Type an amount and currency", "e.g. 15000 NGN lunch, or 60k NGN dinner split 4.")], o);
    if ("error" in parsed) return ctx.answerInlineQuery([hint("Keep typing…", parsed.error)], o);

    const how = parsed.collect ? "split between whoever joins" : parsed.shares ? `split ${parsed.shares} ways` : "one payer";
    return ctx.answerInlineQuery([{
      type: "article", id: "bill",
      title: `Bill ${n(parsed.amount)} ${parsed.currency}${parsed.note ? ` · ${parsed.note}` : ""}`,
      description: `${how}. Tap to send.`,
      // Telegram only lets us edit this message later if it was sent with a button, so it carries a placeholder one.
      input_message_content: { message_text: `${parsed.note || "Payment request"}\n${n(parsed.amount)} ${parsed.currency}\nCreating the payment link…` },
      reply_markup: { inline_keyboard: [[{ text: "Creating link…", callback_data: "noop" }]] },
    }], o);
  });

  bot.on("chosen_inline_result", async (ctx) => {
    const messageId = ctx.chosenInlineResult.inline_message_id;
    const parsed = parseInlineBill(ctx.chosenInlineResult.query);
    if (ctx.chosenInlineResult.result_id !== "bill" || !messageId || !parsed || "error" in parsed) return;
    try {
      const { targets, ...rest } = parsed; // rest includes payTo
      const bill = await createBill({ creatorId: ctx.from.id, ...rest, targets: targets?.map((u) => ({ username: u, name: `@${u}` })), creatorIn: false, inlineMessageId: messageId });
      const slots = await getSlots(bill.ref);
      const card = billCard(bill, slots, await getMembers(bill.ref));
      await ctx.api.editMessageTextInline(messageId, card, { reply_markup: { inline_keyboard: cardKeyboard(bill, ctx.me.username!, slots) } });
    } catch (e) {
      await ctx.api.editMessageTextInline(messageId, `I couldn't create that bill: ${(e as Error).message}`).catch(() => undefined);
    }
  });

  bot.callbackQuery("noop", (ctx) => ctx.answerCallbackQuery({ text: "One moment, making the payment link." }));

  registerStocks(bot, cfg.stocksUrl, cfg.webappUrl);

  bot.command("bill", async (ctx) => {
    if (!ctx.match.trim()) return ctx.reply("Tell me the bill, e.g. /bill 60000 NGN dinner split 4");
    return createFromText(ctx, ctx.match);
  });

  bot.command("wallet", async (ctx) => {
    if (inGroup(ctx)) return ctx.reply("Send /wallet to me in a private chat, not here.");
    const address = ctx.match.trim();
    if (!address) return ctx.reply("Send /wallet followed by the Solana address where you want to receive USDC.\nExample: /wallet 9WzD…AWWM");
    try {
      await setPayoutWallet(ctx.from!.id, address);
    } catch (e) {
      return ctx.reply((e as Error).message);
    }
    return ctx.reply(`Done. Bills you create from now on pay out USDC to ${address.slice(0, 4)}…${address.slice(-4)}.\nPayments go straight to that wallet and can't be reversed, so check it's one you control. Bills you already made keep their old wallet.`);
  });

  bot.command("help", (ctx) => ctx.reply("Just talk to me, no commands needed: “what's moving today?”, “watch NVDAX”, “stop my alerts”, “bill 15k NGN for lunch”.\nSet where you get paid with /wallet <address> (in a private chat). Then talk to me: “bill 15k NGN for lunch”.\nSplit it: “60k NGN dinner split 4 ways”, “dinner 60k: Ada 25k, Tunde 35k”, “60k dinner, whoever's in”, or tag people: “/bill 60k NGN dinner @ada @tunde” (people tap Join, then you lock it). Add “I'm in too” to cover your own share. Tag people to charge only them: “/bill 60k NGN dinner @ada @tunde”. Nobody else can pay it, and nobody is charged until they approve in their own wallet.\nOrganising for someone else? Add “to <wallet address>” and the money goes straight there instead of to you.\n\nTokenized stocks: /stocks for the most traded, /stock nvda for one, /buy nvda to buy it with any token in your wallet, /watch nvda to track it (you'll get a message when it makes a big move; /alerts off to stop), /watchlist, /share to send a card to anyone (or type @with_ebun_bot tsla in any chat), and /recap for the week (it also arrives every Monday on its own; /recap off to stop)."));

  bot.on("message:text", async (ctx) => {
    // In a group only react when someone mentions the bot; in private, every message is a request.
    if (inGroup(ctx)) {
      const mention = `@${ctx.me.username}`;
      if (!ctx.message.text.includes(mention)) return;
      return createFromText(ctx, ctx.message.text.replaceAll(mention, "").trim());
    }
    return createFromText(ctx, ctx.message.text);
  });

  bot.catch((err) => console.error(`Update ${err.ctx.update.update_id} failed:`, err.error));
  return bot;
}
