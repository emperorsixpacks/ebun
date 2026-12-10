import { Connection, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";

export const RPC: string = import.meta.env.VITE_SOLANA_RPC ?? "https://api.devnet.solana.com";
export const CHAIN = "solana:devnet";

/** A harmless devnet transfer of 1 lamport to yourself. We only ask the wallet to SIGN it. */
export async function buildTestTx(payer: PublicKey): Promise<Transaction> {
  const { blockhash } = await new Connection(RPC, "confirmed").getLatestBlockhash();
  return new Transaction({ feePayer: payer, recentBlockhash: blockhash }).add(
    SystemProgram.transfer({ fromPubkey: payer, toPubkey: payer, lamports: 1 }),
  );
}

export const toBytes = (tx: Transaction) => tx.serialize({ requireAllSignatures: false, verifySignatures: false });
