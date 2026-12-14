import test from "node:test";
import assert from "node:assert/strict";
import { parseInlineBill } from "./parse.js";

test("an empty query is not an error, just nothing yet", () => assert.equal(parseInlineBill("  "), null));

test("amount, currency and note", () => {
  assert.deepEqual(parseInlineBill("15000 NGN lunch"), { amount: 15000, currency: "NGN", note: "lunch" });
  assert.deepEqual(parseInlineBill("15k ngn jollof and drinks"), { amount: 15000, currency: "NGN", note: "jollof and drinks" });
  assert.deepEqual(parseInlineBill("1,250.50 EUR"), { amount: 1250.5, currency: "EUR", note: "" });
  assert.deepEqual(parseInlineBill("1.5k GBP rent"), { amount: 1500, currency: "GBP", note: "rent" });
  assert.deepEqual(parseInlineBill("20 CAD"), { amount: 20, currency: "CAD", note: "" });
});

test("split between a number of people", () => {
  assert.deepEqual(parseInlineBill("60000 NGN dinner split 4"), { amount: 60000, currency: "NGN", note: "dinner", shares: 4 });
  assert.deepEqual(parseInlineBill("90 CAD cabin split between 3 ways"), { amount: 90, currency: "CAD", note: "cabin", shares: 3 });
  assert.equal((parseInlineBill("90 CAD cabin 5 ways") as { shares: number }).shares, 5);
});

test("join first when the headcount is unknown", () => {
  assert.deepEqual(parseInlineBill("60000 NGN dinner whoever's in"), { amount: 60000, currency: "NGN", note: "dinner", collect: true });
  assert.equal((parseInlineBill("60k NGN dinner join") as { collect: boolean }).collect, true);
});

test("half-typed or wrong queries explain what is missing instead of making a bill", () => {
  for (const q of ["15000", "lunch", "15000 XYZ lunch", "0 NGN x", "60000 NGN dinner split 1", "60000 NGN dinner split 99"]) {
    assert.ok("error" in (parseInlineBill(q) as object), q);
  }
});

test("@names are the only people charged, and are taken out of the note", () => {
  assert.deepEqual(parseInlineBill("40000 NGN dinner @adaeze @Tunde_99 thanks"), { amount: 40000, currency: "NGN", note: "dinner thanks", targets: ["adaeze", "tunde_99"] });
  assert.equal((parseInlineBill("40000 NGN dinner split 4 @adaeze") as { shares?: number }).shares, undefined, "tags win over a headcount");
});

test("\"to <wallet>\" sends the money to that wallet and is taken out of the note", () => {
  const w = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
  assert.deepEqual(parseInlineBill(`60000 NGN dinner split 4 to ${w}`), { amount: 60000, currency: "NGN", note: "dinner", shares: 4, payTo: w });
  assert.equal((parseInlineBill("60000 NGN going to the cinema") as { payTo?: string }).payTo, undefined, "ordinary words are not a wallet");
});

test("a $ amount, or USD, is a dollar bill", () => {
  assert.deepEqual(parseInlineBill("$50 logo design"), { amount: 50, currency: "USD", note: "logo design" });
  assert.deepEqual(parseInlineBill("25 USD lunch"), { amount: 25, currency: "USD", note: "lunch" });
  assert.deepEqual(parseInlineBill("$1.5k retainer"), { amount: 1500, currency: "USD", note: "retainer" });
});
