import { test } from "node:test";
import assert from "node:assert/strict";
import { RELOAD_COOLDOWN_MS, onReturn, type ResumeDeps } from "./resume.js";

const deps = (o: Partial<ResumeDeps> = {}) => {
  const log: string[] = [];
  const d: ResumeDeps = { connected: () => false, closeWindow: () => log.push("close"), reload: () => log.push("reload"), now: () => 1_000_000, lastReload: () => 0, markReload: () => log.push("mark"), wait: async () => {}, ...o };
  return { d, log };
};

test("if the wallet connected while the page was away, the connect window is closed and nothing restarts", async () => {
  const { d, log } = deps({ connected: () => true });
  assert.equal(await onReturn(d), "connected");
  assert.deepEqual(log, ["close"]);
});

test("a connection that shows up during the wait is picked up without restarting", async () => {
  let n = 0;
  const { d, log } = deps({ connected: () => ++n > 3 });
  assert.equal(await onReturn(d), "connected");
  assert.deepEqual(log, ["close"]);
});

test("if the page never hears, it restarts once, then not again within two minutes", async () => {
  const first = deps();
  assert.equal(await onReturn(first.d), "restarted");
  assert.deepEqual(first.log, ["mark", "reload"]);
  const again = deps({ lastReload: () => 1_000_000 - RELOAD_COOLDOWN_MS + 5_000 });
  assert.equal(await onReturn(again.d), "waiting");
  assert.deepEqual(again.log, [], "no restart loop");
});
