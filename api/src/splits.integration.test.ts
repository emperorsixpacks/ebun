// Runs against a throwaway Postgres with all migrations applied: TEST_DATABASE_URL=postgresql://... npm test
import test from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const skip = url ? false : "set TEST_DATABASE_URL to run the database tests";

const bills = await import("./bills.js");
const { db } = await import("./db.js");

const HOST = 101, ADA = 102, TUNDE = 103, STRANGER = 104;
const WALLET = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

test.before(async () => {
  if (skip) return;
  for (const [id, name] of [[HOST, "Host"], [ADA, "Ada"], [TUNDE, "Tunde"], [STRANGER, "Stranger"]] as const) await bills.upsertUser({ id, firstName: name });
  await bills.setPayoutWallet(HOST, WALLET);
});
test.after(async () => { if (!skip) await db().end(); });

test("equal split with the host in: their share is covered, the rest are open", { skip }, async () => {
  const b = await bills.createBill({ creatorId: HOST, amount: 60000, currency: "NGN", shares: 4, creatorIn: true });
  const slots = await bills.getSlots(b.ref);
  assert.deepEqual(slots.map((s) => s.status), ["covered", "open", "open", "open"]);
  assert.ok(slots.every((s) => s.amount === 15000));
  assert.equal(b.status, "open");
});

test("a share can only be taken by one payer, and is freed when the payment fails", { skip }, async () => {
  const b = await bills.createBill({ creatorId: HOST, amount: 300, currency: "EUR", shares: 3 });
  const { slot } = await bills.pickSlot(b.ref, ADA);
  assert.equal(await bills.claimSlot(slot.id, ADA), true);
  assert.equal(await bills.claimSlot(slot.id, TUNDE), false, "second payer must be refused");
  // Tunde is offered a different slot, not Ada's pending one.
  assert.notEqual((await bills.pickSlot(b.ref, TUNDE)).slot.id, slot.id);
  await bills.releaseSlot(slot.id);
  assert.equal(await bills.claimSlot(slot.id, TUNDE), true);
});

