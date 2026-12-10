// Run with `npm run check`. Verifies keys and services without touching the database or sending anything. Prints no secrets.
import { env } from "./env.js";
import { tokenInfo, tokenSafety, usdPerFiat } from "./coingecko.js";
import { jupBuild } from "./jupiter.js";
import { connection } from "./solana.js";

const SOL = "So11111111111111111111111111111111111111112";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

async function step(name: string, fn: () => Promise<string>) {
  try { console.log(`ok    ${name}: ${await fn()}`); }
  catch (e) { console.log(`FAIL  ${name}: ${(e as Error).message}`); process.exitCode = 1; }
}

const e = env();
console.log(`CoinGecko plan: ${e.COINGECKO_PLAN} | CoinGecko key set: ${!!e.COINGECKO_API_KEY} | Jupiter key set: ${!!e.JUPITER_API_KEY} | RPC: ${new URL(e.SOLANA_RPC_URL).host}\n`);

await step("CoinGecko FX (NGN)", async () => `1 NGN = $${(await usdPerFiat("NGN")).toFixed(6)}`);
await step("CoinGecko token price and pools", async () => {
  const t = await tokenInfo([SOL, e.USDC_MINT]);
  return `SOL $${t[SOL]?.priceUsd.toFixed(2)} (pools $${Math.round(t[SOL]?.reserveUsd ?? 0).toLocaleString()}), USDC $${t[e.USDC_MINT]?.priceUsd.toFixed(4)}`;
});
await step("CoinGecko token safety (BONK)", async () => {
  const s = await tokenSafety(BONK);
  return s === "unverified" ? "could not fetch" : `GT score ${s.gtScore?.toFixed(1)}, honeypot: ${s.honeypot}`;
});
await step("Jupiter route (0.01 SOL -> USDC)", async () => {
  const b = await jupBuild({ inputMint: SOL, outputMint: e.USDC_MINT, amount: 10_000_000n, taker: "5ZWj7a1f8tWkjBESHKgrLmXshuXxqeY9SYcfbshpAqPG", destinationTokenAccount: "FGETo8T8wMcN2wCjav8VK6eh3dLk63evNDPxzLSJra8B", slippageBps: e.SLIPPAGE_BPS });
  return `${Number(b.outAmount) / 1e6} USDC out, price impact ${b.priceImpactPct}`;
});
await step("Solana RPC", async () => `latest blockhash ${(await connection().getLatestBlockhash()).blockhash.slice(0, 8)}…`);
