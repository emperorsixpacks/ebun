import test from "node:test";
import assert from "node:assert/strict";
import { describePayment } from "./records.js";

const base = { payer: "Bayo", payee: "Ada", amount: 200, currency: "NGN", note: "coke", usdc: 0.145 };

test("a payment says who paid, in what token, and what arrived", () => {
  assert.equal(describePayment({ ...base, token: "BONK", tokenAmount: 1234.5 }), "Bayo paid 200 NGN for coke with 1,234.5 BONK. Ada received 0.145 USDC.");
});

test("paying in USDC does not repeat the amount, and old payments without a token still read well", () => {
  assert.match(describePayment({ ...base, token: "USDC", tokenAmount: 0.145 }), /with USDC\./);
  assert.match(describePayment({ ...base, token: null, tokenAmount: null, note: "" }), /paid 200 NGN with a token\./);
});
