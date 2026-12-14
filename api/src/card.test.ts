import test from "node:test";
import assert from "node:assert/strict";
import { billCard, cardKeyboard, reserved } from "./card.js";
import { claimable, isExpired, shareOf, splitAmounts, type Bill, type Slot } from "./bills.js";

const bill = (o: Partial<Bill> = {}): Bill => ({
  ref: "r", creatorId: 1, amount: 60000, currency: "NGN", note: "Dinner", merchantWallet: "w", paysOther: false, status: "open", mode: "equal",
  chatId: null, messageId: null, inlineMessageId: null, createdAt: new Date(), expiresAt: null, ...o,
});
const slot = (position: number, o: Partial<Slot> = {}): Slot => ({
  id: position, billRef: "r", position, label: "", amount: 15000, userId: null, username: null, status: "open", payerId: null, payerName: null, claimedAt: null, ...o,
});

test("an equal split shows each share and how many have paid, leaving out the host's own covered share", () => {
  const slots = [slot(1, { status: "covered", label: "Ada" }), slot(2, { status: "paid", payerName: "Tunde", payerId: 2 }), slot(3), slot(4)];
  const text = billCard(bill(), slots);
  assert.match(text, /split 4 ways: 15,000 each/);
  assert.match(text, /✅⬜⬜ {2}1 of 3 paid/);
  assert.match(text, /Paid: Tunde/);
  assert.doesNotMatch(text, /Paid:.*Ada/);
});

test("a custom split lists each person with their own amount", () => {
  const slots = [slot(1, { label: "Ada", amount: 25000, status: "paid", payerName: "Ada" }), slot(2, { label: "Bola", amount: 15000 }), slot(3, { label: "Me", amount: 20000, status: "covered" })];
  const text = billCard(bill({ mode: "custom" }), slots);
  assert.match(text, /✅ Ada: 25,000/);
  assert.match(text, /⬜ Bola: 15,000/);
  assert.match(text, /➖ Me: 20,000 \(host, nothing to pay\)/);
  assert.match(text, /1 of 2 paid/);
});

test("a join-first bill shows who is in and offers Join and Lock", () => {
  const b = bill({ status: "collecting", mode: "join" });
  assert.match(billCard(b, [], [{ id: 1, name: "Ada" }, { id: 2, name: "Tunde" }]), /In \(2\): Ada, Tunde/);
  assert.deepEqual(cardKeyboard(b, "bot")[0]!.map((x) => x.text), ["Join", "Lock & split"]);
});

test("an open bill links into the bot and a finished one has no buttons", () => {
  assert.equal(cardKeyboard(bill(), "ebun_bot")[0]![0]!.text, "Pay my share");
  assert.deepEqual(cardKeyboard(bill({ status: "paid" }), "bot"), []);
  assert.match(billCard(bill({ status: "paid" }), [slot(1, { status: "paid" }), slot(2, { status: "paid" })]), /All paid/);
});

test("shares round up to the cent so they always cover the total", () => {
  assert.equal(shareOf(100, 3), 33.34);
  assert.equal(shareOf(60000, 4), 15000);
  assert.ok(shareOf(100, 3) * 3 >= 100);
});

test("only the right person can take a slot, and abandoned claims free themselves", () => {
  assert.equal(claimable(slot(1), 5), true);
  assert.equal(claimable(slot(1, { userId: 9 }), 5), false);
  assert.equal(claimable(slot(1, { userId: 5 }), 5), true);
  assert.equal(claimable(slot(1, { status: "paid" }), 5), false);
  assert.equal(claimable(slot(1, { status: "pending", claimedAt: new Date() }), 5), false);
  assert.equal(claimable(slot(1, { status: "pending", claimedAt: new Date(Date.now() - 10 * 60_000) }), 5), true);
});

test("a share reserved for a tagged person can only be paid by them, by id or @username", () => {
  const byName = slot(1, { username: "ada" });
  assert.equal(claimable(byName, 5, "Ada"), true, "username match ignores case");
  assert.equal(claimable(byName, 5, "tunde"), false);
  assert.equal(claimable(byName, 5, null), false);
  assert.equal(claimable(slot(1, { userId: 5 }), 5, null), true);
  assert.equal(claimable(slot(1, { userId: 6, username: "ada" }), 5, "tunde"), false);
});

test("a bill with named people lists them instead of drawing a bar", () => {
  const slots = [slot(1, { label: "@ada", amount: 20000, status: "paid", payerName: "Ada" }), slot(2, { label: "@tunde", amount: 20000 })];
  const text = billCard(bill({ amount: 40000 }), slots);
  assert.match(text, /✅ @ada: 20,000/);
  assert.match(text, /⬜ @tunde: 20,000/);
});

