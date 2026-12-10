import { Bot, InlineKeyboard, type Context } from "grammy";
import { billCard, billPayers, getBill, setBillMessage, setPayoutWallet, upsertUser, type Bill } from "@ebun/api";
import { createAgent } from "./agent.js";

export interface BotConfig { token: string; groqKey: string; groqModel: string; webappUrl?: string }

export function createBot(cfg: BotConfig) {
  const bot = new Bot(cfg.token);
  const agent = createAgent(cfg.groqKey, cfg.groqModel);

  bot.use(async (ctx, next) => {
    if (ctx.from) await upsertUser({ id: ctx.from.id, username: ctx.from.username, firstName: ctx.from.first_name });
    await next();
  });

  const link = (ctx: Context, ref: string) => `https://t.me/${ctx.me.username}?start=${ref}`;
  const inGroup = (ctx: Context) => ctx.chat?.type === "group" || ctx.chat?.type === "supergroup";

  /** Post a bill. In a group the card carries a link button (Telegram only allows Mini App buttons in private chats), and we remember the message so it can be updated as people pay. */
  async function postBill(ctx: Context, bill: Bill) {
    const card = billCard(bill, []);
    if (inGroup(ctx)) {
      const sent = await ctx.reply(card, { reply_markup: new InlineKeyboard().url("Pay my share", link(ctx, bill.ref)) });
      await setBillMessage(bill.ref, sent.chat.id, sent.message_id);
      return;
    }
    await ctx.reply(`${card}\n\nShare this link, or forward this message:\n${link(ctx, bill.ref)}`);
  }

  async function createFromText(ctx: Context, text: string) {
    await ctx.replyWithChatAction("typing");
    const result = await agent(ctx.from!.id, text, ctx.chat!.id);
    if (!result.bill) return ctx.reply(result.text);
    return postBill(ctx, result.bill);
  }

  bot.command("start", async (ctx) => {
    const ref = ctx.match;
    if (!ref) {
      return ctx.reply("Hi, I'm Ebun. I turn a bill into a link anyone can pay with any Solana token.\n\nSet where you get paid: /wallet <address>\nThen say what you're owed: “bill 15000 NGN for lunch”, or “60k NGN dinner split 4 ways”.\nIn a group, add me and send /bill 60000 NGN dinner split 4.");
    }
    const bill = await getBill(ref);
    if (!bill) return ctx.reply("I couldn't find that bill. Check the link or ask for a new one.");

    const payers = await billPayers(bill.ref);
    const text = billCard(bill, payers);
    const youPaid = payers.some((p) => p.id === ctx.from!.id);
    if (bill.status !== "open" || !cfg.webappUrl) return ctx.reply(text);
    if (youPaid) return ctx.reply(`${text}\n\nYou've already paid your share.`);
    const owed = bill.shares > 1 ? `Your share: ${bill.shareAmount.toLocaleString()} ${bill.currency}\n\n` : "";
    return ctx.reply(`${owed}${text}`, {
      reply_markup: new InlineKeyboard().webApp(bill.shares > 1 ? "Pay my share" : "Pay", `${cfg.webappUrl}/?bill=${bill.ref}`),
    });
  });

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

  bot.command("help", (ctx) => ctx.reply("Set where you get paid with /wallet <address> (in a private chat). Then talk to me: “bill 15k NGN for lunch”.\nSplit it: “60k NGN dinner split 4 ways”. In a group, use /bill 60000 NGN dinner split 4 and everyone taps “Pay my share”."));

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
