import test from "node:test";
import assert from "node:assert/strict";
import { groupMessageLink } from "./grouplink.js";

test("a public group links by username", () => {
  assert.equal(groupMessageLink(-1001234567890, 42, "lagosfriends"), "https://t.me/lagosfriends/42");
});

test("a private supergroup links by id with the -100 prefix removed", () => {
  assert.equal(groupMessageLink(-1001234567890, 42), "https://t.me/c/1234567890/42");
});

test("a basic group, or a bill with no message, has no link", () => {
  assert.equal(groupMessageLink(-987654321, 42), undefined);
  assert.equal(groupMessageLink(-1001234567890, null), undefined);
});
