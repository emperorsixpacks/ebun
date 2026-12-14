import test from "node:test";
import assert from "node:assert/strict";
import { esc, senderHtml } from "./sender.js";

test("a sender with a username links on t.me and shows the handle", () => {
  assert.equal(senderHtml({ id: 7, name: "Andrew David", username: "andrew" }), '<a href="https://t.me/andrew">Andrew David</a> (@andrew)');
});

test("a sender without a username links by id", () => {
  assert.equal(senderHtml({ id: 7, name: "Ada" }), '<a href="tg://user?id=7">Ada</a>');
});

test("names cannot break out of the markup", () => {
  assert.equal(esc('<b>"x" & y</b>'), "&lt;b&gt;&quot;x&quot; &amp; y&lt;/b&gt;");
  assert.ok(!senderHtml({ id: 1, name: "<script>", username: null }).includes("<script>"));
});
