import { useEffect, useState } from "react";
import { fetchBill, type Bill } from "./api";
import { Amount, Attribution, Badge, Ticket } from "./ui";
import { PayPanel } from "./Pay";
import { inTelegram, tg } from "./tg";
import { walletConfigured } from "./wallet/appkit";

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; bill: Bill };

/** Loads the bill from ?bill=<ref>. Each request is signed by Telegram itself, so there is no login step. */
function useBill(): State {
  const [state, setState] = useState<State>({ phase: "loading" });
  useEffect(() => {
    tg()?.ready(); tg()?.expand();
    const ref = new URLSearchParams(location.search).get("bill");
    (async () => {
      if (!ref) throw new Error("Open a bill from the Ebun bot to pay it.");
      setState({ phase: "ready", bill: await fetchBill(ref) });
    })().catch((e: Error) => setState({ phase: "error", message: e.message }));
  }, []);
  return state;
}

export function App() {
  if (!inTelegram()) return <TelegramOnly />;
  return <BillScreen />;
}

function TelegramOnly() {
  return (
    <main className="screen">
      <h1>Open this in Telegram</h1>
      <p className="soft">Ebun payments work only inside Telegram. Open the payment link from the Ebun bot and tap Pay.</p>
    </main>
  );
}

function BillScreen() {
  const state = useBill();
  const [paid, setPaid] = useState(false);
  if (state.phase === "loading") return <main className="screen"><p className="soft" role="status">Loading your bill…</p></main>;
  if (state.phase === "error") return <main className="screen"><h1>Can't open this bill</h1><p className="soft">{state.message}</p></main>;

  const { bill } = state;
  const split = bill.shares > 1;
  return (
    <main className="screen">
      <Ticket>
        <p className="soft small">{bill.note || "Payment request"}</p>
        {split
          ? <><Amount value={bill.shareAmount} currency={bill.currency} hero /><p className="small soft">Your share of {bill.amount.toLocaleString()} {bill.currency}, split {bill.shares} ways. {bill.paidShares} of {bill.shares} paid.</p></>
          : <Amount value={bill.amount} currency={bill.currency} hero />}
        {bill.youPaid && bill.status === "open" && !paid && <p><Badge kind="paid">You've paid your share</Badge></p>}
        {(bill.status !== "open" || paid) && <p><Badge kind={paid || bill.status === "paid" ? "paid" : "blocked"}>{paid || bill.status === "paid" ? "Paid" : "Cancelled"}</Badge></p>}
      </Ticket>
      {bill.status === "open" && !paid && !bill.youPaid && (walletConfigured
        ? <PayPanel bill={bill} onPaid={() => setPaid(true)} />
        : <p className="small soft">Wallet connection isn't set up yet.</p>)}
      <Attribution />
    </main>
  );
}
