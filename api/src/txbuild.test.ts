import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import nacl from "tweetnacl";
import { Keypair, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import type { JupBuild } from "./jupiter.js";
import { assemble, blockhashOf, ensureMerchantAta, lookupTables, memoIx, swapInstructions, MEMO_PROGRAM } from "./txbuild.js";
import { verifySignedTx } from "./verify.js";
import { HttpError } from "./errors.js";

// A real response from Jupiter /build (0.1 SOL -> USDC, output to another wallet's USDC account).
const USDC = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const payer = Keypair.generate();
// The fixture was fetched for taker FIXTURE_TAKER; point it at our test payer so the payer is the only signer.
const FIXTURE_TAKER = "5ZWj7a1f8tWkjBESHKgrLmXshuXxqeY9SYcfbshpAqPG";
const build = JSON.parse(readFileSync(new URL("./__fixtures__/jup-build.json", import.meta.url), "utf8").replaceAll(FIXTURE_TAKER, payer.publicKey.toBase58())) as JupBuild;
const merchant = new PublicKey("9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM");
const merchantAta = getAssociatedTokenAddressSync(USDC, merchant, true);

function issue() {
  const ixs = swapInstructions(build, ensureMerchantAta(payer.publicKey, merchantAta, merchant, USDC), memoIx("q123"));
  const tx = assemble({ payer: payer.publicKey, blockhash: blockhashOf(build), cuLimit: 400_000, instructions: ixs, tables: lookupTables(build) });
  return tx;
}

test("assembled transaction: payer pays fees, ATA created before swap, memo carries the quote id", () => {
  const tx = issue();
  assert.equal(tx.message.staticAccountKeys[0]!.toBase58(), payer.publicKey.toBase58());
  const keys = tx.message.getAccountKeys({ addressLookupTableAccounts: lookupTables(build) });
  const programs = tx.message.compiledInstructions.map((i) => keys.get(i.programIdIndex)!.toBase58());
  const ataIdx = programs.findIndex((p, n) => p === "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL" && tx.message.compiledInstructions[n]!.accountKeyIndexes.some((k) => keys.get(k)!.equals(merchantAta)));
  const swapIdx = programs.indexOf("JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4");
  assert.ok(ataIdx >= 0, "creates merchant ATA");
  assert.ok(swapIdx > ataIdx, "ATA exists before swap");
  const memo = tx.message.compiledInstructions[programs.lastIndexOf(MEMO_PROGRAM.toBase58())]!;
  assert.equal(Buffer.from(memo.data).toString(), "ebun:q123");
  assert.ok(tx.serialize().length <= 1232, "fits in a packet");
});

test("verifySignedTx accepts exactly what was issued, signed by the payer", () => {
  const tx = issue();
  const stored = Buffer.from(tx.message.serialize()).toString("base64");
  tx.sign([payer]);
  const { raw } = verifySignedTx(stored, payer.publicKey.toBase58(), Buffer.from(tx.serialize()).toString("base64"));
  assert.ok(raw.length > 0);
});

test("verifySignedTx rejects a different message, wrong signer and bad signature", () => {
  const issued = issue();
  const stored = Buffer.from(issued.message.serialize()).toString("base64");

  const other = assemble({ payer: payer.publicKey, blockhash: blockhashOf(build), cuLimit: 401_000, instructions: swapInstructions(build, ensureMerchantAta(payer.publicKey, merchantAta, merchant, USDC), memoIx("q123")), tables: lookupTables(build) });
  other.sign([payer]);
  assert.throws(() => verifySignedTx(stored, payer.publicKey.toBase58(), Buffer.from(other.serialize()).toString("base64")), HttpError);

  const stranger = Keypair.generate();
  assert.throws(() => verifySignedTx(stored, stranger.publicKey.toBase58(), Buffer.from((issued.sign([payer]), issued.serialize())).toString("base64")), HttpError);

  const forged = issue();
  forged.signatures[0] = nacl.randomBytes(64);
  assert.throws(() => verifySignedTx(stored, payer.publicKey.toBase58(), Buffer.from(forged.serialize()).toString("base64")), /signature is invalid/);
});
