import { inTelegram, tg } from "./tg";

const BASE: string = import.meta.env.VITE_API_URL ?? "http://localhost:8787";

export interface Bill { ref: string; amount: number; currency: string; note: string; status: "open" | "paid" | "cancelled" }
export interface Quote {
  quoteId: string; transaction: string; expiresAt: string; ttlSeconds: number;
  input: { mint: string; amount: string; decimals: number };
  usdcRequired: string; minOut: string; priceImpactPct: number;
  fx: { currency: string; usdPerUnit: number };
}

/** Browser fallback only: the session from the bot's one-time link. */
let browserSession: string | undefined;

/**
 * Inside Telegram every request carries Telegram's signed initData, which the API verifies each time.
 * There is no login step and no token to expire.
 */
function authHeader(): Record<string, string> {
  if (inTelegram()) return { authorization: `tma ${tg()!.initData}` };
  if (browserSession) return { authorization: `Bearer ${browserSession}` };
  throw new Error("Open this bill from the Ebun bot in Telegram.");
}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}, auth = true): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: init.method ?? "GET",
    headers: { ...(init.body ? { "content-type": "application/json" } : {}), ...(auth ? authHeader() : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
  return body as T;
}

export async function startBrowserSession(linkToken: string) {
  browserSession = (await call<{ token: string }>("/auth/link", { method: "POST", body: { token: linkToken } }, false)).token;
}

const ref = encodeURIComponent;
export const fetchBill = (billRef: string) => call<Bill>(`/bills/${ref(billRef)}`);
export const requestQuote = (billRef: string, wallet: string, inputMint: string) => call<Quote>(`/bills/${ref(billRef)}/quote`, { method: "POST", body: { wallet, inputMint } });
export const submitSigned = (quoteId: string, signedTransaction: string) => call<{ signature: string }>(`/quotes/${ref(quoteId)}/submit`, { method: "POST", body: { signedTransaction } });
export const confirmPayment = (quoteId: string) => call<{ status: "confirmed" | "pending" | "failed"; signature?: string }>(`/quotes/${ref(quoteId)}/confirm`, { method: "POST" });

export interface PayableToken {
  mint: string; symbol: string; name: string; logo?: string; decimals: number;
  balance: string; valueUsd: number; payAmount?: string; estImpactPct?: number;
  best?: boolean; blockedReason?: string; gtScore?: number | null;
}
export const fetchTokens = (billRef: string, wallet: string) =>
  call<{ tokens: PayableToken[] }>(`/bills/${ref(billRef)}/tokens?wallet=${encodeURIComponent(wallet)}`).then((r) => r.tokens);
