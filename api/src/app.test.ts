import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createApp } from "./app.js";

const BOT = "123456:test-token";
const seen: number[] = [];
const app = createApp({ botToken: BOT, ensureUser: async (u) => { seen.push(u.id); } });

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

test("only Telegram's signed data is accepted: bearer tokens and other schemes are refused", async () => {
  assert.equal((await me("Bearer anything")).status, 401);
  assert.equal((await me("Basic abc")).status, 401);
  assert.equal((await me("tma ")).status, 401);
});

test("protected routes refuse unauthenticated calls", async () => {
  for (const [method, path] of [["GET", "/bills/abc"], ["POST", "/bills/abc/quote"], ["POST", "/quotes/x/submit"], ["POST", "/quotes/x/confirm"]] as const) {
    assert.equal((await app.request(path, { method })).status, 401, `${method} ${path}`);
  }
});

test("creating a bill needs a verified user and a valid body", async () => {
  const post = (body: unknown, auth?: string) => app.request("/bills", { method: "POST", headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}) }, body: JSON.stringify(body) });
  assert.equal((await post({ currency: "NGN", mode: "equal", amount: 5 })).status, 401);
  const auth = `tma ${initData({ auth_date: now(), user })}`;
  assert.equal((await post({ currency: "XYZ", mode: "equal", amount: 5 }, auth)).status, 400);
  assert.equal((await post({ currency: "NGN", mode: "wild", amount: 5 }, auth)).status, 400);
  assert.equal((await post({ currency: "NGN", mode: "equal", amount: -5 }, auth)).status, 400);
  assert.equal((await post({ currency: "NGN", mode: "custom", allocations: [{ name: "A", amount: 0 }] }, auth)).status, 400);
});
