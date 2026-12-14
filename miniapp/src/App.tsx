import { useEffect, useState } from "react";
import { fetchBill, type Bill } from "./api";
import { Amount, Attribution, Badge, Logo, Receipt, Skeleton, Ticket } from "./ui";
import { PayPanel, type ReceiptData } from "./Pay";
import { BuyScreen } from "./Buy";
import { inTelegram, tg } from "./tg";
import { copyText } from "./clipboard";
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

/** The name and short wallet of whoever is paid. Tap it to copy the whole address and check it somewhere else. */
function Recipient({ bill }: { bill: Bill }) {
  const [copied, setCopied] = useState(false);
  const short = bill.recipient.wallet ?? bill.recipient.address;
  const full = bill.recipient.full;
  if (!full) return <><b>{bill.recipient.name}</b>{short ? ` (${short})` : ""}</>;
  return (
    <>
      <button type="button" className="copy" onClick={async () => { if (await copyText(full)) { setCopied(true); setTimeout(() => setCopied(false), 2500); } }} aria-label={`Copy ${bill.recipient.name}'s wallet address`}>
        <b>{bill.recipient.name}</b>{short ? ` (${short})` : ""}
      </button>
      <span className="copied" role="status">{copied ? " Wallet address copied" : ""}</span>
    </>
  );
}

/** How the payment settles, in plain terms: about what it is in dollars (CoinGecko's rate) and exactly where it goes. */
function Stub({ bill, amount }: { bill: Bill; amount: number }) {
  const left = bill.expiresAt ? Math.max(1, Math.ceil((new Date(bill.expiresAt).getTime() - Date.now()) / 60_000)) : null;
  const dollars = bill.usdPerUnit === null ? null : amount * bill.usdPerUnit;
  const money = (v: number) => `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: v < 0.1 ? 4 : 2 })}`;
  // A rate like 0.000726 needs its leading digits, not two decimals.
  const rate = (v: number) => `$${v >= 0.1 ? v.toFixed(2) : String(Number(v.toPrecision(3)))}`;
  return (
    <>
      <p>
        {dollars === null ? <b>Settles in USDC</b> : <><b>About {money(dollars)}</b> in USDC</>}
        {bill.currency !== "USD" && bill.usdPerUnit !== null ? `, at CoinGecko's rate of 1 ${bill.currency} = ${rate(bill.usdPerUnit)}` : ""}. You can pay with any token. The exact price is fixed when you pick one.{left !== null && ` This bill stays open for ${left} more minute${left === 1 ? "" : "s"}.`}
      </p>
      <p>Goes straight to <Recipient bill={bill} />. Ebun never holds it.</p>
    </>
  );
}

