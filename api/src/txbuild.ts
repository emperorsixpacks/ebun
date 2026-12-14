import {
  AddressLookupTableAccount, ComputeBudgetProgram, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction,
} from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import type { JupBuild, JupInstruction } from "./jupiter.js";

export const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export const toIx = (i: JupInstruction) =>
  new TransactionInstruction({
    programId: new PublicKey(i.programId),
    keys: i.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })),
    data: Buffer.from(i.data, "base64"),
  });

/** Ties the transaction to our quote so it can be found on-chain later. */
export const memoIx = (quoteId: string) => new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [], data: Buffer.from(`ebun:${quoteId}`) });

/** Idempotent: creates the merchant's USDC account if missing (the payer funds the rent), otherwise does nothing. */
export const ensureMerchantAta = (payer: PublicKey, ata: PublicKey, merchant: PublicKey, usdc: PublicKey) =>
  createAssociatedTokenAccountIdempotentInstruction(payer, ata, merchant, usdc);

/** Same, for any mint and token program (tokenized stocks are Token-2022 mints): creates `owner`'s account for `mint` if it is missing. */
export const ensureTokenAccount = (payer: PublicKey, ata: PublicKey, owner: PublicKey, mint: PublicKey, programId: PublicKey = TOKEN_PROGRAM_ID) =>
  createAssociatedTokenAccountIdempotentInstruction(payer, ata, owner, mint, programId);

/** Jupiter's documented order, with our account creation before the swap and our memo after it. */
export function swapInstructions(b: JupBuild, createAta: TransactionInstruction, memo: TransactionInstruction): TransactionInstruction[] {
  return [
    ...b.computeBudgetInstructions.map(toIx),
    createAta,
    ...b.setupInstructions.map(toIx),
    toIx(b.swapInstruction),
    memo,
    ...(b.cleanupInstruction ? [toIx(b.cleanupInstruction)] : []),
    ...b.otherInstructions.map(toIx),
  ];
}

export function lookupTables(b: JupBuild): AddressLookupTableAccount[] {
  return Object.entries(b.addressesByLookupTableAddress ?? {}).map(
    ([key, addrs]) => new AddressLookupTableAccount({
      key: new PublicKey(key),
      state: { deactivationSlot: BigInt("0xffffffffffffffff"), lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, addresses: addrs.map((a) => new PublicKey(a)) },
    }),
  );
}

/** Jupiter returns the blockhash as raw bytes. */
export const blockhashOf = (b: JupBuild) => new PublicKey(Uint8Array.from(b.blockhashWithMetadata.blockhash)).toBase58();

export function assemble(o: { payer: PublicKey; blockhash: string; cuLimit: number; instructions: TransactionInstruction[]; tables?: AddressLookupTableAccount[] }): VersionedTransaction {
  const message = new TransactionMessage({
    payerKey: o.payer,
    recentBlockhash: o.blockhash,
    instructions: [ComputeBudgetProgram.setComputeUnitLimit({ units: o.cuLimit }), ...o.instructions],
  }).compileToV0Message(o.tables ?? []);
  return new VersionedTransaction(message);
}
