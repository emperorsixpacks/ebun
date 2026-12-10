import { Bot, InlineKeyboard } from "grammy";
import { createLoginLink, getBill, setPayoutWallet, upsertUser } from "@ebun/api";
import { createAgent } from "./agent.js";

export interface BotConfig { token: string; groqKey: string; groqModel: string; webappUrl?: string }

export function createBot(cfg: BotConfig) {
  const bot = new Bot(cfg.token);
  const agent = createAgent(cfg.groqKey, cfg.groqModel);

  bot.use(async (ctx, next) => {
    if (ctx.from) await upsertUser({ id: ctx.from.id, username: ctx.from.username, firstName: ctx.from.first_name });
    await next();
  });

  bot.command("start", async (ctx) => {
    const ref = ctx.match;
    if (!ref) return ctx.reply("Hi, I'm Ebun. Tell me what you're owed, e.g. “bill 15000 NGN for lunch”.");
    const bill = await getBill(ref);
    if (!bill) return ctx.reply("I couldn't find that bill. Check the link or ask for a new one.");

    const text = `${bill.amount.toLocaleString()} ${bill.currency}${bill.note ? ` — ${bill.note}` : ""}\nStatus: ${bill.status}`;
    if (bill.status !== "open" || !cfg.webappUrl) return ctx.reply(text);
    return ctx.reply(text, {
      reply_markup: new InlineKeyboard()
        .webApp("Pay", `${cfg.webappUrl}/?bill=${bill.ref}`).row()
        .text("Open in browser instead", `web:${bill.ref}`),
    });
  });

  // Browser fallback: mint a one-time login link only when asked.
  bot.callbackQuery(/^web:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    if (!cfg.webappUrl) return;
    const token = await createLoginLink(ctx.from.id);
    return ctx.reply("This link works once and expires in 10 minutes.", {
      reply_markup: new InlineKeyboard().url("Open to pay", `${cfg.webappUrl}/?bill=${ctx.match[1]}#login=${token}`),
    });
  });

  bot.command("wallet", async (ctx) => {
    const address = ctx.match.trim();
    if (!address) return ctx.reply("Send /wallet followed by the Solana address where you want to receive USDC.\nExample: /wallet 9WzD…AWWM");
    try {
      await setPayoutWallet(ctx.from!.id, address);
    } catch (e) {
      return ctx.reply((e as Error).message);
    }
    return ctx.reply(`Done. Bills you create from now on pay out USDC to ${address.slice(0, 4)}…${address.slice(-4)}.\nPayments go straight to that wallet and can't be reversed, so check it's one you control. Bills you already made keep their old wallet.`);
  });

  bot.command("help", (ctx) => ctx.reply("Set where you get paid with /wallet <address>. Then just talk to me: “bill 15k NGN for lunch”, and I'll create a payment link."));

  bot.on("message:text", async (ctx) => {
    await ctx.replyWithChatAction("typing");
    const result = await agent(ctx.from.id, ctx.message.text);
    if (!result.billRef) return ctx.reply(result.text);
    return ctx.reply(`${result.text}\nhttps://t.me/${ctx.me.username}?start=${result.billRef}`);
  });

  bot.catch((err) => console.error(`Update ${err.ctx.update.update_id} failed:`, err.error));
  return bot;
}
