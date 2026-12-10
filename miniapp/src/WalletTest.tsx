import { useEffect, useState } from "react";
import { useAppKit, useAppKitAccount, useAppKitProvider, useDisconnect } from "@reown/appkit/react";
import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import { Button } from "./ui";
import { inTelegram, tg } from "./tg";
import { buildTestTx } from "./wallet/tx";
import { walletConfigured } from "./wallet/appkit";

interface SolanaProvider { signTransaction(tx: Transaction): Promise<Transaction> }
type Result = { ok: boolean; msg: string } | undefined;

function Section({ title, hint, children, result }: { title: string; hint: string; children: React.ReactNode; result?: Result }) {
  return (
    <section style={{ display: "grid", gap: "var(--s2)" }}>
      <h2>{title}</h2>
      <p className="soft small">{hint}</p>
      {children}
      {result && <p role="status" className="small" style={{ color: result.ok ? "var(--mint)" : "var(--signal)", fontWeight: 600 }}>{result.ok ? "Works: " : "Failed: "}{result.msg}</p>}
    </section>
  );
}

function Setup() {
  return (
    <main className="screen">
      <h1>Wallet test</h1>
      <p>WalletConnect needs a project id. Create one at dashboard.reown.com, add it to the repo-root <code>.env</code> as <code>VITE_WC_PROJECT_ID</code>, then restart the Mini App.</p>
      <p className="soft small">For localhost only, Reown's docs list a public test id: b56e18d47c72ab683b10814fe9495694. Use your own for anything else.</p>
    </main>
  );
}

/** Day 1: can WalletConnect connect and sign from a Telegram Mini App on a real phone? Open at /?test */
function Test() {
  const { open } = useAppKit();
  const { address, isConnected } = useAppKitAccount();
  const { walletProvider } = useAppKitProvider<SolanaProvider>("solana");
  const { disconnect } = useDisconnect();
  const [res, setRes] = useState<Record<string, Result>>({});
  const set = (k: string, r: Result) => setRes((p) => ({ ...p, [k]: r }));

  useEffect(() => { tg()?.ready(); tg()?.expand(); }, []);
  useEffect(() => { if (isConnected && address) set("connect", { ok: true, msg: `connected ${address.slice(0, 4)}…${address.slice(-4)}` }); }, [isConnected, address]);

  async function sign() {
    try {
      if (!walletProvider || !address) throw new Error("Connect a wallet first");
      const signed = await walletProvider.signTransaction(await buildTestTx(new PublicKey(address)));
      const ok = signed.signatures.some((s) => s.signature);
      set("sign", ok ? { ok, msg: "wallet returned a signed transaction" } : { ok, msg: "wallet returned no signature" });
    } catch (e) { set("sign", { ok: false, msg: (e as Error).message }); }
  }

  return (
    <main className="screen">
      <h1>Wallet test</h1>
      <p className="soft">WalletConnect on Solana devnet. Signing asks for a 1-lamport self-transfer. Nothing is sent.</p>

      <Section title="1. Connect" hint="Opens the WalletConnect modal. Pick your wallet app; it should open and return here." result={res.connect}>
        <Button onClick={() => open()}>{isConnected ? "Switch wallet" : "Connect wallet"}</Button>
        {isConnected && <Button variant="quiet" onClick={() => disconnect()}>Disconnect</Button>}
      </Section>

      <Section title="2. Sign" hint="Asks the wallet to sign a test transaction." result={res.sign}>
        <Button disabled={!isConnected} onClick={sign}>Sign test transaction</Button>
      </Section>

      <Section title="3. Default browser" hint="Opens this page in your phone's browser, in case the in-app flow fails.">
        <Button variant="quiet" onClick={() => { const u = `${location.origin}/?test`; tg() ? tg()!.openLink(u) : window.open(u); }}>Open in browser</Button>
      </Section>

      <details>
        <summary className="small">Debug info</summary>
        <pre className="small" style={{ whiteSpace: "pre-wrap", wordBreak: "break-all" }}>{`in Telegram: ${inTelegram()}\nplatform: ${tg()?.platform ?? "n/a"} ${tg()?.version ?? ""}\n${navigator.userAgent}`}</pre>
      </details>
    </main>
  );
}

export const WalletTest = () => (walletConfigured ? <Test /> : <Setup />);
