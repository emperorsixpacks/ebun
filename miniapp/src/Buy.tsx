import { useEffect, useMemo, useState } from "react";
import { useAppKit, useAppKitAccount, useAppKitProvider } from "@reown/appkit/react";
import { VersionedTransaction } from "@solana/web3.js";
import { acceptNotice, confirmBuyOrder, fetchBuyTokens, fetchStock, requestBuyQuote, submitBuySigned, type BuyQuote, type PayableToken, type StockInfo } from "./api";
import { tg } from "./tg";
import { SUPPORTED_WALLETS, walletConfigured } from "./wallet/appkit";
import { Attribution, Breakdown, Button, Logo, Receipt, Skeleton, Tear, Ticket, TokenList, type TokenOption } from "./ui";

type Signer = { signTransaction(tx: VersionedTransaction): Promise<VersionedTransaction> };
type Step = "idle" | "quoting" | "quoted" | "signing" | "sending" | "confirming" | "bought" | "failed";

const b64ToBytes = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
const bytesToB64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const units = (raw: string, decimals: number, max = 6) => (Number(raw) / 10 ** decimals).toLocaleString(undefined, { maximumFractionDigits: max });
const usd = (v: number | null) => (v === null ? "not available" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toFixed(2)}`);
const pct = (v: number | null) => (v === null ? "not available" : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`);
const yn = (v: boolean | null) => (v === null ? "not available" : v ? "yes" : "no");
const AMOUNTS = [10, 25, 50, 100];

interface Bought { signature?: string; paid: string; got: string; usd: number }

