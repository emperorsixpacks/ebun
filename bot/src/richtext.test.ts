import test from "node:test";
import assert from "node:assert/strict";
import { richText } from "./richtext.js";

const symbols = ["CRCLX", "TSLAX", "GLDX"];

test("tickers and percentages go bold, bullets become dots, and the closing remark goes italic", () => {
  const out = richText("- CRCLX down 2.14% in the last hour; buyers 99 vs sellers 84.\n- TSLAX up +3.22%.\n\nGLDX is worth a closer look.", symbols);
  assert.equal(out, "• <b>CRCLX</b> down <b>2.14%</b> in the last hour; buyers 99 vs sellers 84.\n• <b>TSLAX</b> up <b>+3.22%</b>.\n\n<i><b>GLDX</b> is worth a closer look.</i>");
});

test("nothing the model writes can inject markup", () => {
  const out = richText("<b>hi</b> & <script>x</script> CRCLX", symbols);
  assert.ok(!out.includes("<script>") && out.includes("&lt;script&gt;") && out.includes("&amp;"));
  assert.ok(out.includes("<b>CRCLX</b>"));
});

test("a single paragraph is not italicised, and a text with no known tickers still works", () => {
  assert.equal(richText("Prices are steady.", []), "Prices are steady.");
});

import { withoutModelNoise } from "./richtext.js";

test("a leaked tool call, a pretend button and the model's own 'tap the button' line are removed", () => {
  const dirty = 'The token carries concentration risk.\n\npropose_watch({"symbol":"TSLAX"})';
  assert.equal(withoutModelNoise(dirty), "The token carries concentration risk.");
  const dirty2 = "Not financial advice.\n\nTap the button below to confirm if you'd like to look at buying NVDAX.\n\n[Buy NVDAX]";
  assert.equal(withoutModelNoise(dirty2), "Not financial advice.");
  assert.equal(richText('Fine.\n\npropose_buy({"symbol":"GLDX"})', symbols), "Fine.");
});
