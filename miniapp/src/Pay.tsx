import { useEffect, useMemo, useState } from "react";
import { useAppKit, useAppKitAccount, useAppKitProvider } from "@reown/appkit/react";
import { VersionedTransaction } from "@solana/web3.js";
import { confirmPayment, fetchTokens, requestQuote, submitSigned, type Bill, type PayableToken, type Quote } from "./api";
import { SUPPORTED_WALLETS } from "./wallet/appkit";
import { Breakdown, Button, Skeleton, Tear, Ticket, TokenList, type TokenOption } from "./ui";

type Step = "idle" | "quoting" | "quoted" | "signing" | "sending" | "confirming" | "paid" | "failed";
type Signer = { signTransaction(tx: VersionedTransaction): Promise<VersionedTransaction> };

const b64ToBytes = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
const bytesToB64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
export interface ReceiptData { signature?: string; paidWith: string; usdc: string; at: Date }

const fmt = (raw: string, decimals: number) => (Number(raw) / 10 ** decimals).toLocaleString(undefined, { maximumFractionDigits: decimals > 6 ? 6 : 4 });

function toOption(t: PayableToken, quote?: Quote): TokenOption {
  const exact = quote && quote.input.mint === t.mint ? quote.input.amount : t.payAmount;
  const impact = t.estImpactPct === undefined ? "" : t.estImpactPct < 0.1 ? " · negligible price impact" : ` · about ${t.estImpactPct.toFixed(1)}% price impact`;
  return {
    mint: t.mint, symbol: t.symbol, name: t.name, logo: t.logo,
    pay: exact ? `${fmt(exact, t.decimals)} ${t.symbol}` : "",
    note: t.blockedReason ? undefined : `You hold ${fmt(t.balance, t.decimals)}${impact}`,
    best: t.best, blockedReason: t.blockedReason,
  };
}

