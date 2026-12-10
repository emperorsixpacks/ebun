import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createApp } from "./app.js";
import { signSession } from "./auth/session.js";

const BOT = "123456:test-token", JWT = "j".repeat(40);
const seen: number[] = [];
const app = createApp({ botToken: BOT, jwtSecret: JWT, ensureUser: async (u) => { seen.push(u.id); } });

function initData(fields: Record<string, string>, token = BOT) {
  const check = Object.entries(fields).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  return new URLSearchParams({ ...fields, hash: createHmac("sha256", secret).update(check).digest("hex") }).toString();
}
const user = JSON.stringify({ id: 7, first_name: "Ada" });
const now = () => String(Math.floor(Date.now() / 1000));
const me = (auth?: string) => app.request("/me", { headers: auth ? { authorization: auth } : {} });

test("every call is verified: valid initData passes and records the user", async () => {
  const res = await me(`tma ${initData({ auth_date: now(), user })}`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { id: 7 });
  assert.deepEqual(seen, [7]);
});

test("no header, tampered, wrong-bot and stale initData are all rejected", async () => {
  assert.equal((await me()).status, 401);
  const good = initData({ auth_date: now(), user });
  assert.equal((await me(`tma ${good.replace(encodeURIComponent('"id":7'), encodeURIComponent('"id":1'))}`)).status, 401);
  assert.equal((await me(`tma ${initData({ auth_date: now(), user }, "999:other")}`)).status, 401);
  assert.equal((await me(`tma ${initData({ auth_date: String(Math.floor(Date.now() / 1000) - 3 * 86400), user })}`)).status, 401);
});

test("browser-fallback bearer sessions work, forged ones don't", async () => {
  assert.equal((await me(`Bearer ${await signSession(JWT, 42)}`)).status, 200);
  assert.equal((await me(`Bearer ${await signSession("x".repeat(40), 42)}`)).status, 401);
  assert.equal((await me("Bearer nonsense")).status, 401);
});

test("protected routes refuse unauthenticated calls", async () => {
  for (const [method, path] of [["GET", "/bills/abc"], ["POST", "/bills/abc/quote"], ["POST", "/quotes/x/submit"], ["POST", "/quotes/x/confirm"]] as const) {
    assert.equal((await app.request(path, { method })).status, 401, `${method} ${path}`);
  }
});
