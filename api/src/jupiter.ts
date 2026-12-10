import { env } from "./env.js";
import { HttpError } from "./errors.js";

export interface JupInstruction {
  programId: string;
  accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[];
  data: string; // base64
}

export interface JupBuild {
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  priceImpactPct: string;
  computeBudgetInstructions: JupInstruction[];
  setupInstructions: JupInstruction[];
  swapInstruction: JupInstruction;
  cleanupInstruction: JupInstruction | null;
  otherInstructions: JupInstruction[];
  addressesByLookupTableAddress: Record<string, string[]> | null;
  blockhashWithMetadata: { blockhash: number[]; lastValidBlockHeight: number };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Jupiter Swap V2 /build: instructions for swapping `amount` of inputMint into USDC delivered to `destinationTokenAccount`. */
export async function jupBuild(p: { inputMint: string; outputMint: string; amount: bigint; taker: string; destinationTokenAccount: string; slippageBps: number }): Promise<JupBuild> {
  const e = env();
  const url = new URL(`${e.JUPITER_URL}/build`);
  url.search = new URLSearchParams({
    inputMint: p.inputMint, outputMint: p.outputMint, amount: p.amount.toString(), taker: p.taker,
    destinationTokenAccount: p.destinationTokenAccount, slippageBps: String(p.slippageBps),
  }).toString();
  const headers: Record<string, string> = e.JUPITER_API_KEY ? { "x-api-key": e.JUPITER_API_KEY } : {};

  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
    if (res.status === 429 && attempt < 2) { await sleep(1200); continue; } // keyless limit is 0.5 req/s
    const body = (await res.json().catch(() => ({}))) as JupBuild & { error?: string; message?: string };
    if (res.status === 429) throw new HttpError(503, "The swap service is busy. Try again in a moment.");
    if (!res.ok || !body.swapInstruction) throw new HttpError(422, `No swap route for this token${body.error || body.message ? `: ${body.error ?? body.message}` : "."}`);
    return body;
  }
}
