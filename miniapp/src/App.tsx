import { useEffect, useState } from "react";
import { useAppKit, useAppKitAccount } from "@reown/appkit/react";
import { fetchBill, loginWithLink, loginWithTelegram, type Bill } from "./api";
import { Amount, Attribution, Badge, Button, Ticket } from "./ui";
import { inTelegram, tg } from "./tg";
import { walletConfigured } from "./wallet/appkit";

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; bill: Bill };

/** Signs the user in (Telegram initData, or the bot's one-time link) and loads the bill from ?bill=<ref>. */
function useBill(): State {
  const [state, setState] = useState<State>({ phase: "loading" });
  useEffect(() => {
    tg()?.ready(); tg()?.expand();
    const ref = new URLSearchParams(location.search).get("bill");
    const link = new URLSearchParams(location.hash.slice(1)).get("login");
    if (link) history.replaceState(null, "", location.pathname + location.search); // keep the token out of history

    (async () => {
      if (!ref) throw new Error("Open a bill from the Ebun bot to pay it.");
      const session = inTelegram() ? await loginWithTelegram(tg()!.initData)
        : link ? await loginWithLink(link)
        : (() => { throw new Error("Open this bill from the Ebun bot in Telegram."); })();
      setState({ phase: "ready", bill: await fetchBill(ref, session) });
    })().catch((e: Error) => setState({ phase: "error", message: e.message }));
  }, []);
  return state;
}

function Connect() {
  const { open } = useAppKit();
  const { address, isConnected } = useAppKitAccount();
  return isConnected && address
    ? <p className="small soft">Wallet {address.slice(0, 4)}…{address.slice(-4)} <button className="linklike" onClick={() => open()}>Change</button></p>
    : <Button onClick={() => open()}>Connect wallet</Button>;
}

export function App() {
  const state = useBill();
  if (state.phase === "loading") return <main className="screen"><p className="soft" role="status">Loading your bill…</p></main>;
  if (state.phase === "error") return <main className="screen"><h1>Can't open this bill</h1><p className="soft">{state.message}</p></main>;

  const { bill } = state;
  return (
    <main className="screen">
      <Ticket>
        <p className="soft small">{bill.note || "Payment request"}</p>
        <Amount value={bill.amount} currency={bill.currency} hero />
        {bill.status !== "open" && <p><Badge kind={bill.status === "paid" ? "paid" : "blocked"}>{bill.status === "paid" ? "Paid" : "Cancelled"}</Badge></p>}
      </Ticket>
      {bill.status === "open" && (
        <div className="dock">
          {walletConfigured ? <Connect /> : <p className="small soft">Wallet connection isn't set up yet.</p>}
          <Attribution />
        </div>
      )}
    </main>
  );
}