test("a bill reserved for one tagged person names them on the card", () => {
  const text = billCard(bill({ amount: 15000, note: "lunch" }), [slot(1, { label: "@adaeze", amount: 15000, username: "adaeze" })]);
  assert.match(text, /For @adaeze/);
  assert.match(text, /Waiting for payment/);
});

test("the Pay button checks the person pressing it when shares are reserved, and is a plain link otherwise", () => {
  const reservedSlots = [slot(1, { username: "adaeze" }), slot(2)];
  assert.deepEqual(cardKeyboard(bill(), "bot", reservedSlots)[0], [{ text: "Pay my share", callback_data: "pay:r" }]);
  assert.match((cardKeyboard(bill(), "bot", [slot(1), slot(2)])[0]![0] as { url: string }).url, /^https:\/\/t\.me\/bot\?start=r$/);
  assert.equal(reserved([slot(1, { username: "adaeze", status: "paid" })]), false, "a paid share no longer needs the check");
});

test("a bill that pays a different wallet says so on the card", () => {
  const b = bill({ paysOther: true, merchantWallet: "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM" });
  assert.match(billCard(b, [slot(1), slot(2)]), /Paid out to wallet 9WzD…AWWM/);
  assert.doesNotMatch(billCard(bill(), [slot(1), slot(2)]), /Paid out to/);
});

test("an open bill has a QR code button under the pay button", () => {
  const kb = cardKeyboard(bill(), "ebun_bot");
  assert.equal(kb[1]![0]!.text, "QR code");
  assert.equal((kb[1]![0] as { callback_data: string }).callback_data, `qr:${bill().ref}`);
  assert.deepEqual(cardKeyboard(bill({ status: "paid" }), "bot"), [], "none once it's paid");
});

test("in a private chat the Pay button opens the app directly; in a group or inline message it goes through the bot", () => {
  const web = "https://app.example";
  const priv = cardKeyboard(bill({ chatId: 5 }), "bot", [], web)[0]![0] as unknown as { web_app: { url: string } };
  assert.equal(priv.web_app.url, `${web}/?bill=${bill().ref}`);
  assert.match((cardKeyboard(bill({ chatId: -100 }), "bot", [], web)[0]![0] as { url: string }).url, /^https:\/\/t\.me\/bot\?start=/);
  assert.match((cardKeyboard(bill({ chatId: 5, inlineMessageId: "i" }), "bot", [], web)[0]![0] as { url: string }).url, /^https:\/\/t\.me\//);
  assert.match((cardKeyboard(bill({ chatId: 5 }), "bot", [])[0]![0] as { url: string }).url, /^https:\/\/t\.me\//, "no app address, no direct button");
});

test("a bill with one payer says Pay; a split says Pay my share", () => {
  const one = [slot(1)], several = [slot(1), slot(2)];
  assert.equal(cardKeyboard(bill(), "bot", one)[0]![0]!.text, "Pay");
  assert.equal(cardKeyboard(bill({ chatId: 5 }), "bot", one, "https://app.example")[0]![0]!.text, "Pay");
  assert.equal(cardKeyboard(bill(), "bot", several)[0]![0]!.text, "Pay my share");
});

test("an expired bill says so and has no buttons; a live one says how long it is good for", () => {
  const past = bill({ expiresAt: new Date(Date.now() - 1000) });
  assert.match(billCard(past, [slot(1)]), /Expired/);
  assert.deepEqual(cardKeyboard(past, "bot", [slot(1)]), []);
  const live = bill({ expiresAt: new Date(Date.now() + 60_000) });
  assert.match(billCard(live, [slot(1)]), /Good for 30 minutes/);
  assert.equal(cardKeyboard(live, "bot", [slot(1)])[0]![0]!.text, "Pay");
  // Paid bills are never "expired", whatever their timestamp says.
  assert.equal(isExpired({ status: "paid", expiresAt: new Date(0) }), false);
  assert.equal(isExpired({ status: "open", expiresAt: null }), false);
});

test("with the host in, the others pay the rounded-down share and the host's own share takes the leftover cents", () => {
  const r = splitAmounts(200, 3, true);
  assert.deepEqual(r, { other: 66.66, host: 66.68 });
  assert.equal(Math.round((r.other * 2 + r.host) * 100) / 100, 200);
  assert.deepEqual(splitAmounts(60000, 4, true), { other: 15000, host: 15000 });
});

test("with the host not in the split, shares round up so the payers cover the total", () => {
  assert.deepEqual(splitAmounts(100, 3, false), { other: 33.34, host: 33.34 });
});
