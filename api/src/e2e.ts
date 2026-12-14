// End-to-end check of both flows over HTTP, against live CoinGecko, Jupiter and Solana data. Nothing is signed or sent.
//   Needs a LOCAL database with the migrations applied:  DATABASE_URL=postgres://... npm run e2e -w api
// It clears the quotes and buy_orders tables first, so it refuses to run against anything but localhost.
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? "")) { console.error("Refusing to run: DATABASE_URL must point at a local database."); process.exit(2); }
import { createHmac } from "node:crypto";
import { VersionedTransaction } from "@solana/web3.js";
import { listStocks } from "@ebun/stocks";
import { createApp } from "./app.js";
import { createBill, setPayoutWallet, upsertUser } from "./bills.js";
import { db } from "./db.js";

const BOT = "123456:e2e-token";
const app = createApp({ botToken: BOT });
const WALLET = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM"; // funded public wallet, used only for quotes
const MERCHANT = "GThUX1Atko4tqhN2NaiTazWSeFWMuiUvfFnyJyUghFMJ";
const SOL = "So11111111111111111111111111111111111111112", USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const initData = (id: number) => {
  const f: Record<string, string> = { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: `U${id}` }) };
  const check = Object.entries(f).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join("\n");
  const hash = createHmac("sha256", createHmac("sha256", "WebAppData").update(BOT).digest()).update(check).digest("hex");
  return new URLSearchParams({ ...f, hash }).toString();
};
const call = async (path: string, o: { id?: number; method?: string; body?: unknown } = {}) => {
  const res = await app.request(path, { method: o.method ?? "GET", headers: { ...(o.id ? { authorization: `tma ${initData(o.id)}` } : {}), ...(o.body ? { "content-type": "application/json" } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
};
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = "") => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`); };

await db().query("delete from buy_orders"); await db().query("delete from quotes");
await upsertUser({ id: 100, firstName: "Merchant" }); await upsertUser({ id: 101, firstName: "Payer" }); await upsertUser({ id: 102, firstName: "Other" });
await setPayoutWallet(100, MERCHANT);
await db().query("update users set buy_ack_at = null where telegram_id in (101, 102)");

console.log("\n== Pay a bill ==");
const bill = await createBill({ creatorId: 100, currency: "NGN", amount: 15000, note: "lunch" });
check("bill needs Telegram auth", (await call(`/bills/${bill.ref}`)).status === 401);
const b = await call(`/bills/${bill.ref}`, { id: 101 });
check("payer sees the bill", b.status === 200 && b.body.amount === 15000 && b.body.currency === "NGN", `${b.body.amount} ${b.body.currency}, recipient ${b.body.recipient?.name}`);
const t = await call(`/bills/${bill.ref}/tokens?wallet=${WALLET}`, { id: 101 });
check("token list is ranked with a best pick", t.status === 200 && t.body.tokens.some((x: any) => x.best), `${t.body.tokens?.length} tokens, best ${t.body.tokens?.find((x: any) => x.best)?.symbol}`);
const qu = await call(`/bills/${bill.ref}/quote`, { id: 101, method: "POST", body: { wallet: WALLET, inputMint: USDC } });
const usd = Number(qu.body.usdcRequired) / 1e6;
check("quote in USDC prices 15,000 NGN from CoinGecko FX", qu.status === 200 && usd > 5 && usd < 20, `${usd} USDC, 1 NGN = $${qu.body.fx?.usdPerUnit}`);
const qs = await call(`/bills/${bill.ref}/quote`, { id: 101, method: "POST", body: { wallet: WALLET, inputMint: SOL } });
check("quote in SOL swaps to USDC for the merchant", qs.status === 200 && Number(qs.body.minOut) >= Number(qs.body.usdcRequired), `in ${qs.body.input?.amount} lamports, impact ${(qs.body.priceImpactPct * 100).toFixed(3)}%`);
check("garbage transaction is refused", (await call(`/quotes/${qs.body.quoteId}/submit`, { id: 101, method: "POST", body: { signedTransaction: "A".repeat(200) } })).status === 400);
check("someone else can't submit my quote", (await call(`/quotes/${qs.body.quoteId}/submit`, { id: 102, method: "POST", body: { signedTransaction: "A".repeat(200) } })).status === 404);
const tx = VersionedTransaction.deserialize(Buffer.from(qs.body.transaction, "base64")); tx.signatures[0] = new Uint8Array(64).fill(7);
const forged = await call(`/quotes/${qs.body.quoteId}/submit`, { id: 101, method: "POST", body: { signedTransaction: Buffer.from(tx.serialize()).toString("base64") } });
check("a forged signature is refused", forged.status === 400, forged.body.error);
check("confirming before anything was sent is refused", (await call(`/quotes/${qs.body.quoteId}/confirm`, { id: 101, method: "POST" })).status === 409);

console.log("\n== Buy a tokenized stock ==");
check("buy needs Telegram auth", (await call("/buy/tslax")).status === 401);
const info = await call("/buy/tslax", { id: 101 });
check("stock info comes from CoinGecko", info.status === 200 && info.body.priceUsd > 0 && info.body.gtScore > 0 && !info.body.blockedReason, `$${info.body.priceUsd?.toFixed(2)}, safety ${Math.round(info.body.gtScore)}/100, liquidity $${Math.round(info.body.liquidityUsd).toLocaleString()}`);
check("the buy screen data includes market cap, buying vs selling and issuer controls from CoinGecko", info.body.marketCap > 0 && typeof info.body.pressureNote === "string" && info.body.issuer && "mintable" in info.body.issuer && info.body.top10Pct > 0, `mcap $${Math.round(info.body.marketCap / 1e6)}M, top10 ${info.body.top10Pct?.toFixed(0)}%, mintable ${info.body.issuer?.mintable}, freezable ${info.body.issuer?.freezable}; "${info.body.pressureNote}"`);
check("notice not yet accepted", info.body.acknowledged === false && info.body.notice.length >= 3);
check("a quote before accepting the notice is refused (428)", (await call("/buy/tslax/quote", { id: 101, method: "POST", body: { wallet: WALLET, inputMint: USDC, usd: 10 } })).status === 428);
check("accepting the notice works", (await call("/buy/ack", { id: 101, method: "POST", body: {} })).status === 200 && (await call("/buy/tslax", { id: 101 })).body.acknowledged === true);
check("the notice is per person", (await call("/buy/tslax", { id: 102 })).body.acknowledged === false);
check("unknown stock is a 404", (await call("/buy/zzzzx", { id: 101 })).status === 404);
const bt = await call(`/buy/tslax/tokens?wallet=${WALLET}&usd=10`, { id: 101 });
check("token list for $10", bt.status === 200 && bt.body.tokens.some((x: any) => x.best), `${bt.body.tokens?.length} tokens, ${bt.body.tokens?.filter((x: any) => !x.blockedReason).length} usable`);
check("$1 is too small (400)", (await call(`/buy/tslax/tokens?wallet=${WALLET}&usd=1`, { id: 101 })).status === 400);
check("$100,000 is too big (400)", (await call("/buy/tslax/quote", { id: 101, method: "POST", body: { wallet: WALLET, inputMint: USDC, usd: 100000 } })).status === 400);
const q = await call("/buy/tslax/quote", { id: 101, method: "POST", body: { wallet: WALLET, inputMint: SOL, usd: 25 } });
check("quote: $25 of Tesla paid with SOL", q.status === 200 && Number(q.body.minOut) > 0 && q.body.shortfallPct < 0.03, `get ~${(Number(q.body.expectOut) / 10 ** q.body.stock?.decimals).toFixed(5)} TSLAx, shortfall ${(q.body.shortfallPct * 100).toFixed(2)}%, impact ${(q.body.priceImpactPct * 100).toFixed(3)}%`);
check("quote expires in 60s", q.body.ttlSeconds === 60);
check("can't pay for the stock with the stock", (await call("/buy/tslax/quote", { id: 101, method: "POST", body: { wallet: WALLET, inputMint: (await listStocks()).find((s: any) => s.symbol.toLowerCase() === "tslax")!.address, usd: 10 } })).status === 422);
const thin = (await listStocks()).find((s: any) => (s.liquidity ?? 0) < 20000 && s.price);
if (thin) { const r = await call(`/buy/${thin.symbol.toLowerCase()}/quote`, { id: 101, method: "POST", body: { wallet: WALLET, inputMint: USDC, usd: 10 } }); const i = await call(`/buy/${thin.symbol.toLowerCase()}`, { id: 101 }); check(`thin stock ${thin.symbol} is blocked with a reason`, r.status === 422 && !!i.body.blockedReason, i.body.blockedReason); } else check("thin-liquidity stock present for the block test", false, "none found");
check("garbage transaction is refused", (await call(`/buy/orders/${q.body.orderId}/submit`, { id: 101, method: "POST", body: { signedTransaction: "A".repeat(200) } })).status === 400);
check("someone else can't submit my order", (await call(`/buy/orders/${q.body.orderId}/submit`, { id: 102, method: "POST", body: { signedTransaction: "A".repeat(200) } })).status === 404);
const btx = VersionedTransaction.deserialize(Buffer.from(q.body.transaction, "base64")); btx.signatures[0] = new Uint8Array(64).fill(9);
const bforged = await call(`/buy/orders/${q.body.orderId}/submit`, { id: 101, method: "POST", body: { signedTransaction: Buffer.from(btx.serialize()).toString("base64") } });
check("a forged signature is refused", bforged.status === 400, bforged.body.error);
check("confirming before sending is refused", (await call(`/buy/orders/${q.body.orderId}/confirm`, { id: 101, method: "POST" })).status === 409);
await db().query("update buy_orders set expires_at = now() - interval '1 minute' where id = $1", [q.body.orderId]);
check("an expired quote is refused (410)", (await call(`/buy/orders/${q.body.orderId}/submit`, { id: 101, method: "POST", body: { signedTransaction: Buffer.from(btx.serialize()).toString("base64") } })).status === 410);

const u = await call("/usage");
console.log(`\nCoinGecko requests made by this run: ${u.body.requests} on ${u.body.endpoints?.length} endpoints`);
console.log(`\n${pass} passed, ${fail} failed`);
await db().end(); process.exit(fail ? 1 : 0);
