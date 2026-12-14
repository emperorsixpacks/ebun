import { useEffect, useState } from "react";
import { useAppKit } from "@reown/appkit/react";
import { Button } from "./ui";
import { SUPPORTED_WALLETS } from "./wallet/appkit";

/**
 * Before a wallet is connected: what is about to happen, the button, and which wallets work.
 * The wallet's own progress is kept out of sight unless something goes wrong, then shown under "Trouble connecting?".
 */
export function ConnectPanel({ outcome }: { outcome: string }) {
  const { open } = useAppKit();
  const [steps, setSteps] = useState<string[]>([]);
  useEffect(() => {
    const f = (e: Event) => setSteps((all) => [...all.slice(-4), (e as CustomEvent<string>).detail]);
    window.addEventListener("wallet-step", f);
    return () => window.removeEventListener("wallet-step", f);
  }, []);

  return (
    <>
      <ol className="next" aria-label="What happens next">
        <li><span><b>Connect your wallet.</b> It stays yours: we never hold your tokens or your keys.</span></li>
        <li><span><b>Pick what to pay with.</b> We list what your wallet holds and what each token costs, and block risky ones with the reason.</span></li>
        <li><span><b>Sign once.</b> {outcome}</span></li>
      </ol>
      <div className="dock">
        <Button onClick={() => open()}>Connect wallet</Button>
        <ul className="wallets" aria-label="Wallets that work here">{SUPPORTED_WALLETS.map((w) => <li key={w}>{w}</li>)}</ul>
        <p className="small soft">Phantom and Solflare can't connect from inside Telegram yet.</p>
        {steps.length > 0 && (
          <details className="trouble">
            <summary>Trouble connecting?</summary>
            <p>If your wallet app opened but this page keeps waiting, come back to Telegram and give it a few seconds. It restarts itself once. Still stuck? Try another wallet from the list.</p>
            <p>Steps so far: {steps.join(" › ")}</p>
          </details>
        )}
      </div>
    </>
  );
}
