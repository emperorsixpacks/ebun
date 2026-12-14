import { test } from "node:test";
import assert from "node:assert/strict";
import { looksLikeBill } from "./agent.js";
import { analyse, claimsDone, plain, runTool, type Complete, type Deps, type Proposal } from "./analyst.js";
import type { Stock } from "@ebun/stocks";

const mk = (symbol: string, o: Partial<Stock> = {}): Stock => ({ id: symbol, symbol, name: symbol.toUpperCase() + " xStock", image: null, address: "A" + symbol, price: 100, change24h: 1, change7d: 2, volume24h: 1000, liquidity: 500_000, marketCap: 9e6, change1h: null, pressure24h: null, takeaway: "", ...o });
const all = [mk("nvdax", { change24h: -6, volume24h: 5000 }), mk("spyx", { change24h: 3, volume24h: 9000 }), mk("thinx", { change24h: 20, liquidity: 10_000 })];
const deps = (watching: string[] = []): Deps => ({
  stocks: async () => all, find: async (q) => all.find((s) => s.symbol === q.toLowerCase()),
  detail: async (s) => ({ symbol: s.symbol.toUpperCase(), top10HoldersPct: null }),
  moving: () => [], categories: async () => ({}), watched: async () => watching, payments: async () => [],
});
const call = (id: string, name: string, args: unknown) => ({ id, type: "function" as const, function: { name, arguments: JSON.stringify(args) } });
const reply = (content: string | null, tool_calls?: ReturnType<typeof call>[]) => ({ role: "assistant" as const, content, tool_calls });

test("list_stocks ranks by the chosen measure and honours the liquidity floor and limit", async () => {
  const p: Proposal[] = [];
  const out = (await runTool("list_stocks", JSON.stringify({ sort_by: "change24h", direction: "desc", min_liquidity_usd: 100_000, limit: 5 }), 1, deps(), p)) as { stocks: { symbol: string }[] };
  assert.deepEqual(out.stocks.map((s) => s.symbol), ["SPYX", "NVDAX"], "the thin stock is skipped even though it moved most");
  const asc = (await runTool("list_stocks", JSON.stringify({ sort_by: "change24h", direction: "asc" }), 1, deps(), p)) as { stocks: { symbol: string }[] };
  assert.equal(asc.stocks[0]!.symbol, "NVDAX");
});

test("the model's arguments are not trusted", async () => {
  const p: Proposal[] = [];
  assert.match(JSON.stringify(await runTool("list_stocks", JSON.stringify({ sort_by: "drop table" }), 1, deps(), p)), /sort_by must be/);
  assert.match(JSON.stringify(await runTool("stock_detail", "{not json", 1, deps(), p)), /not valid JSON/);
  assert.match(JSON.stringify(await runTool("stock_detail", JSON.stringify({ symbol: "nope" }), 1, deps(), p)), /No tokenized stock/);
  assert.match(JSON.stringify(await runTool("transfer_funds", "{}", 1, deps(), p)), /Unknown tool/);
  assert.equal(p.length, 0);
});

test("a proposal is only a button: it is recorded once and nothing is executed", async () => {
  const p: Proposal[] = [];
  await runTool("propose_buy", JSON.stringify({ symbol: "SPYX" }), 1, deps(), p);
  await runTool("propose_buy", JSON.stringify({ symbol: "spyx" }), 1, deps(), p);
  await runTool("propose_watch", JSON.stringify({ symbol: "nvdax" }), 1, deps(), p);
  assert.deepEqual(p.map((x) => `${x.kind}:${"symbol" in x ? x.symbol : x.setting}`), ["buy:spyx", "watch:nvdax"]);
  assert.match(JSON.stringify(await runTool("propose_buy", JSON.stringify({ symbol: "ghost" }), 1, deps(), p)), /No tokenized stock/);
});

test("my_watchlist returns the user's stocks with their numbers", async () => {
  const out = (await runTool("my_watchlist", "{}", 1, deps(["nvdax"]), [])) as { watching: { symbol: string }[] };
  assert.deepEqual(out.watching.map((s) => s.symbol), ["NVDAX"]);
  assert.deepEqual(await runTool("my_watchlist", "{}", 1, deps(), []), { watching: [] });
});

