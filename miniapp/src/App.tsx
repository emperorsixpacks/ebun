import { useEffect, useState } from "react";
import { fetchBill, startBrowserSession, type Bill } from "./api";
import { Amount, Attribution, Badge, Ticket } from "./ui";
import { PayPanel } from "./Pay";
import { inTelegram, tg } from "./tg";
import { walletConfigured } from "./wallet/appkit";

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; bill: Bill };

/** Loads the bill from ?bill=<ref>. In Telegram each request is signed by Telegram itself; outside it, the bot's one-time link starts a session. */
function useBill(): State {
  const [state, setState] = useState<State>({ phase: "loading" });
  useEffect(() => {
    tg()?.ready(); tg()?.expand();
    const ref = new URLSearchParams(location.search).get("bill");
    const link = new URLSearchParams(location.hash.slice(1)).get("login");
    if (link) history.replaceState(null, "", location.pathname + location.search); // keep the token out of history

    (async () => {
      if (!ref) throw new Error("Open a bill from the Ebun bot to pay it.");
      if (!inTelegram()) {
        if (!link) throw new Error("Open this bill from the Ebun bot in Telegram.");
        await startBrowserSession(link);
      }
      setState({ phase: "ready", bill: await fetchBill(ref) });
    })().catch((e: Error) => setState({ phase: "error", message: e.message }));
  }, []);
  return state;
}

export function App() {
  const state = useBill();
  const [paid, setPaid] = useState(false);
  if (state.phase === "loading") return <main className="screen"><p className="soft" role="status">Loading your bill…</p></main>;
  if (state.phase === "error") return <main className="screen"><h1>Can't open this bill</h1><p className="soft">{state.message}</p></main>;

  const { bill } = state;
  return (
    <main className="screen">
      <Ticket>
        <p className="soft small">{bill.note || "Payment request"}</p>
        <Amount value={bill.amount} currency={bill.currency} hero />
        {(bill.status !== "open" || paid) && <p><Badge kind={paid || bill.status === "paid" ? "paid" : "blocked"}>{paid || bill.status === "paid" ? "Paid" : "Cancelled"}</Badge></p>}
      </Ticket>
      {bill.status === "open" && !paid && (walletConfigured
        ? <PayPanel bill={bill} onPaid={() => setPaid(true)} />
        : <p className="small soft">Wallet connection isn't set up yet.</p>)}
      <Attribution />
    </main>
  );
}
