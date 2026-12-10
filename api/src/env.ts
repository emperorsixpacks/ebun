import { z } from "zod";

const schema = z.object({
  SOLANA_RPC_URL: z.string().url().default("https://api.mainnet-beta.solana.com"),
  USDC_MINT: z.string().default("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"),
  COINGECKO_API_KEY: z.string().optional(),
  COINGECKO_PLAN: z.enum(["demo", "pro"]).default("demo"),
  JUPITER_API_KEY: z.string().optional(),
  JUPITER_URL: z.string().url().default("https://api.jup.ag/swap/v2"),
  BOT_TOKEN: z.string().optional(),
  QUOTE_TTL_SECONDS: z.coerce.number().int().positive().default(60),
  SLIPPAGE_BPS: z.coerce.number().int().min(1).max(500).default(50),
  MIN_POOL_RESERVE_USD: z.coerce.number().nonnegative().default(25_000),
  MIN_GT_SCORE: z.coerce.number().min(0).max(100).default(40),
  MAX_PRICE_IMPACT: z.coerce.number().positive().default(0.02),
});

export type Env = z.infer<typeof schema>;
let cached: Env | undefined;
/** Parsed lazily so importing the library never requires every variable. */
export const env = (): Env => (cached ??= schema.parse(process.env));
