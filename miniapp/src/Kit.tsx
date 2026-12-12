import { useEffect, useState } from "react";
import { useAppKit } from "@reown/appkit/react";
import { walletConfigured } from "./wallet/appkit";
import { Amount, Attribution, Badge, Breakdown, Button, Logo, Receipt, Skeleton, Ticket, Tear, TokenList, type TokenOption } from "./ui";

const TOKENS: TokenOption[] = [
  { mint: "sol", symbol: "SOL", name: "Solana", pay: "0.0831 SOL", note: "Deep pool, 0.1% impact", best: true },
  { mint: "bonk", symbol: "BONK", name: "Bonk", pay: "1,204,331 BONK", note: "0.9% price impact" },
  { mint: "scam", symbol: "RUG", name: "Moonrug", pay: "—", blockedReason: "Looks like a honeypot: sells are failing for other holders." },
  { mint: "thin", symbol: "THN", name: "Thin", pay: "—", blockedReason: "Pool is too small to pay this bill without losing over 5%." },
];

/** Living style guide, served at /?kit */
/** Dev only: open the wallet modal to check its look. `?kit&wallet` opens it straight away. */
function WalletPreview() {
  const { open } = useAppKit();
  useEffect(() => { if (new URLSearchParams(location.search).has("wallet")) void open(); }, [open]);
  return <Button variant="quiet" onClick={() => void open()}>Open the wallet modal</Button>;
}

export function Kit() {
  const [sel, setSel] = useState("sol");
  // Dev only: /?kit&theme=dark previews dark mode.
  useEffect(() => { const th = new URLSearchParams(location.search).get("theme"); if (th) document.documentElement.dataset.theme = th; }, []);
  const [t, setT] = useState(60);
  useEffect(() => { const i = setInterval(() => setT((v) => (v <= 0 ? 60 : v - 1)), 1000); return () => clearInterval(i); }, []);
  return (
    <main className="screen">
      <div className="topbar"><Logo /></div>
      <h1>Design kit</h1>
      <Ticket>
        <p className="soft small">Lunch with the team</p>
        <Amount value={15000} currency="NGN" hero />
        <p className="soft">About 9.74 USDC to Andrew</p>
        <Tear left={t / 60} seconds={t} />
        <div className="ticket__rows">
          <div className="ticket__row"><span>You pay</span><strong>0.0831 SOL</strong></div>
          <div className="ticket__row"><span>Max slippage</span><strong>0.5%</strong></div>
        </div>
      </Ticket>
      <Ticket className="ticket--quote">
        <p className="eyebrow">Your price</p>
        <Tear left={t / 60} seconds={t} />
        <Breakdown rows={[
          { label: "You pay", value: "0.0831 SOL" },
          { label: "Andrew receives", value: "at least 10.34 USDC", hint: "straight to their wallet" },
          { label: "Your bill", value: "15,000 NGN", hint: "1 USD = 1,450 NGN (CoinGecko)" },
          { label: "Price impact", value: "negligible" },
          { label: "Price protection", value: "0.5% max", hint: "if the price moves more, the payment is refused" },
          { label: "Network fee", value: "paid in SOL by you" },
        ]} />
      </Ticket>
      <h2>Receipt</h2>
      <Receipt name="Andrew" note="lunch" amount={15000} currency="NGN"
        rows={[{ label: "You paid", value: "0.0831 SOL" }, { label: "Andrew received", value: "at least 10.34 USDC" }, { label: "When", value: "12 Dec 2026, 11:42 PM" }, { label: "Receipt", value: "#aB3xYz_q" }]}
        explorerUrl="https://solscan.io" onDone={() => undefined} />
      <h2>Loading</h2>
      <Skeleton rows={2} label="Loading" />
      <h2>Pay with</h2>
      <TokenList tokens={TOKENS} selected={sel} onSelect={setSel} />
      <p><Badge kind="paid">Paid</Badge></p>
      <div className="dock">
        <Button>Pay 0.0831 SOL</Button>
        <Button variant="quiet">Choose another token</Button>
        {walletConfigured && <WalletPreview />}
        <Button variant="danger" disabled>Cancel bill</Button>
        <Attribution />
      </div>
    </main>
  );
}
