import test from "node:test";
import assert from "node:assert/strict";
import { brief } from "./coingecko.js";

test("callers who ask at the same moment share one CoinGecko request", async () => {
  let calls = 0;
  const load = async () => { calls++; await new Promise((r) => setTimeout(r, 20)); return calls; };
  const [a, b, c] = await Promise.all([brief("k1", 1000, load), brief("k1", 1000, load), brief("k1", 1000, load)]);
  assert.deepEqual([a, b, c, calls], [1, 1, 1, 1]);
});

test("an answer is reused briefly, then fetched again", async () => {
  let calls = 0;
  const load = async () => ++calls;
  assert.equal(await brief("k2", 30, load), 1);
  assert.equal(await brief("k2", 30, load), 1);
  await new Promise((r) => setTimeout(r, 45));
  assert.equal(await brief("k2", 30, load), 2);
});

test("when CoinGecko fails, an old price is never served in its place", async () => {
  let fail = false;
  const load = async () => { if (fail) throw new Error("down"); return 100; };
  assert.equal(await brief("k3", 10, load), 100);
  await new Promise((r) => setTimeout(r, 20));
  fail = true;
  await assert.rejects(brief("k3", 10, load), /down/);
  fail = false;
  assert.equal(await brief("k3", 10, load), 100, "and the failure isn't remembered either");
});

test("a dollar bill needs no exchange rate and no CoinGecko request", async () => {
  const { usdPerFiat } = await import("./coingecko.js");
  assert.equal(await usdPerFiat("USD"), 1);
  assert.equal(await usdPerFiat("usd"), 1);
});