test("a custom split needs you to choose your share, and the host's own share is covered", { skip }, async () => {
  const b = await bills.createBill({
    creatorId: HOST, currency: "GBP",
    allocations: [{ name: "Ada", amount: 25 }, { name: "Tunde", amount: 15 }, { name: "Me", amount: 20, mine: true }],
  });
  assert.equal(b.amount, 60);
  const slots = await bills.getSlots(b.ref);
  assert.deepEqual(slots.map((s) => s.status), ["open", "open", "covered"]);
  await assert.rejects(bills.pickSlot(b.ref, ADA), /Choose which share/);
  const tunde = slots[1]!;
  assert.equal((await bills.pickSlot(b.ref, ADA, tunde.id)).slot.amount, 15);
  await assert.rejects(bills.pickSlot(b.ref, ADA, slots[2]!.id), /isn't available/);
});

test("join first: nobody can pay until the host locks, then only people who joined can", { skip }, async () => {
  const b = await bills.createBill({ creatorId: HOST, amount: 90, currency: "CAD", collect: true, creatorIn: true });
  assert.equal(b.status, "collecting");
  await assert.rejects(bills.pickSlot(b.ref, ADA), /hasn't locked/);
  await assert.rejects(bills.lockBill(b.ref, HOST), /Nobody has joined/);
  assert.equal(await bills.joinBill(b.ref, ADA), true);
  assert.equal(await bills.joinBill(b.ref, ADA), true, "joining twice is harmless");
  assert.equal(await bills.joinBill(b.ref, TUNDE), true);
  await assert.rejects(bills.lockBill(b.ref, ADA), /Only the person who made/);

  const locked = await bills.lockBill(b.ref, HOST);
  assert.equal(locked.status, "open");
  const slots = await bills.getSlots(b.ref);
  assert.equal(slots.length, 3);
  assert.ok(slots.every((s) => s.amount === 30));
  assert.equal(slots.find((s) => s.userId === HOST)!.status, "covered");

  assert.equal(await bills.joinBill(b.ref, STRANGER), false, "joining after the lock is refused");
  await assert.rejects(bills.pickSlot(b.ref, STRANGER), /didn't join/);
  assert.equal((await bills.pickSlot(b.ref, ADA)).slot.userId, ADA);
  await assert.rejects(bills.lockBill(b.ref, HOST), /already locked/);
});

test("bad splits are refused", { skip }, async () => {
  await assert.rejects(bills.createBill({ creatorId: HOST, amount: 100, currency: "NGN", shares: 1, creatorIn: true }), /at least 2/);
  await assert.rejects(bills.createBill({ creatorId: HOST, amount: 100, currency: "NGN", shares: 51 }), /between 1 and 50/);
  await assert.rejects(bills.createBill({ creatorId: HOST, currency: "NGN", allocations: [{ name: "A", amount: 5, mine: true }, { name: "B", amount: 0 }] }), /isn't valid/);
  await assert.rejects(bills.createBill({ creatorId: HOST, currency: "NGN", allocations: [{ name: "A", amount: 5, mine: true }, { name: "B", amount: 5, mine: true }] }), /Only one share/);
  await assert.rejects(bills.createBill({ creatorId: 999, amount: 10, currency: "NGN" }), /Set where you get paid/);
});

test("a bill sent from inline mode remembers its inline message and can be split", { skip }, async () => {
  const b = await bills.createBill({ creatorId: HOST, amount: 15000, currency: "NGN", note: "lunch", shares: 3, inlineMessageId: "inline-abc" });
  assert.equal(b.inlineMessageId, "inline-abc");
  assert.equal(b.chatId, null);
  assert.equal((await bills.getBill(b.ref))!.inlineMessageId, "inline-abc");
  assert.equal((await bills.getSlots(b.ref)).length, 3);
  assert.equal(await bills.hasPayoutWallet(HOST), true);
  assert.equal(await bills.hasPayoutWallet(STRANGER), false);
});

test("tagging people charges only them: an equal share each, and nobody else can pay", { skip }, async () => {
  const b = await bills.createBill({
    creatorId: HOST, amount: 60000, currency: "NGN", note: "dinner", creatorIn: true,
    targets: [{ username: "Ada_Pay", name: "@Ada_Pay" }, { userId: TUNDE, name: "Tunde" }],
  });
  const slots = await bills.getSlots(b.ref);
  assert.equal(slots.length, 3);
  assert.ok(slots.every((s) => s.amount === 20000), "split between 2 tagged + the host");
  assert.deepEqual(slots.map((s) => s.status), ["covered", "open", "open"]);
  // The tagged @username can pay, by username; a stranger cannot.
  await bills.upsertUser({ id: ADA, username: "ada_pay", firstName: "Ada" });
  assert.equal((await bills.pickSlot(b.ref, ADA)).slot.username, "ada_pay");
  assert.equal(await bills.claimSlot((await bills.pickSlot(b.ref, ADA)).slot.id, ADA), true);
  await assert.rejects(bills.pickSlot(b.ref, STRANGER), /specific people/);
  // The id-tagged person gets their own slot, not Ada's.
  assert.equal((await bills.pickSlot(b.ref, TUNDE)).slot.userId, TUNDE);
  const adaSlot = slots.find((s) => s.username === "ada_pay")!;
  assert.equal(await bills.claimSlot(adaSlot.id, STRANGER), false, "a stranger can't claim a reserved share");
});

test("in a custom split, @username names and tagged names reserve that person's share", { skip }, async () => {
  const b = await bills.createBill({ creatorId: HOST, currency: "GBP", allocations: [{ name: "@Bola_X", amount: 10 }, { name: "Walk-in", amount: 5 }] });
  const slots = await bills.getSlots(b.ref);
  assert.equal(slots[0]!.username, "bola_x");
  assert.equal(slots[1]!.username, null);
});

test("a friend organising a split can pay out to another wallet, even without having set their own", { skip }, async () => {
  const other = "So11111111111111111111111111111111111111112";
  // STRANGER never set a payout wallet.
  const b = await bills.createBill({ creatorId: STRANGER, amount: 90000, currency: "NGN", note: "restaurant", shares: 3, payTo: other });
  assert.equal(b.paysOther, true);
  assert.equal(b.merchantWallet, other);
  assert.equal((await bills.getBill(b.ref))!.merchantWallet, other);
  // Without payTo and without their own wallet it is still refused.
  await assert.rejects(bills.createBill({ creatorId: STRANGER, amount: 10, currency: "NGN" }), /Set where you get paid/);
  // A creator who does have a wallet is not marked as paying someone else.
  assert.equal((await bills.createBill({ creatorId: HOST, amount: 10, currency: "NGN" })).paysOther, false);
});

test("a pay-to address must be a real Solana address", { skip }, async () => {
  await assert.rejects(bills.createBill({ creatorId: HOST, amount: 10, currency: "NGN", payTo: "not-a-wallet" }), /isn't a valid Solana address/);
});
