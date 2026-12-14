import { inTelegram, tg } from "./tg";

const BASE: string = import.meta.env.VITE_API_URL ?? "http://localhost:8787";

export interface Slot { id: number; label: string; amount: number; status: "open" | "pending" | "paid" | "covered"; payerName: string | null; mine: boolean; claimable: boolean }
export interface Bill {
  ref: string; creatorName: string;
  /** Who gets the money. Not always the creator: a bill can pay out to any wallet. */
  recipient: { name: string; address?: string; wallet?: string; /** The whole address, for copying. */ full?: string; isCreator: boolean }; /** USD per 1 unit of the bill currency, from CoinGecko. null when unavailable. */ usdPerUnit: number | null; amount: number; currency: string; note: string;
  /** When the bill stops being payable, and whether that has passed. */ expiresAt: string | null; expired: boolean;
  status: "collecting" | "open" | "paid" | "cancelled"; mode: "equal" | "custom" | "join";
  slots: Slot[]; members: string[]; youPaid: boolean;
}
export interface Quote {
  quoteId: string; transaction: string; expiresAt: string; ttlSeconds: number;
  input: { mint: string; amount: string; decimals: number };
  usdcRequired: string; minOut: string; priceImpactPct: number; slippageBps: number;
  fx: { currency: string; usdPerUnit: number };
}

/**
 * Inside Telegram every request carries Telegram's signed initData, which the API verifies each time.
 * There is no login step and no token to expire. The app works only inside Telegram.
 */
function authHeader(): Record<string, string> {
  if (!inTelegram()) throw new Error("Open this bill from the Ebun bot in Telegram.");
  return { authorization: `tma ${tg()!.initData}` };
}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: init.method ?? "GET",
    headers: { ...(init.body ? { "content-type": "application/json" } : {}), ...authHeader() },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
  return body as T;
}

const ref = encodeURIComponent;
export const fetchBill = (billRef: string) => call<Bill>(`/bills/${ref(billRef)}`);
export const requestQuote = (billRef: string, wallet: string, inputMint: string, slotId: number) => call<Quote>(`/bills/${ref(billRef)}/quote`, { method: "POST", body: { wallet, inputMint, slotId } });
export const submitSigned = (quoteId: string, signedTransaction: string) => call<{ signature: string }>(`/quotes/${ref(quoteId)}/submit`, { method: "POST", body: { signedTransaction } });
export const confirmPayment = (quoteId: string) => call<{ status: "confirmed" | "pending" | "failed"; signature?: string }>(`/quotes/${ref(quoteId)}/confirm`, { method: "POST" });

export interface PayableToken {
  mint: string; symbol: string; name: string; logo?: string; decimals: number;
  balance: string; valueUsd: number; payAmount?: string; estImpactPct?: number;
  best?: boolean; blockedReason?: string; gtScore?: number | null;
}
export const fetchTokens = (billRef: string, wallet: string, slotId: number) =>
  call<{ tokens: PayableToken[] }>(`/bills/${ref(billRef)}/tokens?wallet=${encodeURIComponent(wallet)}&slot=${slotId}`).then((r) => r.tokens);

export interface StockInfo {
  symbol: string; name: string; image: string | null; mint: string;
  priceUsd: number | null; change24h: number | null; change7d: number | null; liquidityUsd: number | null; volume24hUsd: number | null;
  takeaway: string; gtScore: number | null; marketCap: number | null;
  pressure24h: { buys: number; sells: number; buyers: number; sellers: number } | null; pressureNote: string | null;
  top10Pct: number | null; issuer: { mintable: boolean | null; freezable: boolean | null };
  blockedReason?: string;
  min: number; max: number; acknowledged: boolean; notice: string[];
}
export interface BuyQuote {
  orderId: string; transaction: string; expiresAt: string; ttlSeconds: number;
  input: { mint: string; amount: string; decimals: number };
  stock: { symbol: string; name: string; mint: string; decimals: number; priceUsd: number };
  usd: number; expectOut: string; minOut: string; priceImpactPct: number; slippageBps: number; shortfallPct: number;
}
export const fetchStock = (symbol: string) => call<StockInfo>(`/buy/${ref(symbol)}`);
export const acceptNotice = () => call<{ ok: true }>("/buy/ack", { method: "POST", body: {} });
export const fetchBuyTokens = (symbol: string, wallet: string, usd: number) =>
  call<{ tokens: PayableToken[] }>(`/buy/${ref(symbol)}/tokens?wallet=${encodeURIComponent(wallet)}&usd=${usd}`).then((r) => r.tokens);
export const requestBuyQuote = (symbol: string, wallet: string, inputMint: string, usd: number) =>
  call<BuyQuote>(`/buy/${ref(symbol)}/quote`, { method: "POST", body: { wallet, inputMint, usd } });
export const submitBuySigned = (orderId: string, signedTransaction: string) => call<{ signature: string }>(`/buy/orders/${ref(orderId)}/submit`, { method: "POST", body: { signedTransaction } });
export const confirmBuyOrder = (orderId: string) => call<{ status: "confirmed" | "pending" | "failed"; signature?: string; received?: string }>(`/buy/orders/${ref(orderId)}/confirm`, { method: "POST" });
