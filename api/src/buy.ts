import { randomBytes } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { findStock, pressureSentence, stockProfile, type Pressure, type Stock } from "@ebun/stocks";
import { db } from "./db.js";
import { env } from "./env.js";
import { HttpError } from "./errors.js";
import { tokenInfo, tokenSafety } from "./coingecko.js";
import { jupBuild } from "./jupiter.js";
import { notifyTelegram } from "./notify.js";
import { buyCeiling, merchantUsdcDelta as balanceDelta, priceGap, shortfall } from "./pricing.js";
import { sizeComputeBudget } from "./quotes.js";
import { riskReason } from "./risk.js";
import { connection, parsePublicKey } from "./solana.js";
import { SOL_MINT, rankTokens, type PayableToken } from "./tokens.js";
import { assemble, blockhashOf, ensureTokenAccount, lookupTables, memoIx, swapInstructions } from "./txbuild.js";
import { verifySignedTx } from "./verify.js";

export const MIN_BUY_USD = 5;
export const MAX_BUY_USD = 500;
/** The most a swap may fall short of CoinGecko's price before we refuse to quote it. */
/** The two CoinGecko prices for a stock (coin price, onchain pool price) may differ by this much before we stop. */
export const MAX_PRICE_GAP = 0.02;
export const MAX_SHORTFALL = 0.03;

/** Shown before anyone's first purchase. The API refuses quotes until it is accepted. */
export const BUY_NOTICE = [
  "Tokenized stocks are tokens on Solana that track the price of a company's share. You hold the token in your own wallet. It is not the share itself.",
  "They may not be available to you: many of them are restricted in some countries, including the United States. Check that you are allowed to buy before you continue.",
  "Prices move, and you can lose money. Ebun shows data from CoinGecko and is not financial advice.",
  "Ebun never holds your money: the swap is signed in your wallet and the stock goes straight into it.",
];

export interface StockBuyInfo {
  symbol: string; name: string; image: string | null; mint: string;
  priceUsd: number | null; change24h: number | null; change7d: number | null; liquidityUsd: number | null; volume24hUsd: number | null;
  takeaway: string;
  /** CoinGecko's own safety data for the token, shown so the buyer can see what the check found. */
  gtScore: number | null;
  marketCap: number | null;
  /** Buying and selling in the main pool over 24 hours, and a sentence saying which dominated. */
  pressure24h: Pressure | null;
  pressureNote: string | null;
  /** Who holds it and who controls it, from CoinGecko's token info. null means CoinGecko doesn't know. */
  top10Pct: number | null;
  issuer: { mintable: boolean | null; freezable: boolean | null };
  /** Why this stock can't be bought right now, in plain words. Undefined means it can. */
  blockedReason?: string;
  min: number; max: number;
  acknowledged: boolean;
  notice: string[];
}

async function stockOrThrow(symbol: string): Promise<Stock> {
  const s = await findStock(symbol);
  if (!s) throw new HttpError(404, "We don't have that stock. Open the list in the bot to see what's available.");
  return s;
}

const hasAcknowledged = async (userId: number) => !!(await db().query("select 1 from users where telegram_id = $1 and buy_ack_at is not null", [userId])).rowCount;

/** Record that the person read and accepted the notice. */
export async function acknowledgeBuyNotice(userId: number): Promise<void> {
  await db().query("update users set buy_ack_at = coalesce(buy_ack_at, now()) where telegram_id = $1", [userId]);
}

