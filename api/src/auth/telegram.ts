import { createHmac, timingSafeEqual } from "node:crypto";

export class AuthError extends Error {}

export interface TgUser { id: number; first_name?: string; username?: string }

/**
 * Validates Telegram Mini App initData (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app).
 * secret = HMAC_SHA256(key "WebAppData", botToken); hash = HMAC_SHA256(secret, sorted "k=v" lines joined by \n).
 */
export function verifyInitData(initData: string, botToken: string, maxAgeSec = 3600, nowMs = Date.now()): TgUser {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) throw new AuthError("Missing or malformed hash");
  params.delete("hash");

  const check = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secret).update(check).digest();
  if (!timingSafeEqual(expected, Buffer.from(hash, "hex"))) throw new AuthError("Bad signature");

  const authDate = Number(params.get("auth_date"));
  if (!authDate || nowMs / 1000 - authDate > maxAgeSec) throw new AuthError("Login expired. Reopen the app from the bot.");

  try {
    const user = JSON.parse(params.get("user") ?? "") as TgUser;
    if (!Number.isSafeInteger(user.id)) throw new Error();
    return user;
  } catch {
    throw new AuthError("No user in initData");
  }
}
