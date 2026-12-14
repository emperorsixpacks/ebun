import { test } from "node:test";
import assert from "node:assert/strict";
import { planNotifications } from "./notify.js";

const slot = (o: Record<string, unknown>) => ({ label: "x", amount: 5000, userId: null, username: null, status: "open" as const, ...o }) as never;

test("people the bot knows are messaged; people it hasn't met are listed for the creator", () => {
  const known = [{ telegramId: 11, username: "Tunde" }, { telegramId: 12, username: null }];
  const p = planNotifications([slot({ username: "tunde" }), slot({ username: "ada" }), slot({ userId: 12 }), slot({ userId: 1 })], known, 1);
  assert.deepEqual(p.reach.map((r) => r.telegramId), [11, 12], "a username matches regardless of case, an id matches directly");
  assert.deepEqual(p.manual, ["@ada"]);
});

test("paid slots, open-to-anyone slots and the creator are skipped, and nobody is messaged twice", () => {
  const known = [{ telegramId: 11, username: "tunde" }];
  const p = planNotifications([slot({ username: "tunde", status: "paid" }), slot({}), slot({ username: "tunde" }), slot({ username: "tunde" })], known, 1);
  assert.equal(p.reach.length, 1);
  assert.deepEqual(p.manual, []);
});
