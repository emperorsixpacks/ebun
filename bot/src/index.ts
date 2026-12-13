import { createBot } from "./bot.js";
import { startRecapScheduler } from "./stocks.js";

const { BOT_TOKEN, GROQ_API_KEY, GROQ_MODEL = "openai/gpt-oss-120b", WEBAPP_URL } = process.env;
if (!BOT_TOKEN || !GROQ_API_KEY || !process.env.DATABASE_URL) {
  console.error("BOT_TOKEN, GROQ_API_KEY and DATABASE_URL must be set. Copy .env.example to .env.");
  process.exit(1);
}

const bot = createBot({ token: BOT_TOKEN, groqKey: GROQ_API_KEY, groqModel: GROQ_MODEL, webappUrl: WEBAPP_URL, stocksUrl: process.env.STOCKS_URL?.replace(/\/$/, "") });
startRecapScheduler(bot, process.env.STOCKS_URL?.replace(/\/$/, ""));
process.once("SIGINT", () => bot.stop());
process.once("SIGTERM", () => bot.stop());

await bot.start({ onStart: (me) => console.log(`Running as @${me.username}`) });
