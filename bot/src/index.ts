import { createBot } from "./bot.js";
import { startAlerts, startBillExpiry, startRecapScheduler } from "./stocks.js";

const { BOT_TOKEN, GROQ_API_KEY, GROQ_MODEL = "openai/gpt-oss-120b", WEBAPP_URL } = process.env;
if (!BOT_TOKEN || !GROQ_API_KEY || !process.env.DATABASE_URL) {
  console.error("BOT_TOKEN, GROQ_API_KEY and DATABASE_URL must be set. Copy .env.example to .env.");
  process.exit(1);
}

const bot = createBot({ token: BOT_TOKEN, groqKey: GROQ_API_KEY, groqModel: GROQ_MODEL, webappUrl: WEBAPP_URL, stocksUrl: process.env.STOCKS_URL?.replace(/\/$/, "") });
startRecapScheduler(bot, process.env.STOCKS_URL?.replace(/\/$/, ""));
startAlerts(bot, process.env.STOCKS_URL?.replace(/\/$/, ""), WEBAPP_URL);
startBillExpiry();
// The menu people see when they type "/". Registered here so it is always in step with what the bot can do.
await bot.api.setMyCommands([
  { command: "bill", description: "Create a payment bill, e.g. /bill 15000 NGN lunch" },
  { command: "qr", description: "Your pay-me QR code: anyone can pay you with any token" },
  { command: "wallet", description: "Set the wallet where you get paid in USDC" },
  { command: "ask", description: "Ask about tokenized stocks" },
  { command: "stocks", description: "The biggest moves among tokenized stocks" },
  { command: "stock", description: "Look up one stock, e.g. /stock nvda" },
  { command: "buy", description: "Buy a tokenized stock" },
  { command: "watch", description: "Follow a stock and get alerts" },
  { command: "unwatch", description: "Stop following a stock" },
  { command: "payments", description: "Payments you received: /payments bonk, /payments lunch" },
  { command: "sent", description: "Payments you made" },
  { command: "watchlist", description: "Your followed stocks" },
  { command: "share", description: "Share a card of your stocks" },
  { command: "alerts", description: "Turn stock alerts on or off" },
  { command: "recap", description: "Turn the weekly recap on or off" },
  { command: "help", description: "What I can do" },
]).catch((e) => console.error("could not set the command menu:", e instanceof Error ? e.message : e));
process.once("SIGINT", () => bot.stop());
process.once("SIGTERM", () => bot.stop());

await bot.start({ onStart: (me) => console.log(`Running as @${me.username}`) });