/** What the buy screen shows: CoinGecko's numbers for the stock, and whether our checks let it be bought. */
export async function stockBuyInfo(symbol: string, userId: number): Promise<StockBuyInfo> {
  const e = env();
  const s = await stockOrThrow(symbol);
  const [safety, profile] = await Promise.all([tokenSafety(s.address), stockProfile(s).catch(() => undefined)]);
  const reason = riskReason({ reserveUsd: s.liquidity ?? 0, minReserveUsd: e.MIN_POOL_RESERVE_USD, safety, minGtScore: e.MIN_GT_SCORE });
  return {
    symbol: s.symbol, name: s.name, image: s.image, mint: s.address,
    priceUsd: s.price, change24h: s.change24h, change7d: s.change7d, liquidityUsd: s.liquidity, volume24hUsd: s.volume24h,
    takeaway: s.takeaway,
    gtScore: safety === "unverified" ? null : safety.gtScore,
    marketCap: s.marketCap,
    pressure24h: s.pressure24h, pressureNote: pressureSentence(s.pressure24h),
    top10Pct: profile?.top10Pct ?? null, issuer: { mintable: profile?.mintable ?? null, freezable: profile?.freezable ?? null },
    blockedReason: s.price === null ? "CoinGecko has no price for this stock right now." : reason,
    min: MIN_BUY_USD, max: buyCeiling(MAX_BUY_USD, s.liquidity),
    acknowledged: await hasAcknowledged(userId),
    notice: BUY_NOTICE,
  };
}

/** The wallet's tokens that could pay for `usd` of this stock, checked against CoinGecko for liquidity and safety. */
export async function buyTokens(a: { symbol: string; wallet: string; usd: number }): Promise<PayableToken[]> {
  const s = await stockOrThrow(a.symbol);
  const max = buyCeiling(MAX_BUY_USD, s.liquidity);
  if (!(a.usd >= MIN_BUY_USD && a.usd <= max)) throw new HttpError(400, `Buy between $${MIN_BUY_USD} and $${max} at a time.`);
  return rankTokens({ wallet: a.wallet, requiredUsd: a.usd, headroom: 1, marginBps: 0, exclude: { mint: s.address, reason: `That is the stock you're buying.` } });
}

export interface BuyQuote {
  orderId: string;
  transaction: string; // unsigned v0 transaction, base64
  expiresAt: string;
  ttlSeconds: number;
  input: { mint: string; amount: string; decimals: number };
  stock: { symbol: string; name: string; mint: string; decimals: number; priceUsd: number };
  usd: number;
  /** What the swap is expected to deliver, and the least it will accept, in the stock token's base units. */
  expectOut: string;
  minOut: string;
  priceImpactPct: number;
  slippageBps: number;
  /** How much less than CoinGecko's price implies the buyer gets (0.01 = 1%). */
  shortfallPct: number;
}

/** Which token program owns a mint, and its decimals. Tokenized stocks are Token-2022; most other tokens are classic. */
async function mintFacts(mint: PublicKey): Promise<{ programId: PublicKey; decimals: number }> {
  const acct = await connection().getParsedAccountInfo(mint);
  const info = (acct.value?.data as { parsed?: { info?: { decimals?: number } } } | undefined)?.parsed?.info;
  const owner = acct.value?.owner;
  if (info?.decimals === undefined || !owner || !(owner.equals(TOKEN_PROGRAM_ID) || owner.equals(TOKEN_2022_PROGRAM_ID))) throw new HttpError(422, "That doesn't look like a token mint.");
  return { programId: owner, decimals: info.decimals };
}

