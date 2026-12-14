import test from "node:test";
import assert from "node:assert/strict";

import { settleArgs } from "./agent.js";

test("one tagged person and a single allocation is just a bill for that person, not a custom split", () => {
  const r = settleArgs({ allocations: [{ name: "@ada", amount: 3000 }] }, { targets: [{}], selfTagged: false });
  assert.equal(r.amount, 3000);
  assert.equal(r.allocations, undefined);
});

test("'3000 each' charges every tagged person 3000, so the total is the amount times the people", () => {
  assert.equal(settleArgs({ amount: 3000, per_person: true }, { targets: [{}, {}], selfTagged: false }).amount, 6000);
  // The host being in too adds their covered share to the head count, so everyone else still pays 3000.
  assert.equal(settleArgs({ amount: 3000, per_person: true, creator_in: true }, { targets: [{}, {}], selfTagged: false }).amount, 9000);
});

test("different amounts per tagged person are left alone, and so is a plain total", () => {
  const two = [{ name: "@a", amount: 2000 }, { name: "@b", amount: 3000 }];
  assert.deepEqual(settleArgs({ allocations: two }, { targets: [{}, {}], selfTagged: false }).allocations, two);
  assert.equal(settleArgs({ amount: 6000 }, { targets: [{}, {}], selfTagged: false }).amount, 6000);
});

import { mentionsMe } from "./agent.js";

test("'and me' and friends count the sender in; unrelated words do not", () => {
  for (const t of ["/bill @a and @b 200ngn and me for coke", "split it, me too", "dinner with me", "including me", "I'm in"]) assert.equal(mentionsMe(t), true, t);
  for (const t of ["bill @a 200ngn", "send it to someone", "name is Jimmy"]) assert.equal(mentionsMe(t), false, t);
});
