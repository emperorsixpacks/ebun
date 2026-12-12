import { useEffect, useState } from "react";
import { fetchBill, type Bill } from "./api";
import { Amount, Attribution, Badge, Ticket } from "./ui";
import { PayPanel } from "./Pay";
import { Composer } from "./Composer";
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
  return new URLSearchParams(location.search).has("new") ? <Composer /> : <BillScreen />;
}

function TelegramOnly() {
  return (
    <main className="screen">
      <h1>Open this in Telegram</h1>
      <p className="soft">Ebun payments work only inside Telegram. Open the payment link from the Ebun bot and tap Pay.</p>
      <p className="small soft">Telegram script: {window.Telegram?.WebApp ? "loaded" : "not loaded"} · launch data: {window.Telegram?.WebApp?.initData ? "present" : "missing"} · platform: {window.Telegram?.WebApp?.platform ?? "unknown"}</p>
    </main>
  );
}

function BillScreen() {
  const state = useBill();
  const [paid, setPaid] = useState(false);
  const [picked, setPicked] = useState<number>();
  if (state.phase === "loading") return <main className="screen"><p className="soft" role="status">Loading your bill…</p></main>;
  if (state.phase === "error") return <main className="screen"><h1>Can't open this bill</h1><p className="soft">{state.message}</p></main>;

  const { bill } = state;
  const split = bill.slots.length > 1;
  const options = bill.slots.filter((s) => s.claimable);
  // Equal and join-first splits pick your share for you; a custom split asks which one is yours.
  const slot = bill.mode === "custom" ? options.find((s) => s.id === picked) ?? (options.length === 1 ? options[0] : undefined) : options.find((s) => s.mine) ?? options[0];
  const done = paid || bill.youPaid;
  const settled = bill.status === "paid";
  const paidCount = bill.slots.filter((s) => s.status === "paid" || s.status === "covered").length;

  return (
    <main className="screen">
      <Ticket>
        <p className="soft small">{bill.note || "Payment request"}</p>
        {slot ? <Amount value={slot.amount} currency={bill.currency} hero /> : <Amount value={bill.amount} currency={bill.currency} hero />}
        {split && <p className="small soft">{slot ? `Your share of ${bill.amount.toLocaleString()} ${bill.currency}. ` : ""}{paidCount} of {bill.slots.length} paid.</p>}
        {(done || settled || bill.status === "cancelled") && <p><Badge kind={done || settled ? "paid" : "blocked"}>{settled ? "All paid" : done ? "You've paid your share" : "Cancelled"}</Badge></p>}
      </Ticket>

      {bill.status === "collecting" && <p className="soft">The host is still collecting people. Once they lock the split, open this link again to pay your share.</p>}
      {bill.status === "open" && !done && bill.mode === "custom" && options.length > 1 && (
        <fieldset className="soft" style={{ border: 0, padding: 0 }}>
          <legend className="small">Which share is yours?</legend>
          {options.map((s) => (
            <label key={s.id} style={{ display: "block", padding: "6px 0" }}>
              <input type="radio" name="slot" checked={picked === s.id} onChange={() => setPicked(s.id)} /> {s.label || `Share ${s.id}`}: {s.amount.toLocaleString()} {bill.currency}
            </label>
          ))}
        </fieldset>
      )}
      {bill.status === "open" && !done && !slot && options.length === 0 && <p className="soft">{bill.mode === "join" ? "You didn't join this split, so there's no share for you to pay." : bill.slots.some((x) => x.status === "open" && !x.claimable) ? "This bill is for specific people, and you're not one of them." : "Every share has been taken."}</p>}
      {bill.status === "open" && !done && slot && (walletConfigured
        ? <PayPanel key={slot.id} bill={bill} slotId={slot.id} onPaid={() => setPaid(true)} />
        : <p className="small soft">Wallet connection isn't set up yet.</p>)}
      <Attribution />
    </main>
  );
}
