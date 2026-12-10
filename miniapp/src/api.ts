const BASE: string = import.meta.env.VITE_API_URL ?? "http://localhost:8787";

export interface Bill { ref: string; amount: number; currency: string; note: string; status: "open" | "paid" | "cancelled" }

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
  return body as T;
}

const post = (path: string, data: unknown) =>
  call<{ token: string }>(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });

export const loginWithTelegram = (initData: string) => post("/auth/telegram", { initData }).then((r) => r.token);
export const loginWithLink = (token: string) => post("/auth/link", { token }).then((r) => r.token);
export const fetchBill = (ref: string, session: string) => call<Bill>(`/bills/${encodeURIComponent(ref)}`, { headers: { authorization: `Bearer ${session}` } });

export interface Quote {
  quoteId: string; transaction: string; expiresAt: string; ttlSeconds: number;
  input: { mint: string; amount: string; decimals: number };
  usdcRequired: string; minOut: string; priceImpactPct: number;
  fx: { currency: string; usdPerUnit: number };
}
const authed = (session: string, body?: unknown): RequestInit => ({
  method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${session}` }, body: JSON.stringify(body ?? {}),
});
export const requestQuote = (ref: string, session: string, wallet: string, inputMint: string) =>
  call<Quote>(`/bills/${encodeURIComponent(ref)}/quote`, authed(session, { wallet, inputMint }));
export const submitSigned = (quoteId: string, session: string, signedTransaction: string) =>
  call<{ signature: string }>(`/quotes/${quoteId}/submit`, authed(session, { signedTransaction }));
export const confirmPayment = (quoteId: string, session: string) =>
  call<{ status: "confirmed" | "pending" | "failed"; signature?: string }>(`/quotes/${quoteId}/confirm`, authed(session));
