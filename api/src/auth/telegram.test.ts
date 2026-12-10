import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyInitData, AuthError } from "./telegram.js";

const BOT = "123456:test-token";
function sign(fields: Record<string, string>, token = BOT) {
  const check = Object.entries(fields).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const hash = createHmac("sha256", secret).update(check).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}
const now = Math.floor(Date.now() / 1000);
const user = JSON.stringify({ id: 42, first_name: "Ada", username: "ada" });

test("accepts valid initData", () => {
  assert.equal(verifyInitData(sign({ auth_date: String(now), user, query_id: "q" }), BOT).id, 42);
});
test("rejects wrong bot token", () => {
  assert.throws(() => verifyInitData(sign({ auth_date: String(now), user }, "999:other"), BOT), AuthError);
});
test("rejects tampered user", () => {
  const good = sign({ auth_date: String(now), user });
  const evil = good.replace(encodeURIComponent('"id":42'), encodeURIComponent('"id":1'));
  assert.notEqual(good, evil);
  assert.throws(() => verifyInitData(evil, BOT), AuthError);
});
test("rejects stale auth_date", () => {
  assert.throws(() => verifyInitData(sign({ auth_date: String(now - 7200), user }), BOT), /expired/);
});
test("rejects missing hash", () => {
  assert.throws(() => verifyInitData(`auth_date=${now}&user=${encodeURIComponent(user)}`, BOT), AuthError);
});
