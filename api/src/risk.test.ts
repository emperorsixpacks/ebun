import test from "node:test";
import assert from "node:assert/strict";
import { estimatedImpact, riskReason } from "./risk.js";

const base = { reserveUsd: 1_000_000, minReserveUsd: 25_000, minGtScore: 40 };

test("healthy token passes", () => {
  assert.equal(riskReason({ ...base, safety: { gtScore: 58.9, honeypot: "unknown" } }), undefined);
});
test("small pools are blocked with the amount in the reason", () => {
  assert.match(riskReason({ ...base, reserveUsd: 8_000, safety: { gtScore: 90, honeypot: false } })!, /\$8,000/);
});
test("honeypots are blocked, 'unknown' is not treated as one", () => {
  assert.match(riskReason({ ...base, safety: { gtScore: 90, honeypot: true } })!, /honeypot/i);
  assert.equal(riskReason({ ...base, safety: { gtScore: 90, honeypot: "unknown" } }), undefined);
});
test("low GT score is blocked, missing score is left to the other checks", () => {
  assert.match(riskReason({ ...base, safety: { gtScore: 35.4, honeypot: false } })!, /35\/100/);
  assert.equal(riskReason({ ...base, safety: { gtScore: null, honeypot: false } }), undefined);
});
test("fails closed when safety could not be checked", () => {
  assert.match(riskReason({ ...base, safety: "unverified" })!, /couldn't verify/);
});
test("impact estimate scales with order size and caps at 100%", () => {
  assert.equal(estimatedImpact(100, 1_000_000), 0.0002);
  assert.equal(estimatedImpact(1e9, 1000), 1);
  assert.equal(estimatedImpact(10, 0), 1);
});
