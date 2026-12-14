import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_TURNS, addExchange, type Turn } from "./session.js";

test("an exchange adds the person's message and the reply, in order", () => {
  assert.deepEqual(addExchange([], "what's moving?", "NVDAX is."), [{ role: "user", content: "what's moving?" }, { role: "assistant", content: "NVDAX is." }]);
});

test("only the latest turns are kept, and long text is cut", () => {
  let t: Turn[] = [];
  for (let i = 0; i < 10; i++) t = addExchange(t, `q${i}`, `a${i}`);
  assert.equal(t.length, MAX_TURNS);
  assert.equal(t[0]!.content, "q4", "the oldest exchanges fell away");
  assert.equal(t.at(-1)!.content, "a9");
  assert.ok(addExchange([], "x".repeat(5000), "y")[0]!.content.length < 1300);
});