test("the loop feeds tool results back to the model and stops at its answer", async () => {
  const seen: string[] = [];
  const script = [
    reply(null, [call("c1", "list_stocks", { sort_by: "volume24h", limit: 1 })]),
    reply(null, [call("c2", "propose_watch", { symbol: "spyx" })]),
    reply("SPYX traded the most today."),
  ];
  const complete: Complete = async (messages) => { seen.push(messages[messages.length - 1]!.role); return script.shift() as never; };
  const res = await analyse("what's busiest?", 7, complete, deps());
  assert.equal(res.text, "SPYX traded the most today.");
  assert.deepEqual(seen, ["user", "tool", "tool"], "each tool result went back to the model");
  assert.deepEqual(res.looked, ["list_stocks", "propose_watch"]);
  assert.deepEqual(res.proposals.map((x) => ("symbol" in x ? x.symbol : x.setting)), ["spyx"]);
});

test("a tool failure is reported to the model instead of crashing, and a runaway loop is stopped", async () => {
  const broken: Deps = { ...deps(), stocks: async () => { throw new Error("CoinGecko 429"); } };
  let n = 0;
  const complete: Complete = async (messages) => {
    if (n++ === 0) return reply(null, [call("c1", "market_overview", {})]) as never;
    assert.match(String(messages[messages.length - 1]!.content), /unavailable/);
    return reply("I can't reach the data right now.") as never;
  };
  assert.equal((await analyse("how is the market?", 1, complete, broken)).text, "I can't reach the data right now.");
  const forever: Complete = async () => reply(null, [call("x", "market_overview", {})]) as never;
  assert.match((await analyse("loop", 1, forever, deps())).text, /more steps than I allow/);
});

test("markdown the model adds is removed before the text reaches Telegram", () => {
  assert.equal(plain("**TSLAX** is up.\n* one\n## Risks\nuse `x`"), "TSLAX is up.\n- one\nRisks\nuse x");
});

test("settings and unwatch are proposals too, with their values checked", async () => {
  const p: Proposal[] = [];
  await runTool("propose_setting", JSON.stringify({ setting: "alerts", value: "off" }), 1, deps(), p);
  await runTool("propose_unwatch", JSON.stringify({ symbol: "nvdax" }), 1, deps(), p);
  assert.deepEqual(p.map((x) => x.kind), ["setting", "unwatch"]);
  assert.match(JSON.stringify(await runTool("propose_setting", JSON.stringify({ setting: "wallet", value: "off" }), 1, deps(), p)), /must be alerts or recap/);
  assert.equal(p.length, 2, "a bad setting adds nothing");
});

test("an offered button is never described as already done", async () => {
  assert.ok(claimsDone("GLDX is now on your watchlist. Let me know if you'd like more."));
  assert.ok(claimsDone("Alerts have been turned off."));
  assert.ok(claimsDone("I've added it to your list."));
  assert.ok(!claimsDone("Tap the button below to add GLDX to your watchlist."));
  assert.ok(!claimsDone("GLDX has about $985K of pool liquidity."));
  const script = [reply(null, [call("c1", "propose_watch", { symbol: "spyx" })]), reply("SPYX is now on your watchlist.")];
  const res = await analyse("yes", 1, (async () => script.shift()) as never, deps());
  assert.equal(res.text, "Tap the button below to confirm.");
});

test("bill talk stays with the bill agent so it can ask for a missing currency; stock talk goes to the analyst", () => {
  for (const t of ["Bill 2000 for lunch", "bill 15k NGN for lunch", "Ada owes me 5000", "split 60k dinner 4 ways", "2000 naira for suya"]) assert.ok(looksLikeBill(t), t);
  for (const t of ["what's moving today?", "is TSLAX worth a look?", "stop my alerts", "add it to my list", "what about gold?"]) assert.ok(!looksLikeBill(t), t);
});

import { withoutPhantomButton } from "./analyst.js";

test("a made-up 'tap the button' is removed when no button was offered, and kept when one was", () => {
  assert.equal(withoutPhantomButton("TSLAX is up 3%. (Tap the button to watch or buy if interested.)", false), "TSLAX is up 3%.");
  assert.equal(withoutPhantomButton("Worth a look. Tap the button to confirm.", true), "Worth a look. Tap the button to confirm.");
});
