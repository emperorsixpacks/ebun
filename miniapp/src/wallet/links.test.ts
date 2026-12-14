import { test } from "node:test";
import assert from "node:assert/strict";
import { singleEncoded } from "./links.js";

const uri = "wc:abc078cf@2?expiry=1797260441&relay-protocol=irn&symKey=e022";

test("a link encoded twice goes back to one encoding, which a wallet decodes to the plain wc: link", () => {
  const twice = encodeURIComponent(encodeURIComponent(uri));
  const fixed = singleEncoded({ redirect: `backpack://wc?uri=${twice}`, redirectUniversalLink: `https://backpack.app/ul/wc?uri=${twice}` });
  assert.equal(fixed.redirect, `backpack://wc?uri=${encodeURIComponent(uri)}`);
  assert.equal(decodeURIComponent(new URL(fixed.redirect).searchParams.get("uri")!), uri, "one decode gives the plain link");
  assert.equal(new URL(fixed.redirectUniversalLink!).searchParams.get("uri"), uri);
});

test("a link already encoded once, or with no link, is left alone", () => {
  const once = { redirect: `trust://wc?uri=${encodeURIComponent(uri)}` };
  assert.deepEqual(singleEncoded(once), once);
  assert.deepEqual(singleEncoded({ redirect: "trust://" }), { redirect: "trust://" });
});
