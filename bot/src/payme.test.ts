import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_PER_HOUR, allowed, parsePayRequest } from "./payme.js";

test("amounts are read in the ways people write them", () => {
  assert.deepEqual(parsePayRequest("15000 NGN lunch"), { amount: 15000, currency: "NGN", note: "lunch" });
  assert.deepEqual(parsePayRequest("5k naira for design work"), { amount: 5000, currency: "NGN", note: "design work" });
  assert.deepEqual(parsePayRequest("NGN 20,000"), { amount: 20000, currency: "NGN", note: "" });
  assert.deepEqual(parsePayRequest("12.5 eur - logo"), { amount: 12.5, currency: "EUR", note: "logo" });
  assert.deepEqual(parsePayRequest("2m ngn"), { amount: 2_000_000, currency: "NGN", note: "" });
});

test("anything it can't read, or a currency we don't support, is not guessed", () => {
  for (const t of ["lunch", "15000", "15000 xyz", "0 NGN", "hello there", "", "JPY 50"]) assert.equal(parsePayRequest(t), null, t);
});

test("one person can't make more than a few requests an hour", () => {
  const now = 10_000_000;
  const full = Array.from({ length: MAX_PER_HOUR }, (_, i) => now - i * 1000);
  assert.equal(allowed(full, now).ok, false);
  assert.equal(allowed(full, now + 3_600_001).ok, true, "an hour later they can again");
  assert.equal(allowed([], now).ok, true);
});

test("dollars: a $ sign, the word, or the code", () => {
  assert.deepEqual(parsePayRequest("$50 logo design"), { amount: 50, currency: "USD", note: "logo design" });
  assert.deepEqual(parsePayRequest("$ 1,200"), { amount: 1200, currency: "USD", note: "" });
  assert.deepEqual(parsePayRequest("100 dollars for the site"), { amount: 100, currency: "USD", note: "the site" });
  assert.deepEqual(parsePayRequest("USD 25"), { amount: 25, currency: "USD", note: "" });
});
