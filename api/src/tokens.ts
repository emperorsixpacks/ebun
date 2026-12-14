import { PublicKey } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { pickSlot } from "./bills.js";
import { tokenSafety, tokensData, usdPerFiat } from "./coingecko.js";
import { env } from "./env.js";
import { HttpError } from "./errors.js";
import { initialInAmount } from "./pricing.js";
import { estimatedImpact, riskReason } from "./risk.js";
import { connection, parsePublicKey } from "./solana.js";

export const SOL_MINT = "So11111111111111111111111111111111111111112";
const FEE_RESERVE_LAMPORTS = 10_000_000n; // keep 0.01 SOL back for fees and account rent

export interface PayableToken {
  mint: string; symbol: string; name: string; logo?: string; decimals: number;
  balance: string;          // raw base units the wallet can spend
  valueUsd: number;
  payAmount?: string;       // raw base units we expect the payer to spend
  estImpactPct?: number;    // estimate; the quote has the real figure
  best?: boolean;
  blockedReason?: string;
  gtScore?: number | null;
}

/** Everything the wallet holds, merged by mint. SOL combines native balance (minus a fee reserve) and wrapped SOL. */
async function holdings(owner: PublicKey): Promise<Map<string, bigint>> {
  const c = connection();
  const [lamports, classic, token22] = await Promise.all([
    c.getBalance(owner),
    c.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID }),
    c.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_2022_PROGRAM_ID }),
  ]);
  const out = new Map<string, bigint>();
  const spendable = BigInt(lamports) > FEE_RESERVE_LAMPORTS ? BigInt(lamports) - FEE_RESERVE_LAMPORTS : 0n;
  if (spendable > 0n) out.set(SOL_MINT, spendable);
  for (const { account } of [...classic.value, ...token22.value]) {
    const info = (account.data as { parsed?: { info?: { mint: string; tokenAmount: { amount: string } } } }).parsed?.info;
    if (!info) continue;
    const amt = BigInt(info.tokenAmount.amount);
    if (amt > 0n) out.set(info.mint, (out.get(info.mint) ?? 0n) + amt);
  }
  return out;
}

/** The wallet's tokens that could pay this bill, cheapest first, with risky or unusable ones blocked and explained. */
export async function listPayableTokens(a: { billRef: string; wallet: string; payerId: number; slotId?: number }): Promise<PayableToken[]> {
  const { bill, slot } = await pickSlot(a.billRef, a.payerId, a.slotId);
  const fx = await usdPerFiat(bill.currency);
  return rankTokens({ wallet: a.wallet, requiredUsd: slot.amount * fx, headroom: 1.02, marginBps: env().SLIPPAGE_BPS + 50 });
}

/**
 * What a wallet can spend on something worth `requiredUsd`: every held token CoinGecko can price, checked for liquidity and safety,
 * with the best (lowest price impact) first and the unusable ones last, each with a reason.
 * `headroom` is how much more than the amount the wallet must hold; `marginBps` pads the suggested amount for slippage.
 */
export async function rankTokens(a: { wallet: string; requiredUsd: number; headroom: number; marginBps: number; exclude?: { mint: string; reason: string } }): Promise<PayableToken[]> {
  const e = env();
  const owner = parsePublicKey(a.wallet, "wallet");
  const requiredUsd = a.requiredUsd;
  const held = await holdings(owner);
  const mints = [...new Set([e.USDC_MINT, ...held.keys()])].slice(0, 60);
  const data = await tokensData(mints);
  const usdcUsd = data[e.USDC_MINT]?.priceUsd;
  if (!usdcUsd) throw new HttpError(502, "Prices are unavailable right now. Try again shortly.");

  const rows: PayableToken[] = [];
  for (const [mint, raw] of held) {
    const d = data[mint];
    if (!d) continue; // unpriced tokens (spam, dust) are simply not offered
    const valueUsd = (Number(raw) / 10 ** d.decimals) * d.priceUsd;
    const row: PayableToken = { mint, symbol: d.symbol, name: d.name, logo: d.logo, decimals: d.decimals, balance: raw.toString(), valueUsd };
    const needUsd = requiredUsd * a.headroom;
    if (a.exclude && mint === a.exclude.mint) {
      row.blockedReason = a.exclude.reason;
    } else if (valueUsd < needUsd) {
      row.blockedReason = `You hold about $${valueUsd.toFixed(2)} of it; you need about $${needUsd.toFixed(2)}.`;
    } else {
      row.payAmount = initialInAmount(BigInt(Math.ceil((requiredUsd / usdcUsd) * 1e6)), d.priceUsd, usdcUsd, d.decimals, a.marginBps).toString();
      row.estImpactPct = mint === e.USDC_MINT ? 0 : estimatedImpact(requiredUsd, d.reserveUsd) * 100;
    }
    rows.push(row);
  }

  // Safety checks for tokens that could otherwise pay. SOL and USDC are the known-good pair; the rest are checked against CoinGecko.
  const trusted = new Set([SOL_MINT, e.USDC_MINT]);
  const candidates = rows.filter((r) => !r.blockedReason && !trusted.has(r.mint)).sort((x, y) => data[y.mint]!.reserveUsd - data[x.mint]!.reserveUsd).slice(0, 8);
  const checked = new Set(candidates.map((r) => r.mint));
  const safety = await Promise.all(candidates.map((r) => tokenSafety(r.mint)));
  candidates.forEach((r, i) => {
    const s = safety[i]!;
    r.gtScore = s === "unverified" ? null : s.gtScore;
    r.blockedReason = riskReason({ reserveUsd: data[r.mint]!.reserveUsd, minReserveUsd: e.MIN_POOL_RESERVE_USD, safety: s, minGtScore: e.MIN_GT_SCORE });
  });
  for (const r of rows) {
    if (trusted.has(r.mint) || r.blockedReason || checked.has(r.mint)) continue;
    r.blockedReason = "We only check the 8 most liquid tokens in a wallet; this one wasn't checked.";
  }
  for (const r of rows) if (trusted.has(r.mint) && !r.blockedReason && data[r.mint]!.reserveUsd < e.MIN_POOL_RESERVE_USD) r.blockedReason = riskReason({ reserveUsd: data[r.mint]!.reserveUsd, minReserveUsd: e.MIN_POOL_RESERVE_USD, safety: { gtScore: null, honeypot: false }, minGtScore: 0 });

  const usable = rows.filter((r) => !r.blockedReason).sort((x, y) => (x.estImpactPct ?? 100) - (y.estImpactPct ?? 100));
  if (usable[0]) usable[0].best = true;
  return [...usable, ...rows.filter((r) => r.blockedReason).sort((x, y) => y.valueUsd - x.valueUsd)];
}