export async function issueBuyQuote(a: { userId: number; wallet: string; symbol: string; usd: number; inputMint: string }): Promise<BuyQuote> {
  const e = env();
  if (!(await hasAcknowledged(a.userId))) throw new HttpError(428, "Please read and accept the notice about tokenized stocks first.");
  const payer = parsePublicKey(a.wallet, "wallet");
  const inMint = parsePublicKey(a.inputMint, "token");
  const stock = await stockOrThrow(a.symbol);
  // At most 1% of what CoinGecko says the pool holds, so a purchase can't be a big part of the pool.
  const max = buyCeiling(MAX_BUY_USD, stock.liquidity);
  if (!(a.usd >= MIN_BUY_USD && a.usd <= max)) throw new HttpError(400, `Buy between $${MIN_BUY_USD} and $${max} at a time.`);
  const stockMint = new PublicKey(stock.address);
  if (inMint.equals(stockMint)) throw new HttpError(422, "That is the stock you're buying. Pay with a different token.");

  // CoinGecko: prices and liquidity for both tokens, then safety for the stock and for what the buyer pays with.
  const info = await tokenInfo([stockMint.toBase58(), inMint.toBase58()]);
  const stockInfo = info[stockMint.toBase58()], inInfo = info[inMint.toBase58()];
  if (!stockInfo) throw new HttpError(502, "CoinGecko has no price for this stock right now. Try again shortly.");
  if (!inInfo) throw new HttpError(422, "We can't find a reliable price for this token, so it can't be used to pay.");
  // CoinGecko's coin price and its onchain pool price must agree. If they don't, one of them is stale or the pool is off-market.
  if (stock.price !== null) {
    const gap = priceGap(stock.price, stockInfo.priceUsd);
    if (gap > MAX_PRICE_GAP) throw new HttpError(422, `CoinGecko's two prices for ${stock.symbol.toUpperCase()} differ by ${(gap * 100).toFixed(1)}% right now (${stock.price.toFixed(2)} and ${stockInfo.priceUsd.toFixed(2)}), so we didn't create a quote. Try again in a few minutes.`);
  }
  const trusted = (m: string) => m === SOL_MINT || m === e.USDC_MINT;
  const [stockSafety, inSafety] = await Promise.all([tokenSafety(stockMint.toBase58()), trusted(inMint.toBase58()) ? Promise.resolve({ gtScore: null, honeypot: false as const }) : tokenSafety(inMint.toBase58())]);
  const stockReason = riskReason({ reserveUsd: stockInfo.reserveUsd, minReserveUsd: e.MIN_POOL_RESERVE_USD, safety: stockSafety, minGtScore: e.MIN_GT_SCORE });
  if (stockReason) throw new HttpError(422, `${stock.name} can't be bought right now. ${stockReason}`);
  const inReason = riskReason({ reserveUsd: inInfo.reserveUsd, minReserveUsd: e.MIN_POOL_RESERVE_USD, safety: inSafety, minGtScore: e.MIN_GT_SCORE });
  if (inReason) throw new HttpError(422, `This token can't be used to pay. ${inReason}`);

  const [stockFacts, inFacts] = await Promise.all([mintFacts(stockMint), mintFacts(inMint)]);
  // We are spending an exact amount, so the amount is simply the dollar value in the paying token.
  const inAmount = BigInt(Math.ceil((a.usd / inInfo.priceUsd) * 10 ** inFacts.decimals));
  if (inAmount <= 0n) throw new HttpError(422, "Can't price this token.");

  const stockAta = getAssociatedTokenAddressSync(stockMint, payer, false, stockFacts.programId);
  const build = await jupBuild({ inputMint: inMint.toBase58(), outputMint: stockMint.toBase58(), amount: inAmount, taker: payer.toBase58(), destinationTokenAccount: stockAta.toBase58(), slippageBps: e.SLIPPAGE_BPS });
  const impact = Number(build.priceImpactPct);
  if (impact > e.MAX_PRICE_IMPACT) throw new HttpError(422, `Buying with this token would move the price by ${(impact * 100).toFixed(1)}%. Try a different token or a smaller amount.`);

  const expectOut = BigInt(build.outAmount), minOut = BigInt(build.otherAmountThreshold);
  if (minOut <= 0n) throw new HttpError(422, "No route for this token.");
  // The route must not be much worse than CoinGecko's price for the stock.
  const short = shortfall(a.usd, Number(expectOut), stockFacts.decimals, stockInfo.priceUsd);
  if (short > MAX_SHORTFALL) throw new HttpError(422, `The best route gives you ${(short * 100).toFixed(1)}% less ${stock.symbol.toUpperCase()} than CoinGecko's price suggests, so we didn't create a quote. Try again in a moment.`);

  const orderId = `b-${randomBytes(8).toString("base64url")}`;
  const instructions = swapInstructions(build, ensureTokenAccount(payer, stockAta, payer, stockMint, stockFacts.programId), memoIx(orderId));
  const tables = lookupTables(build);
  const blockhash = blockhashOf(build);
  const cu = await sizeComputeBudget(payer, blockhash, instructions, tables);
  const tx = assemble({ payer, blockhash, cuLimit: cu, instructions, tables });
  if (tx.serialize().length > 1232) throw new HttpError(422, "That route is too large for one transaction. Try another token.");

  const expiresAt = new Date(Date.now() + e.QUOTE_TTL_SECONDS * 1000);
  await db().query(
    `insert into buy_orders (id, user_id, symbol, stock_mint, wallet, input_mint, in_amount, usd_amount, expect_out, min_out, message_b64, expires_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [orderId, a.userId, stock.symbol.toLowerCase(), stockMint.toBase58(), payer.toBase58(), inMint.toBase58(), build.inAmount, a.usd, expectOut.toString(), minOut.toString(), Buffer.from(tx.message.serialize()).toString("base64"), expiresAt],
  );

  return {
    orderId, transaction: Buffer.from(tx.serialize()).toString("base64"), expiresAt: expiresAt.toISOString(), ttlSeconds: e.QUOTE_TTL_SECONDS,
    input: { mint: inMint.toBase58(), amount: build.inAmount, decimals: inFacts.decimals },
    stock: { symbol: stock.symbol, name: stock.name, mint: stockMint.toBase58(), decimals: stockFacts.decimals, priceUsd: stockInfo.priceUsd },
    usd: a.usd, expectOut: expectOut.toString(), minOut: minOut.toString(), priceImpactPct: impact, slippageBps: e.SLIPPAGE_BPS, shortfallPct: short,
  };
}

interface OrderRow {
  id: string; user_id: string; symbol: string; stock_mint: string; wallet: string; min_out: string; usd_amount: string;
  message_b64: string; expires_at: Date; signature: string | null; status: "issued" | "submitted" | "confirmed" | "failed";
}

async function loadOrder(id: string, userId: number): Promise<OrderRow> {
  const { rows } = await db().query<OrderRow>("select * from buy_orders where id = $1", [id]);
  const o = rows[0];
  if (!o || Number(o.user_id) !== userId) throw new HttpError(404, "Order not found.");
  return o;
}

/** Verify what the wallet signed is exactly what we quoted, enforce expiry, then broadcast once. */
export async function submitBuy(a: { orderId: string; userId: number; signedTransaction: string }): Promise<{ signature: string }> {
  const o = await loadOrder(a.orderId, a.userId);
  if (o.status !== "issued") throw new HttpError(409, "This quote was already used.");
  if (o.expires_at.getTime() < Date.now()) throw new HttpError(410, "This quote expired. Get a new one to continue.");
  const { raw } = verifySignedTx(o.message_b64, o.wallet, a.signedTransaction);
  const claimed = await db().query("update buy_orders set status = 'submitted' where id = $1 and status = 'issued' returning id", [o.id]);
  if (!claimed.rowCount) throw new HttpError(409, "This quote was already used.");
  try {
    const signature = await connection().sendRawTransaction(raw, { maxRetries: 3 });
    await db().query("update buy_orders set signature = $2 where id = $1", [o.id, signature]);
    return { signature };
  } catch (e) {
    await db().query("update buy_orders set status = 'failed' where id = $1", [o.id]);
    throw new HttpError(502, `The network rejected the purchase: ${(e as Error).message.slice(0, 160)}`);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Confirmed only when the chain shows the buyer's stock balance rose by at least the guaranteed minimum. */
export async function confirmBuy(a: { orderId: string; userId: number }): Promise<{ status: "confirmed" | "pending" | "failed"; signature?: string; received?: string }> {
  const o = await loadOrder(a.orderId, a.userId);
  if (o.status === "confirmed") return { status: "confirmed", signature: o.signature ?? undefined };
  if (!o.signature) throw new HttpError(409, "Nothing to confirm yet.");
  for (let i = 0; i < 16; i++) {
    const tx = await connection().getTransaction(o.signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (tx) {
      const got = tx.meta?.err ? 0n : balanceDelta(tx.meta, o.wallet, o.stock_mint);
      if (got < BigInt(o.min_out)) { await db().query("update buy_orders set status = 'failed' where id = $1", [o.id]); return { status: "failed" }; }
      await db().query("update buy_orders set status = 'confirmed' where id = $1", [o.id]);
      void notifyTelegram(a.userId, `Bought $${Number(o.usd_amount).toFixed(2)} of ${o.symbol.toUpperCase()}. It's in your wallet.\nhttps://solscan.io/tx/${o.signature}`);
      return { status: "confirmed", signature: o.signature, received: got.toString() };
    }
    await sleep(1500);
  }
  return { status: "pending", signature: o.signature };
}