export function App() {
  if (!inTelegram()) return <TelegramOnly />;
  // ?buy=<symbol> opens the stock purchase; anything else is a bill.
  const buy = new URLSearchParams(location.search).get("buy");
  if (buy) { tg()?.ready(); tg()?.expand(); return <BuyScreen symbol={buy} />; }
  return <BillScreen />;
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
  const [receipt, setReceipt] = useState<ReceiptData>();
  const paid = !!receipt;
  const [picked, setPicked] = useState<number>();
  if (state.phase === "loading") return <main className="screen"><div className="topbar"><Logo /></div><Skeleton rows={2} label="Loading your bill" /></main>;
  if (state.phase === "error") return <main className="screen"><h1>Can't open this bill</h1><p className="soft">{state.message}</p></main>;

  const { bill } = state;
  const split = bill.slots.length > 1;
  const options = bill.slots.filter((s) => s.claimable);
  // Equal and join-first splits pick your share for you; a custom split asks which one is yours.
  const slot = bill.mode === "custom" ? options.find((s) => s.id === picked) ?? (options.length === 1 ? options[0] : undefined) : options.find((s) => s.mine) ?? options[0];
  const done = paid || bill.youPaid;
  const settled = bill.status === "paid";
  const open = bill.status === "open" && !done && !bill.expired;
  // The host's own share is covered, not paid: leave it out of both numbers so "0 of 2 paid" means nobody has paid yet.
  const payers = bill.slots.filter((s) => s.status !== "covered");
  const paidCount = payers.filter((s) => s.status === "paid").length;

  if (receipt && slot) {
    const when = receipt.at.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    return (
      <main className="screen">
        <div className="topbar"><Logo /></div>
        <Receipt
          name={bill.recipient.name} note={bill.note} amount={slot.amount} currency={bill.currency}
          rows={[
            { label: "You paid", value: receipt.paidWith },
            { label: `${bill.recipient.name} received`, value: `at least ${receipt.usdc} USDC` },
            { label: "When", value: when },
            { label: "Receipt", value: `#${bill.ref}` },
          ]}
          explorerUrl={receipt.signature ? `https://solscan.io/tx/${receipt.signature}` : undefined}
          onDone={() => tg()?.close()}
        />
        <Attribution />
      </main>
    );
  }

  return (
    <main className="screen">
      <div className="topbar"><Logo /></div>
      <Ticket stub={open && <Stub bill={bill} amount={slot?.amount ?? bill.amount} />}>
        <p className="eyebrow">{bill.recipient.isCreator ? <>Pay <b>{bill.recipient.name}</b></> : <>Requested by <b>{bill.creatorName}</b></>}</p>
        <p className="soft small">{bill.note || "Payment request"}</p>
        {slot ? <Amount value={slot.amount} currency={bill.currency} hero /> : <Amount value={bill.amount} currency={bill.currency} hero />}
        {split && <p className="small soft">{slot ? `Your share of ${bill.amount.toLocaleString()} ${bill.currency}. ` : ""}{paidCount} of {payers.length} paid.</p>}
        {(done || settled || bill.status === "cancelled") && <p><Badge kind={done || settled ? "paid" : "blocked"}>{settled ? "All paid" : done ? "You've paid your share" : "Cancelled"}</Badge></p>}
        {bill.expired && !done && !settled && <p><Badge kind="blocked">Expired</Badge></p>}
      </Ticket>

      {!bill.recipient.isCreator && bill.status !== "paid" && !done && (
        <p className="small soft">Your payment goes to <strong>{bill.recipient.name}</strong>, not to {bill.creatorName}. Check it's the wallet you expect.</p>
      )}
      {bill.expired && !done && !settled && <p className="soft">This bill was only good for 30 minutes and that time has passed. Ask {bill.creatorName} to send a new one.</p>}
      {bill.status === "collecting" && <p className="soft">The host is still collecting people. Once they lock the split, open this link again to pay your share.</p>}
      {open && bill.mode === "custom" && options.length > 1 && (
        <fieldset className="soft" style={{ border: 0, padding: 0 }}>
          <legend className="small">Which share is yours?</legend>
          {options.map((s) => (
            <label key={s.id} style={{ display: "block", padding: "6px 0" }}>
              <input type="radio" name="slot" checked={picked === s.id} onChange={() => setPicked(s.id)} /> {s.label || `Share ${s.id}`}: {s.amount.toLocaleString()} {bill.currency}
            </label>
          ))}
        </fieldset>
      )}
      {open && !slot && options.length === 0 && <p className="soft">{bill.mode === "join" ? "You didn't join this split, so there's no share for you to pay." : bill.slots.some((x) => x.status === "open" && !x.claimable) ? "This bill is for specific people, and you're not one of them." : "Every share has been taken."}</p>}
      {bill.status === "open" && !done && !bill.expired && slot && (walletConfigured
        ? <PayPanel key={slot.id} bill={bill} slotId={slot.id} amount={slot.amount} name={bill.recipient.name} onPaid={setReceipt} />
        : <p className="small soft">Wallet connection isn't set up yet.</p>)}
      <Attribution />
    </main>
  );
}
