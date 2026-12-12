import { useEffect, useMemo, useState } from "react";
import { useAppKit, useAppKitAccount, useAppKitProvider } from "@reown/appkit/react";
import { VersionedTransaction } from "@solana/web3.js";
import { confirmPayment, fetchTokens, requestQuote, submitSigned, type Bill, type PayableToken, type Quote } from "./api";
import { Badge, Button, Tear, TokenList, type TokenOption } from "./ui";

type Step = "idle" | "quoting" | "quoted" | "signing" | "sending" | "confirming" | "paid" | "failed";
type Signer = { signTransaction(tx: VersionedTransaction): Promise<VersionedTransaction> };

const b64ToBytes = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
const bytesToB64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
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

export function PayPanel({ bill, slotId, onPaid }: { bill: Bill; slotId: number; onPaid: () => void }) {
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
        if (r.status === "confirmed") { setStep("paid"); onPaid(); return; }
        if (r.status === "failed") throw new Error("The payment didn't go through. Try again.");
      }
      throw new Error("Still waiting for the network. Check your wallet; if the payment went through this page will update.");
    } catch (e) { setError((e as Error).message); setStep("failed"); }
  }

  const options = useMemo(() => (tokens ?? []).map((t) => toOption(t, quote)), [tokens, quote]);
  const chosen = tokens?.find((t) => t.mint === mint);
  const busy = ["quoting", "signing", "sending", "confirming"].includes(step);

  if (!isConnected) return <div className="dock"><Button onClick={() => open()}>Connect wallet</Button></div>;
  if (step === "paid") return <p><Badge kind="paid">Paid</Badge> <span className="soft small">The merchant has received their USDC.</span></p>;
  if (!tokens) return <p className="soft" role="status">Checking what your wallet can pay with…</p>;

  const usable = tokens.some((t) => !t.blockedReason);
  return (
    <>
      <h2>Pay with</h2>
      {tokens.length === 0
        ? <p className="soft">We couldn't find any tokens in this wallet that we can price.</p>
        : <TokenList tokens={options} selected={mint} onSelect={(m) => void getQuote(m)} />}
      {!usable && tokens.length > 0 && <p className="soft small">None of your tokens can pay this bill. Add funds or connect another wallet.</p>}
      {quote && chosen && (
        <section aria-label="Quote">
          <Tear left={secondsLeft / quote.ttlSeconds} seconds={secondsLeft} />
          <p className="small soft">You pay about <strong>{fmt(quote.input.amount, chosen.decimals)} {chosen.symbol}</strong>. The merchant receives at least <strong>{fmt(quote.usdcRequired, 6)} USDC</strong> directly in their wallet.</p>
        </section>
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
