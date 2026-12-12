import { useEffect, useState } from "react";
import { createBill, fetchWalletSet, type NewBill } from "./api";
import { Button, Ticket } from "./ui";
import { tg } from "./tg";

const CURRENCIES = ["NGN", "EUR", "GBP", "CAD", "AUD", "MYR", "PHP"];
type Mode = "one" | "equal" | "custom" | "join";
interface Row { name: string; amount: string; mine: boolean }

const num = (v: string) => Number(v.replace(/,/g, ""));
const fmt = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 2 });
const each = (total: number, people: number) => Math.ceil((total / people) * 100 - 1e-9) / 100;

/** The bill form: amount, who pays what, then Telegram's own chat picker to send it. */
export function Composer() {
  const [walletSet, setWalletSet] = useState<boolean>();
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("NGN");
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<Mode>("one");
  const [people, setPeople] = useState(3);
  const [creatorIn, setCreatorIn] = useState(false);
  const [rows, setRows] = useState<Row[]>([{ name: "", amount: "", mine: false }, { name: "", amount: "", mine: false }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [ref, setRef] = useState<string>();

  useEffect(() => { tg()?.ready(); tg()?.expand(); fetchWalletSet().then(setWalletSet).catch(() => setWalletSet(true)); }, []);

  const total = mode === "custom" ? rows.reduce((s, r) => s + (num(r.amount) || 0), 0) : num(amount) || 0;
  const valid = total > 0 && (mode !== "custom" || (rows.length >= 2 && rows.every((r) => num(r.amount) > 0 && r.name.trim()) && rows.some((r) => !r.mine)));
  const summary = mode === "equal" ? `${fmt(each(total, people))} ${currency} each` : mode === "custom" ? `${fmt(total)} ${currency} in total` : mode === "join" ? "Divided between whoever taps Join" : "";

  const setRow = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : patch.mine ? { ...r, mine: false } : r)));

  async function create() {
    setBusy(true); setError(undefined);
    const base = { currency, note: note.trim() || undefined };
    const body: NewBill =
      mode === "custom" ? { ...base, mode: "custom", allocations: rows.map((r) => ({ name: r.name.trim(), amount: num(r.amount), mine: r.mine })) }
      : mode === "join" ? { ...base, mode: "join", amount: total, creatorIn }
      : { ...base, mode: "equal", amount: total, shares: mode === "one" ? 1 : people, creatorIn: mode === "equal" && creatorIn };
    try { setRef((await createBill(body)).ref); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  const send = () => tg()?.switchInlineQuery?.(ref!, ["users", "groups", "supergroups"]);

  if (ref) {
    return (
      <main className="screen">
        <h1>Bill ready</h1>
        <p className="soft">Choose the chat to send it to. It appears there with a Pay button, and updates as people pay.</p>
        {tg()?.switchInlineQuery
          ? <Button onClick={send}>Choose a chat</Button>
          : <p className="soft">Open any chat and type <strong>@with_ebun_bot {ref}</strong>, then tap the suggestion.</p>}
        <Button variant="quiet" onClick={() => tg()?.close()}>Done</Button>
      </main>
    );
  }

  return (
    <main className="screen">
      <h1>New bill</h1>
      {walletSet === false && <p className="note-warn">Set where you get paid first: send <strong>/wallet</strong> followed by your Solana address to the bot.</p>}

      <div className="field">
        <label htmlFor="amt">{mode === "custom" ? "Total (from the amounts below)" : "Amount"}</label>
        <div className="field__row">
          <input id="amt" inputMode="decimal" placeholder="0" value={mode === "custom" ? fmt(total) : amount} disabled={mode === "custom"} onChange={(e) => setAmount(e.target.value)} />
          <select aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="note">What is it for?</label>
        <input id="note" placeholder="Dinner at Terra" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      <div className="seg" role="radiogroup" aria-label="Who pays">
        {([["one", "One person"], ["equal", "Split equally"], ["custom", "Custom amounts"], ["join", "Whoever joins"]] as [Mode, string][]).map(([m, label]) => (
          <button key={m} role="radio" aria-checked={mode === m} onClick={() => setMode(m)}>{label}</button>
        ))}
      </div>

      {mode === "equal" && (
        <div className="field">
          <label>How many people pay?</label>
          <div className="stepper">
            <button aria-label="Fewer" onClick={() => setPeople((p) => Math.max(2, p - 1))}>−</button>
            <strong>{people}</strong>
            <button aria-label="More" onClick={() => setPeople((p) => Math.min(50, p + 1))}>+</button>
          </div>
        </div>
      )}
      {(mode === "equal" || mode === "join") && (
        <label className="check"><input type="checkbox" checked={creatorIn} onChange={(e) => setCreatorIn(e.target.checked)} /> I'm one of them (my share is covered)</label>
      )}

      {mode === "custom" && (
        <div className="field">
          <label>Who owes what (use @username to reserve a share for that person)</label>
          {rows.map((r, i) => (
            <div className="rowline" key={i}>
              <input placeholder="Name or @username" aria-label={`Name ${i + 1}`} value={r.name} maxLength={40} onChange={(e) => setRow(i, { name: e.target.value })} />
              <input placeholder="0" aria-label={`Amount ${i + 1}`} inputMode="decimal" value={r.amount} onChange={(e) => setRow(i, { amount: e.target.value })} />
              <label className="check check--tight"><input type="checkbox" checked={r.mine} onChange={(e) => setRow(i, { mine: e.target.checked })} />Me</label>
              {rows.length > 2 && <button className="linklike" aria-label={`Remove ${i + 1}`} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>✕</button>}
            </div>
          ))}
          {rows.length < 50 && <button className="linklike" onClick={() => setRows((rs) => [...rs, { name: "", amount: "", mine: false }])}>+ Add a person</button>}
        </div>
      )}

      {valid && <Ticket><p className="small soft">{note.trim() || "Payment request"}</p><p><strong>{fmt(total)} {currency}</strong></p>{summary && <p className="small soft">{summary}</p>}</Ticket>}
      {error && <p className="note-warn" role="alert">{error}</p>}
      <div className="dock"><Button disabled={!valid || busy || walletSet === false} onClick={create}>{busy ? "Creating…" : "Create bill"}</Button></div>
    </main>
  );
}
