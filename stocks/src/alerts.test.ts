import { test } from "node:test";
import assert from "node:assert/strict";
import { alertMessage, alertable } from "./alerts.js";
import type { Stock } from "./data.js";

const s: Stock = { id: "n", symbol: "nvdax", name: "NVIDIA", image: null, address: "A", price: 127.96, change24h: -6.1, change7d: -4.4, volume24h: 1, liquidity: 1, marketCap: null, change1h: null, pressure24h: null, takeaway: "" };

test("only watch-level signals are alerts", () => {
  const all = [{ kind: "move", level: "watch", text: "NVDAX is down 6.10% in 24h" }, { kind: "thin", level: "note", text: "Liquidity is thin" }] as const;
  assert.deepEqual(alertable([...all]).map((x) => x.kind), ["move"]);
});

test("the alert message carries the price, each signal and the CoinGecko credit, and escapes text", () => {
  const m = alertMessage(s, [{ kind: "move", level: "watch", text: "NVDAX is down 6.10% in 24h" }, { kind: "hour", level: "watch", text: "<b>NVDAX</b> moved -2.10% in the last hour" }]);
  assert.match(m, /^<b>NVDAX<\/b>  \$127\.96  \(-6\.10% today, -4\.40% 7d\)\n• NVDAX is down 6\.10% in 24h\n• &lt;b&gt;NVDAX&lt;\/b&gt; moved/);
  assert.match(m, /Data provided by CoinGecko\..*\/alerts off/);
});