/** Opens from ?buy=<symbol>. Shows CoinGecko's numbers for the stock, the notice on first use, then the same wallet-and-quote flow as paying a bill. */
export function BuyScreen({ symbol }: { symbol: string }) {
  const [info, setInfo] = useState<StockInfo>();
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<Bought>();
  useEffect(() => { fetchStock(symbol).then(setInfo).catch((e: Error) => setError(e.message)); }, [symbol]);

  if (error) return <main className="screen"><div className="topbar"><Logo /></div><h1>Can't open this stock</h1><p className="soft">{error}</p></main>;
  if (!info) return <main className="screen"><div className="topbar"><Logo /></div><Skeleton rows={3} label="Loading the stock" /></main>;

  if (done) {
    return (
      <main className="screen">
        <div className="topbar"><Logo /></div>
        <Receipt
          title="Bought" name={info.name} note="" amount={done.usd} currency="USD"
          message={<>{info.name} is in your wallet.</>}
          rows={[{ label: "You paid", value: done.paid }, { label: "You received", value: `at least ${done.got} ${info.symbol.toUpperCase()}` }, { label: "Where", value: "your own wallet" }]}
          explorerUrl={done.signature ? `https://solscan.io/tx/${done.signature}` : undefined}
          onDone={() => tg()?.close()}
        />
        <Attribution />
      </main>
    );
  }

  return (
    <main className="screen">
      <div className="topbar"><Logo /></div>
      <Ticket>
        <p className="eyebrow">Buy {info.symbol.toUpperCase()}</p>
        <h1 style={{ margin: "4px 0" }}>{info.name}</h1>
        <p className="amount amount--hero">{usd(info.priceUsd)}</p>
        <p className="small soft">24h {pct(info.change24h)} · 7d {pct(info.change7d)} · pool liquidity {usd(info.liquidityUsd)}</p>
        <p>{info.takeaway}</p>
        {info.pressureNote && <p className="small">{info.pressureNote}.</p>}
        <p className="small soft">
          CoinGecko safety score {info.gtScore === null ? "not available" : `${Math.round(info.gtScore)}/100`}
          {info.top10Pct !== null && <> · top 10 wallets hold {info.top10Pct.toFixed(0)}%</>}
          {info.marketCap !== null && <> · market cap {usd(info.marketCap)}</>}
        </p>
        <p className="small soft">The issuer can create more of this token: {yn(info.issuer.mintable)}. It can freeze accounts: {yn(info.issuer.freezable)}.</p>
      </Ticket>

      {info.blockedReason ? <p role="alert" style={{ color: "var(--signal)", fontWeight: 600 }}>{info.blockedReason}</p>
        : !info.acknowledged ? <Notice info={info} onAccept={() => acceptNotice().then(() => setInfo({ ...info, acknowledged: true })).catch((e: Error) => setError(e.message))} />
        : walletConfigured ? <BuyPanel info={info} onBought={setDone} /> : <p className="small soft">Wallet connection isn't set up yet.</p>}
      <Attribution />
    </main>
  );
}

function Notice({ info, onAccept }: { info: StockInfo; onAccept: () => void }) {
  return (
    <>
      <h2>Before you buy</h2>
      <ul className="soft">{info.notice.map((n) => <li key={n} style={{ marginBottom: 8 }}>{n}</li>)}</ul>
      <div className="dock"><Button onClick={onAccept}>I understand, continue</Button></div>
    </>
  );
}

function BuyPanel({ info, onBought }: { info: StockInfo; onBought: (b: Bought) => void }) {
  const { open } = useAppKit();
  const { address, isConnected } = useAppKitAccount();
  const { walletProvider } = useAppKitProvider<Signer>("solana");
  // Only offer amounts within what this stock's pool can take (the API caps one purchase at 1% of CoinGecko's pool liquidity).
  const amounts = AMOUNTS.filter((a) => a >= info.min && a <= info.max);
  const [amount, setAmount] = useState(amounts[1] ?? amounts[0] ?? info.min);
  const [tokens, setTokens] = useState<PayableToken[]>();
  const [mint, setMint] = useState<string>();
  const [quote, setQuote] = useState<BuyQuote>();
  const [step, setStep] = useState<Step>("idle");
  const [error, setError] = useState<string>();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const secondsLeft = quote ? Math.max(0, Math.round((new Date(quote.expiresAt).getTime() - now) / 1000)) : 0;
  const expired = step === "quoted" && secondsLeft === 0;

  async function getQuote(m: string, usdAmount = amount) {
    if (!address) return;
    setMint(m); setError(undefined); setStep("quoting"); setQuote(undefined);
    try { setQuote(await requestBuyQuote(info.symbol, address, m, usdAmount)); setStep("quoted"); }
    catch (e) { setError((e as Error).message); setStep("idle"); }
  }

  // Whenever the wallet or the amount changes: read what the wallet can pay with, then price the best option.
  useEffect(() => {
    if (!address) { setTokens(undefined); return; }
    let cancelled = false;
    setError(undefined); setTokens(undefined); setQuote(undefined); setStep("idle");
    fetchBuyTokens(info.symbol, address, amount)
      .then((list) => { if (cancelled) return; setTokens(list); const best = list.find((t) => t.best); if (best) void getQuote(best.mint, amount); })
      .catch((e: Error) => { if (!cancelled) { setTokens([]); setError(e.message); } });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, amount, info.symbol]);

  async function buy() {
    if (!quote) return;
    setError(undefined);
    try {
      setStep("signing");
      const signed = await walletProvider.signTransaction(VersionedTransaction.deserialize(b64ToBytes(quote.transaction)));
      setStep("sending");
      await submitBuySigned(quote.orderId, bytesToB64(signed.serialize()));
      setStep("confirming");
      for (let i = 0; i < 3; i++) {
        const r = await confirmBuyOrder(quote.orderId);
        if (r.status === "confirmed") {
          setStep("bought");
          const token = tokens?.find((t) => t.mint === quote.input.mint);
          onBought({ signature: r.signature, usd: quote.usd, paid: `${units(quote.input.amount, token?.decimals ?? quote.input.decimals)} ${token?.symbol ?? ""}`.trim(), got: units(quote.minOut, quote.stock.decimals) });
          return;
        }
        if (r.status === "failed") throw new Error("The purchase didn't go through. Nothing was taken. Try again.");
      }
      throw new Error("Still waiting for the network. Check your wallet; if the purchase went through it will show there.");
    } catch (e) { setError((e as Error).message); setStep("failed"); }
  }

  const options = useMemo<TokenOption[]>(() => (tokens ?? []).map((t) => {
    const exact = quote && quote.input.mint === t.mint ? quote.input.amount : t.payAmount;
    return {
      mint: t.mint, symbol: t.symbol, name: t.name, logo: t.logo,
      pay: exact ? `${units(exact, t.decimals, t.decimals > 6 ? 6 : 4)} ${t.symbol}` : "",
      note: t.blockedReason ? undefined : `You hold ${units(t.balance, t.decimals, 4)}`,
      best: t.best, blockedReason: t.blockedReason,
    };
  }), [tokens, quote]);
  const chosen = tokens?.find((t) => t.mint === mint);
  const busy = ["quoting", "signing", "sending", "confirming"].includes(step);
  const usable = !!tokens?.some((t) => !t.blockedReason);

  const [steps, setSteps] = useState<string[]>([]);
  useEffect(() => {
    const f = (e: Event) => setSteps((all) => [...all.slice(-4), (e as CustomEvent<string>).detail]);
    window.addEventListener("wallet-step", f);
    return () => window.removeEventListener("wallet-step", f);
  }, []);

  return (
    <>
      <h2>How much?</h2>
      <div role="group" aria-label="Amount in US dollars" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {amounts.map((a) => (
          <Button key={a} variant={a === amount ? "primary" : "quiet"} disabled={busy} onClick={() => setAmount(a)}>${a}</Button>
        ))}
      </div>
      {info.max < 100 && <p className="small soft">The most you can buy at once is ${info.max}, about 1% of what this stock's pool holds.</p>}

      {!isConnected ? (
        <div className="dock">
          <Button onClick={() => open()}>Connect wallet</Button>
          <p className="small soft">Works with {SUPPORTED_WALLETS.join(", ")}. Phantom and Solflare can't connect from inside Telegram yet.</p>
          {steps.length > 0 && <p className="small soft">Steps: {steps.join(" › ")}</p>}
        </div>
      ) : !tokens ? <Skeleton rows={3} label="Checking what your wallet can pay with" /> : (
        <>
          <h2>Pay with</h2>
          {tokens.length === 0 ? <p className="soft">We couldn't find any tokens in this wallet that we can price.</p> : <TokenList tokens={options} selected={mint} onSelect={(m) => void getQuote(m)} />}
          {!usable && tokens.length > 0 && <p className="soft small">None of your tokens covers ${amount}. Pick a smaller amount or add funds.</p>}
          {quote && chosen && (
            <Ticket className="ticket--quote">
              <p className="eyebrow">Your price</p>
              <Tear left={secondsLeft / quote.ttlSeconds} seconds={secondsLeft} />
              <Breakdown rows={[
                { label: "You pay", value: `${units(quote.input.amount, chosen.decimals, 6)} ${chosen.symbol}`, hint: `about $${quote.usd}` },
                { label: "You get", value: `about ${units(quote.expectOut, quote.stock.decimals)} ${info.symbol.toUpperCase()}`, hint: "straight into your wallet" },
                { label: "At least", value: `${units(quote.minOut, quote.stock.decimals)} ${info.symbol.toUpperCase()}` },
                { label: "Against CoinGecko", value: quote.shortfallPct <= 0 ? "at or better than its price" : `${(quote.shortfallPct * 100).toFixed(2)}% under its price`, hint: `CoinGecko: $${quote.stock.priceUsd.toFixed(2)} per share-token` },
                { label: "Price impact", value: quote.priceImpactPct < 0.0005 ? "negligible" : `${(quote.priceImpactPct * 100).toFixed(2)}%` },
                { label: "Price protection", value: `${quote.slippageBps / 100}% max`, hint: "if the price moves more, the purchase is refused" },
                { label: "Network fee", value: "paid in SOL by you" },
              ]} />
            </Ticket>
          )}
          {error && <p role="alert" style={{ color: "var(--signal)", fontWeight: 600 }}>{error}</p>}
          <div className="dock">
            {step === "quoted" && !expired && chosen
              ? <Button disabled={busy} onClick={buy}>Buy ${quote!.usd} of {info.symbol.toUpperCase()}</Button>
              : <Button disabled={busy || !usable} onClick={() => mint ? void getQuote(mint) : undefined}>
                  {busy ? { quoting: "Getting your price…", signing: "Approve in your wallet…", sending: "Sending…", confirming: "Confirming…" }[step as "quoting"] : expired || step === "failed" ? "Get a fresh price" : "Get my price"}
                </Button>}
            <Button variant="quiet" onClick={() => open()}>Change wallet</Button>
          </div>
        </>
      )}
      {isConnected && error && !tokens && <p role="alert" style={{ color: "var(--signal)" }}>{error}</p>}
    </>
  );
}
