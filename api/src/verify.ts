import nacl from "tweetnacl";
import { PublicKey, VersionedTransaction } from "@solana/web3.js";
import { HttpError } from "./errors.js";

/**
 * The Mini App is not trusted. Before broadcasting we require that what the wallet signed is exactly
 * the message we issued, that only the payer signs, and that the signature is valid.
 */
export function verifySignedTx(storedMessageB64: string, payerWallet: string, signedB64: string): { tx: VersionedTransaction; raw: Buffer } {
  let tx: VersionedTransaction;
  const raw = Buffer.from(signedB64, "base64");
  try { tx = VersionedTransaction.deserialize(raw); } catch { throw new HttpError(400, "That isn't a valid transaction."); }

  const message = Buffer.from(tx.message.serialize());
  if (!message.equals(Buffer.from(storedMessageB64, "base64"))) throw new HttpError(400, "The signed transaction doesn't match the quote.");
  if (tx.message.header.numRequiredSignatures !== 1) throw new HttpError(400, "Unexpected signers.");

  const payer = new PublicKey(payerWallet);
  if (!tx.message.staticAccountKeys[0]!.equals(payer)) throw new HttpError(400, "Wrong fee payer.");
  const sig = tx.signatures[0];
  if (!sig || !nacl.sign.detached.verify(message, sig, payer.toBytes())) throw new HttpError(400, "The wallet's signature is invalid.");
  return { tx, raw };
}
