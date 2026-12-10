/** CoinGecko's per-token safety data (onchain token info). */
export interface Safety { gtScore: number | null; honeypot: boolean | "unknown" }

/** Tokens we never second-guess: SOL and the settlement coin. Everything else is checked. */
export type SafetyInput = Safety | "unverified";

/**
 * Why a token must not be used to pay, in words a payer understands. Undefined means it's fine.
 * Fails closed: if we couldn't check a token's safety, we don't let it through.
 */
export function riskReason(a: { reserveUsd: number; minReserveUsd: number; safety: SafetyInput; minGtScore: number }): string | undefined {
  if (a.reserveUsd < a.minReserveUsd)
    return `Its pools hold only about $${Math.round(a.reserveUsd).toLocaleString()}, too little to pay safely.`;
  if (a.safety === "unverified") return "We couldn't verify this token's safety, so we're not accepting it.";
  if (a.safety.honeypot === true) return "Looks like a honeypot: holders may not be able to sell it.";
  if (a.safety.gtScore !== null && a.safety.gtScore < a.minGtScore)
    return `CoinGecko rates this token ${Math.round(a.safety.gtScore)}/100 for safety, which is too low.`;
  return undefined;
}

/** Rough price impact of selling `orderUsd` into pools holding `reserveUsd` in total (constant-product: ~2 * order / reserve). Shown as an estimate; the real figure comes with the quote. */
export function estimatedImpact(orderUsd: number, reserveUsd: number): number {
  return reserveUsd > 0 ? Math.min(1, (2 * orderUsd) / reserveUsd) : 1;
}