export function PayPanel({ bill, slotId, amount, name, onPaid }: { bill: Bill; slotId: number; amount: number; name: string; onPaid: (r: ReceiptData) => void }) {
  const { open } = useAppKit();
  const { address, isConnected } = useAppKitAccount();
  const { walletProvider } = useAppKitProvider<Signer>("solana");
  const [tokens, setTokens] = useState<PayableToken[]>();
  const [mint, setMint] = useState<string>();
  const [quote, setQuote] = useState<Quote>();
  const [step, setStep] = useState<Step>("idle");
  const [error, setError] = useState<string>();
  const [now, setNow] = useState(Date.now());

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const secondsLeft = quote ? Math.max(0, Math.round((new Date(quote.expiresAt).getTime() - now) / 1000)) : 0;
  const expired = step === "quoted" && secondsLeft === 0;

  async function getQuote(m: string) {
    if (!address) return;
    setMint(m); setError(undefined); setStep("quoting"); setQuote(undefined);
    try { setQuote(await requestQuote(bill.ref, address, m, slotId)); setStep("quoted"); }
    catch (e) { setError((e as Error).message); setStep("idle"); }
  }

  // When a wallet connects: read what it holds, then price the cheapest usable token right away.
  useEffect(() => {
    if (!address) { setTokens(undefined); return; }
    let cancelled = false;
    setError(undefined); setTokens(undefined); setQuote(undefined); setStep("idle");
    fetchTokens(bill.ref, address, slotId)
      .then((list) => { if (cancelled) return; setTokens(list); const best = list.find((t) => t.best); if (best) void getQuote(best.mint); })
      .catch((e: Error) => { if (!cancelled) { setTokens([]); setError(e.message); } });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, bill.ref, slotId]);

  async function pay() {
    if (!quote) return;
    setError(undefined);
    try {
      setStep("signing");
      const signed = await walletProvider.signTransaction(VersionedTransaction.deserialize(b64ToBytes(quote.transaction)));
      setStep("sending");
      await submitSigned(quote.quoteId, bytesToB64(signed.serialize()));
      setStep("confirming");
      for (let i = 0; i < 3; i++) {
        const r = await confirmPayment(quote.quoteId);
        if (r.status === "confirmed") {
          setStep("paid");
          const token = tokens?.find((t) => t.mint === quote.input.mint);
          onPaid({ signature: r.signature, at: new Date(), usdc: fmt(quote.usdcRequired, 6), paidWith: `${fmt(quote.input.amount, token?.decimals ?? quote.input.decimals)} ${token?.symbol ?? ""}`.trim() });
          return;
        }
        if (r.status === "failed") throw new Error("The payment didn't go through. Try again.");
      }
      throw new Error("Still waiting for the network. Check your wallet; if the payment went through this page will update.");
    } catch (e) { setError((e as Error).message); setStep("failed"); }
  }

  const options = useMemo(() => (tokens ?? []).map((t) => toOption(t, quote)), [tokens, quote]);
  const chosen = tokens?.find((t) => t.mint === mint);
  const busy = ["quoting", "signing", "sending", "confirming"].includes(step);

  const [steps, setSteps] = useState<string[]>([]);
  useEffect(() => {
    const f = (e: Event) => setSteps((all) => [...all.slice(-4), (e as CustomEvent<string>).detail]);
    window.addEventListener("wallet-step", f);
    return () => window.removeEventListener("wallet-step", f);
  }, []);

  if (!isConnected) {
    return (
      <div className="dock">
        <Button onClick={() => open()}>Connect wallet</Button>
        <p className="small soft">Works with {SUPPORTED_WALLETS.join(", ")}. Phantom and Solflare can't connect from inside Telegram yet.</p>
        {steps.length > 0 && <p className="small soft">Steps: {steps.join(" › ")}</p>}
      </div>
    );
  }
  if (step === "paid") return null; // the receipt takes over the screen
  if (!tokens) return <Skeleton rows={3} label="Checking what your wallet can pay with" />;

  const usable = tokens.some((t) => !t.blockedReason);
  return (
    <>
      <h2>Pay with</h2>
      {tokens.length === 0
        ? <p className="soft">We couldn't find any tokens in this wallet that we can price.</p>
        : <TokenList tokens={options} selected={mint} onSelect={(m) => void getQuote(m)} />}
      {!usable && tokens.length > 0 && <p className="soft small">None of your tokens can pay this bill. Add funds or connect another wallet.</p>}
      {quote && chosen && (
        <Ticket className="ticket--quote">
          <p className="eyebrow">Your price</p>
          <Tear left={secondsLeft / quote.ttlSeconds} seconds={secondsLeft} />
          <Breakdown rows={[
            { label: "You pay", value: `${fmt(quote.input.amount, chosen.decimals)} ${chosen.symbol}` },
            { label: `${name} receives`, value: `at least ${fmt(quote.usdcRequired, 6)} USDC`, hint: "straight to their wallet" },
            { label: "Your bill", value: `${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${bill.currency}`, hint: bill.currency === "USD" ? undefined : `1 USD = ${(1 / quote.fx.usdPerUnit).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${bill.currency} (CoinGecko)` },
            { label: "Price impact", value: quote.priceImpactPct < 0.0005 ? "negligible" : `${(quote.priceImpactPct * 100).toFixed(2)}%` },
            { label: "Price protection", value: quote.slippageBps ? `${quote.slippageBps / 100}% max` : "no swap needed", hint: quote.slippageBps ? "if the price moves more, the payment is refused" : undefined },
            { label: "Network fee", value: "paid in SOL by you" },
          ]} />
        </Ticket>
      )}
      {error && <p role="alert" style={{ color: "var(--signal)", fontWeight: 600 }}>{error}</p>}
      <div className="dock">
        {step === "quoted" && !expired && chosen
          ? <Button disabled={busy} onClick={pay}>Pay {fmt(quote!.input.amount, chosen.decimals)} {chosen.symbol}</Button>
          : <Button disabled={busy || !usable} onClick={() => mint ? void getQuote(mint) : undefined}>
              {busy ? { quoting: "Getting your price…", signing: "Approve in your wallet…", sending: "Sending…", confirming: "Confirming…" }[step as "quoting"] : expired || step === "failed" ? "Get a new price" : "Get price"}
            </Button>}
        <Button variant="quiet" onClick={() => open()}>Change wallet</Button>
      </div>
    </>
  );
}
