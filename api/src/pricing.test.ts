import test from "node:test";
import assert from "node:assert/strict";
import { initialInAmount, merchantUsdcDelta, nextInAmount, usdcRequired, withinTolerance } from "./pricing.js";

test("usdcRequired rounds up to the micro-USDC", () => {
  // 15,000 NGN at 0.00065 USD each, USDC = $1 -> 9.75 USDC
  assert.equal(usdcRequired(15000, 0.00065, 1), 9_750_000n);
  assert.equal(usdcRequired(1, 0.3333333, 1), 333_334n);
  assert.throws(() => usdcRequired(0, 1, 1));
  assert.throws(() => usdcRequired(10, NaN, 1));
});

test("initialInAmount adds the margin and respects decimals", () => {
  // 10 USDC at SOL = $50, 9 decimals, +1% -> 0.202 SOL
  assert.equal(initialInAmount(10_000_000n, 50, 1, 9, 100), 202_000_000n);
});

test("nextInAmount converges toward a tolerable minOut", () => {
  let inAmt = 200_000_000n;
  const required = 10_000_000n;
  const pricePerIn = 45n; // pretend the route yields 45 USDC-micro per 1e6 input -> minOut = in*45/1e6... shaped so first guess is short
  const minOutOf = (x: bigint) => (x * pricePerIn) / 1_000n;
  for (let i = 0; i < 3 && !withinTolerance(minOutOf(inAmt), required); i++) inAmt = nextInAmount(inAmt, minOutOf(inAmt), required);
  assert.ok(withinTolerance(minOutOf(inAmt), required), `minOut ${minOutOf(inAmt)} should cover ${required}`);
});

test("withinTolerance never accepts an underpayment", () => {
  assert.equal(withinTolerance(9_999_999n, 10_000_000n), false);
  assert.equal(withinTolerance(10_000_000n, 10_000_000n), true);
  assert.equal(withinTolerance(10_300_000n, 10_000_000n), false);
});

test("merchantUsdcDelta counts only the merchant's USDC", () => {
  const M = "merchant", U = "usdc", other = "other";
  const meta = {
    preTokenBalances: [{ mint: U, owner: M, uiTokenAmount: { amount: "5" } }, { mint: U, owner: other, uiTokenAmount: { amount: "999" } }],
    postTokenBalances: [{ mint: U, owner: M, uiTokenAmount: { amount: "12" } }, { mint: "x", owner: M, uiTokenAmount: { amount: "50" } }, { mint: U, owner: other, uiTokenAmount: { amount: "0" } }],
  };
  assert.equal(merchantUsdcDelta(meta, M, U), 7n);
  // account created in this very tx: no pre entry
  assert.equal(merchantUsdcDelta({ postTokenBalances: [{ mint: U, owner: M, uiTokenAmount: { amount: "9" } }] }, M, U), 9n);
  assert.equal(merchantUsdcDelta(null, M, U), 0n);
});
