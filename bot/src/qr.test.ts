import { test } from "node:test";
import assert from "node:assert/strict";
import { qrPng } from "./qr.js";

test("a QR code is a PNG, and different links give different codes", async () => {
  const a = await qrPng("https://t.me/with_ebun_bot?start=abc"), b = await qrPng("https://t.me/with_ebun_bot?start=abd");
  assert.deepEqual([...a.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], "PNG signature");
  assert.ok(a.length > 500);
  assert.notDeepEqual(a, b);
});
