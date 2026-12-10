import { useEffect, useMemo, useState } from "react";
import { useAppKit, useAppKitAccount, useAppKitProvider } from "@reown/appkit/react";
import { VersionedTransaction } from "@solana/web3.js";
import { confirmPayment, requestQuote, submitSigned, type Bill, type Quote } from "./api";
import { Amount, Badge, Button, Tear, TokenList, type TokenOption } from "./ui";

// Placeholder until the token picker reads the wallet's real holdings.
const OPTIONS: (TokenOption & { decimals: number })[] = [
  { mint: "So11111111111111111111111111111111111111112", symbol: "SOL", name: "Solana", pay: "", decimals: 9 },
  { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", name: "USD Coin", pay: "", decimals: 6 },
];

type Step = "idle" | "quoting" | "quoted" | "signing" | "sending" | "confirming" | "paid" | "failed";
type Signer = { signTransaction(tx: VersionedTransaction): Promise<VersionedTransaction> };

const b64ToBytes = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
const bytesToB64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const fmt = (raw: string, decimals: number) => (Number(raw) / 10 ** decimals).toLocaleString(undefined, { maximumFractionDigits: 6 });

export function PayPanel({ bill, session, onPaid }: { bill: Bill; session: string; onPaid: () => void }) {
  const { open } = useAppKit();
  const { address, isConnected } = useAppKitAccount();
  const { walletProvider } = useAppKitProvider<Signer>("solana");
  const [mint, setMint] = useState(OPTIONS[0]!.mint);
  const [quote, setQuote] = useState<Quote>();
  const [step, setStep] = useState<Step>("idle");
  const [error, setError] = useState<string>();
  const [now, setNow] = useState(Date.now());

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const secondsLeft = quote ? Math.max(0, Math.round((new Date(quote.expiresAt).getTime() - now) / 1000)) : 0;
  const expired = step === "quoted" && secondsLeft === 0;

  async function getQuote(m = mint) {
    if (!address) return;
    setError(undefined); setStep("quoting"); setQuote(undefined);
    try { setQuote(await requestQuote(bill.ref, session, address, m)); setStep("quoted"); }
    catch (e) { setError((e as Error).message); setStep("idle"); }
  }

  async function pay() {
    if (!quote) return;
    setError(undefined);
    try {
      setStep("signing");
      const signed = await walletProvider.signTransaction(VersionedTransaction.deserialize(b64ToBytes(quote.transaction)));
      setStep("sending");
      await submitSigned(quote.quoteId, session, bytesToB64(signed.serialize()));
      setStep("confirming");
      for (let i = 0; i < 3; i++) {
        const r = await confirmPayment(quote.quoteId, session);
        if (r.status === "confirmed") { setStep("paid"); onPaid(); return; }
        if (r.status === "failed") throw new Error("The payment didn't go through. You weren't charged for the swap; try again.");
      }
      throw new Error("Still waiting for the network. Check your wallet; if the payment went through this page will update.");
    } catch (e) { setError((e as Error).message); setStep("failed"); }
  }

  const tokens = useMemo<TokenOption[]>(() => OPTIONS.map((o) => ({ ...o, pay: quote && quote.input.mint === o.mint ? `${fmt(quote.input.amount, o.decimals)} ${o.symbol}` : "" })), [quote]);
  const option = OPTIONS.find((o) => o.mint === mint)!;
  const busy = ["quoting", "signing", "sending", "confirming"].includes(step);

  if (!isConnected) return <div className="dock"><Button onClick={() => open()}>Connect wallet</Button></div>;
  if (step === "paid") return <p><Badge kind="paid">Paid</Badge> <span className="soft small">The merchant has received their USDC.</span></p>;

  return (
    <>
      <h2>Pay with</h2>
      <TokenList tokens={tokens} selected={mint} onSelect={(m) => { setMint(m); setQuote(undefined); setStep("idle"); }} />
      {quote && (
        <section aria-label="Quote">
          <Tear left={secondsLeft / quote.ttlSeconds} seconds={secondsLeft} />
          <p className="small soft">You pay about <strong>{fmt(quote.input.amount, option.decimals)} {option.symbol}</strong>. The merchant receives at least <strong>{fmt(quote.usdcRequired, 6)} USDC</strong> directly in their wallet.</p>
        </section>
      )}
      {error && <p role="alert" style={{ color: "var(--signal)", fontWeight: 600 }}>{error}</p>}
      <div className="dock">
        {step === "quoted" && !expired
          ? <Button disabled={busy} onClick={pay}>Pay <Amount value={Number(fmt(quote!.input.amount, option.decimals).replace(/,/g, ""))} currency={option.symbol} /></Button>
          : <Button disabled={busy} onClick={() => getQuote()}>{busy ? { quoting: "Getting your price…", signing: "Approve in your wallet…", sending: "Sending…", confirming: "Confirming…" }[step as "quoting"] : expired || step === "failed" ? "Get a new price" : "Get price"}</Button>}
      </div>
    </>
  );
}
