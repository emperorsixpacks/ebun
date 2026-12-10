import { Connection, PublicKey } from "@solana/web3.js";
import { env } from "./env.js";
import { HttpError } from "./errors.js";

let conn: Connection | undefined;
export const connection = () => (conn ??= new Connection(env().SOLANA_RPC_URL, "confirmed"));

export function parsePublicKey(value: string, what: string): PublicKey {
  try { return new PublicKey(value); } catch { throw new HttpError(400, `That ${what} isn't a valid Solana address.`); }
}
