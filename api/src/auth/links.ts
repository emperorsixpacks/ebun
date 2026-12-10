import { createHash, randomBytes } from "node:crypto";
import { db } from "../db.js";

const hash = (t: string) => createHash("sha256").update(t).digest("hex");

/** Mint a single-use login token (10 min). Only its hash is stored. */
export async function createLoginLink(telegramId: number): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  await db().query("insert into auth_links (token_hash, telegram_id, expires_at) values ($1, $2, now() + interval '10 minutes')", [hash(token), telegramId]);
  return token;
}

/** Atomically burns the token. Returns the Telegram id, or null if unknown, used or expired. */
export async function consumeLoginLink(token: string): Promise<number | null> {
  const { rows } = await db().query<{ telegram_id: string }>(
    "update auth_links set used_at = now() where token_hash = $1 and used_at is null and expires_at > now() returning telegram_id",
    [hash(token)],
  );
  return rows[0] ? Number(rows[0].telegram_id) : null;
}
