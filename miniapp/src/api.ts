import { inTelegram, tg } from "./tg";

const BASE: string = import.meta.env.VITE_API_URL ?? "http://localhost:8787";

export interface Slot { id: number; label: string; amount: number; status: "open" | "pending" | "paid" | "covered"; payerName: string | null; mine: boolean; claimable: boolean }
export interface Bill {
  ref: string; amount: number; currency: string; note: string;
  status: "collecting" | "open" | "paid" | "cancelled"; mode: "equal" | "custom" | "join";
  slots: Slot[]; members: string[]; youPaid: boolean;
}
export interface Quote {
  quoteId: string; transaction: string; expiresAt: string; ttlSeconds: number;
  input: { mint: string; amount: string; decimals: number };
  usdcRequired: string; minOut: string; priceImpactPct: number;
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

export interface NewBill {
  currency: string; note?: string; mode: "equal" | "custom" | "join";
  amount?: number; shares?: number; creatorIn?: boolean;
  allocations?: { name: string; amount: number; mine?: boolean }[];
}
export const createBill = (b: NewBill) => call<{ ref: string }>("/bills", { method: "POST", body: b });
export const fetchWalletSet = () => call<{ set: boolean }>("/me/wallet").then((r) => r.set);
