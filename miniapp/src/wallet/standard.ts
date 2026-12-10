import { getWallets } from "@wallet-standard/app";
import { PublicKey } from "@solana/web3.js";
import { CHAIN, buildTestTx, toBytes } from "./tx";

// Wallet Standard features are looked up by name; typed loosely on purpose (this is a probe, not product code).
type Feature = Record<string, (...a: any[]) => Promise<any>>;
type StdWallet = { name: string; features: Record<string, Feature> };

export function standardWallets(): StdWallet[] {
  return (getWallets().get() as unknown as StdWallet[]).filter(
    (w) => "standard:connect" in w.features && "solana:signTransaction" in w.features,
  );
}

/** Test 1: injected / Wallet Standard wallet. Works only if the webview exposes a wallet. */
export async function testStandard(log: (s: string) => void): Promise<string> {
  const wallets = standardWallets();
  log(`wallets found: ${wallets.map((w) => w.name).join(", ") || "none"}`);
  const w = wallets[0];
  if (!w) throw new Error("No injected Solana wallet in this webview");
  const { accounts } = await w.features["standard:connect"]!.connect!();
  const account = accounts[0];
  if (!account) throw new Error("Wallet returned no account");
  log(`connected ${w.name}: ${account.address}`);
  const tx = await buildTestTx(new PublicKey(account.address));
  const [out] = await w.features["solana:signTransaction"]!.signTransaction!({ account, transaction: await toBytes(tx), chain: CHAIN });
  return `signed ${out.signedTransaction.length} bytes with ${w.name}`;
}
