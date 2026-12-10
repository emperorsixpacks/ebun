import { env } from "./env.js";

/** Best-effort message to a Telegram user from the API process. Never throws. */
export async function notifyTelegram(chatId: number, text: string): Promise<void> {
  const token = env().BOT_TOKEN;
  if (!token) return;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) console.error("Telegram notify failed:", res.status);
  } catch (e) { console.error("Telegram notify failed:", e); }
}
