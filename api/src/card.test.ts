import test from "node:test";
import assert from "node:assert/strict";
import { billCard } from "./card.js";
import type { Bill } from "./bills.js";

const bill = (o: Partial<Bill> = {}): Bill => ({
  ref: "r", creatorId: 1, amount: 60000, currency: "NGN", note: "Dinner", merchantWallet: "w", status: "open",
  shares: 4, shareAmount: 15000, chatId: null, messageId: null, createdAt: new Date(), ...o,
});

test("a split card shows each share and how many have paid", () => {
  const text = billCard(bill(), [{ id: 1, name: "Ada" }, { id: 2, name: "Tunde" }]);
  assert.match(text, /split 4 ways: 15,000 each/);
  assert.match(text, /✅✅⬜⬜ {2}2 of 4 paid/);
  assert.match(text, /Paid: Ada, Tunde/);
});

test("a finished split says everyone paid, and the bar never overflows", () => {
  const four = [1, 2, 3, 4, 5].map((id) => ({ id, name: `P${id}` }));
  const text = billCard(bill({ status: "paid" }), four);
  assert.match(text, /4 of 4 paid/);
  assert.match(text, /All paid/);
});

test("a single-payer bill keeps the simple card", () => {
  assert.match(billCard(bill({ shares: 1, shareAmount: 60000 }), []), /Waiting for payment/);
});
