import { randomBytes } from "node:crypto";
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { createTransferCheckedInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { db } from "./db.js";
import { pickSlot } from "./bills.js";
import { env } from "./env.js";
import { HttpError } from "./errors.js";
import { tokenInfo, tokenSafety, tokensData, usdPerFiat } from "./coingecko.js";
import { jupBuild, type JupBuild } from "./jupiter.js";
import { riskReason } from "./risk.js";
import { SOL_MINT } from "./tokens.js";
import { USDC_DECIMALS, initialInAmount, nextInAmount, usdcRequired, withinTolerance } from "./pricing.js";
import { connection, parsePublicKey } from "./solana.js";
import { assemble, blockhashOf, ensureMerchantAta, lookupTables, memoIx, swapInstructions } from "./txbuild.js";

export interface Quote {
  quoteId: string;
  transaction: string; // unsigned v0 transaction, base64
  expiresAt: string;
  ttlSeconds: number;
  input: { mint: string; amount: string; decimals: number };
  usdcRequired: string;
  minOut: string;
  priceImpactPct: number;
  /** The most the price may move against the payer before the swap refuses to run. 0 for a plain USDC transfer. */
  slippageBps: number;
  fx: { currency: string; usdPerUnit: number };
}

/** Run the transaction through the RPC to size the compute budget, and refuse quotes that would fail on-chain. */
export async function sizeComputeBudget(payer: PublicKey, blockhash: string, instructions: TransactionInstruction[], tables: ReturnType<typeof lookupTables> = []) {
  const probe = assemble({ payer, blockhash, cuLimit: 1_400_000, instructions, tables });
  const sim = await connection().simulateTransaction(probe, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" });
  if (sim.value.err) {
    const logs = (sim.value.logs ?? []).join(" ");
    if (/insufficient/i.test(logs) || JSON.stringify(sim.value.err).includes("InsufficientFunds")) throw new HttpError(422, "Your wallet doesn't hold enough of this token (or enough SOL for fees).");
    throw new HttpError(422, "This payment would fail on-chain, so we didn't create a quote. Try another token.");
  }
  return Math.min(1_400_000, Math.ceil((sim.value.unitsConsumed ?? 400_000) * 1.2));
}

export async function issueQuote(a: { billRef: string; payerId: number; payerWallet: string; inputMint: string; slotId?: number }): Promise<Quote> {
  const e = env();
  const payer = parsePublicKey(a.payerWallet, "wallet");
  const inMint = parsePublicKey(a.inputMint, "token");

  const { bill, slot } = await pickSlot(a.billRef, a.payerId, a.slotId);
  if (!bill.merchantWallet) throw new HttpError(409, "The merchant hasn't set a payout wallet yet.");

  const usdc = new PublicKey(e.USDC_MINT);
  const merchant = new PublicKey(bill.merchantWallet);
  const merchantAta = getAssociatedTokenAddressSync(usdc, merchant, true);
  const direct = inMint.equals(usdc);

  const [fx, info] = await Promise.all([usdPerFiat(bill.currency), tokenInfo(direct ? [usdc.toBase58()] : [usdc.toBase58(), inMint.toBase58()])]);
  const usdcUsd = info[usdc.toBase58()]?.priceUsd;
  if (!usdcUsd) throw new HttpError(502, "Prices are unavailable right now. Try again shortly.");
  const required = usdcRequired(slot.amount, fx, usdcUsd);

  const quoteId = randomBytes(9).toString("base64url");
  const createAta = ensureMerchantAta(payer, merchantAta, merchant, usdc);
  const memo = memoIx(quoteId);

  let instructions: TransactionInstruction[];
  let tables: ReturnType<typeof lookupTables> = [];
  let blockhash: string;
  let inAmount: bigint, minOut: bigint, decimals: number, impact = 0;

  if (direct) {
    // Paying in USDC: a plain transfer, no swap.
    const payerAta = getAssociatedTokenAddressSync(usdc, payer);
    instructions = [createAta, createTransferCheckedInstruction(payerAta, usdc, merchantAta, payer, required, USDC_DECIMALS), memo];
    blockhash = (await connection().getLatestBlockhash("confirmed")).blockhash;
    inAmount = minOut = required; decimals = USDC_DECIMALS;
  } else {
    const token = info[inMint.toBase58()];
    if (!token) throw new HttpError(422, "We can't find a reliable price for this token, so it can't be used to pay.");
    // Never trust the Mini App's choice of token: re-check liquidity and safety here.
    const safety = inMint.toBase58() === SOL_MINT ? { gtScore: null, honeypot: false as const } : await tokenSafety(inMint.toBase58());
    const reason = riskReason({ reserveUsd: token.reserveUsd, minReserveUsd: e.MIN_POOL_RESERVE_USD, safety, minGtScore: e.MIN_GT_SCORE });
    if (reason) throw new HttpError(422, `This token can't be used to pay. ${reason}`);

    const mintAcct = await connection().getParsedAccountInfo(inMint);
    const parsed = (mintAcct.value?.data as { parsed?: { info?: { decimals?: number } } } | undefined)?.parsed;
    if (parsed?.info?.decimals === undefined) throw new HttpError(422, "That doesn't look like a token mint.");
    decimals = parsed.info.decimals;

    let amount = initialInAmount(required, token.priceUsd, usdcUsd, decimals, e.SLIPPAGE_BPS + 50);
    let build: JupBuild | undefined;
    for (let i = 0; i < 3 && !build; i++) {
      const b = await jupBuild({ inputMint: inMint.toBase58(), outputMint: usdc.toBase58(), amount, taker: payer.toBase58(), destinationTokenAccount: merchantAta.toBase58(), slippageBps: e.SLIPPAGE_BPS });
      const out = BigInt(b.otherAmountThreshold);
      if (withinTolerance(out, required)) { build = b; minOut = out; } else amount = nextInAmount(amount, out, required);
    }
    if (!build) throw new HttpError(503, "The price is moving too fast to lock a quote. Try again.");
    impact = Number(build.priceImpactPct);
    if (impact > e.MAX_PRICE_IMPACT) throw new HttpError(422, `Paying with this token would move its price by ${(impact * 100).toFixed(1)}%. Pick a token with deeper liquidity.`);

    instructions = swapInstructions(build, createAta, memo);
    tables = lookupTables(build);
    blockhash = blockhashOf(build);
    inAmount = BigInt(build.inAmount);
    minOut = BigInt(build.otherAmountThreshold);
  }

  // Keep what they paid with, so the payment can be listed and searched later. A missing symbol never blocks a payment.
  const symbol = direct ? "USDC" : inMint.toBase58() === SOL_MINT ? "SOL" : (await tokensData([inMint.toBase58()]).catch(() => ({} as Record<string, { symbol?: string }>)))[inMint.toBase58()]?.symbol ?? null;

  const cu = await sizeComputeBudget(payer, blockhash, instructions, tables);
  const tx = assemble({ payer, blockhash, cuLimit: cu, instructions, tables });
  if (tx.serialize().length > 1232) throw new HttpError(422, "That route is too large for one transaction. Try another token.");

  const expiresAt = new Date(Date.now() + e.QUOTE_TTL_SECONDS * 1000);
  await db().query(
    `insert into quotes (id, slot_id, bill_ref, payer_id, payer_wallet, input_mint, in_amount, usdc_required, min_out, merchant_wallet, message_b64, expires_at, input_symbol, input_decimals)
     values ($1,$12,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$13,$14)`,
    [quoteId, bill.ref, a.payerId, payer.toBase58(), inMint.toBase58(), inAmount.toString(), required.toString(), minOut.toString(), merchant.toBase58(), Buffer.from(tx.message.serialize()).toString("base64"), expiresAt, slot.id, symbol, decimals],
  );

  return {
    quoteId, transaction: Buffer.from(tx.serialize()).toString("base64"), expiresAt: expiresAt.toISOString(), ttlSeconds: e.QUOTE_TTL_SECONDS,
    input: { mint: inMint.toBase58(), amount: inAmount.toString(), decimals }, usdcRequired: required.toString(), minOut: minOut.toString(),
    priceImpactPct: impact, slippageBps: direct ? 0 : e.SLIPPAGE_BPS, fx: { currency: bill.currency, usdPerUnit: fx },
  };
}

