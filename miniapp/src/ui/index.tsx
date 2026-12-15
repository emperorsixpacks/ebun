import { useLayoutEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";

export function Amount({ value, currency, hero }: { value: number; currency: string; hero?: boolean }) {
  return (
    <span className={`amount${hero ? " amount--hero" : ""}`}>
      {value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
      <small>{currency}</small>
    </span>
  );
}

export function Button({ variant = "primary", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "quiet" | "danger" }) {
  return <button {...p} className={`btn btn--${variant}`} />;
}

export function Badge({ kind, children }: { kind: "best" | "paid" | "blocked"; children: ReactNode }) {
  return <span className={`badge badge--${kind}`}>{children}</span>;
}

/** Paper ticket. Dark mode does not recolour it. */
export function Ticket({ children, stub, className = "" }: { children: ReactNode; stub?: ReactNode; className?: string }) {
  const ticket = useRef<HTMLElement>(null);
  const perforation = useRef<HTMLDivElement>(null);
  // The notches belong exactly on the perforation, wherever the text above it ends up.
  useLayoutEffect(() => {
    const t = ticket.current, p = perforation.current;
    if (!t || !p) return;
    const place = () => t.style.setProperty("--notch-y", `${p.offsetTop}px`);
    place();
    const ro = new ResizeObserver(place);
    ro.observe(t);
    return () => ro.disconnect();
  }, [stub]);
  return (
    <section ref={ticket} className={`ticket ${className}`.trim()}>
      {children}
      {stub && <div ref={perforation} className="stub">{stub}</div>}
    </section>
  );
}

/** Tear line that burns down as the quote ages. `left` is 0..1, `seconds` the readable remainder. */
export function Tear({ left, seconds }: { left: number; seconds: number }) {
  const expired = seconds <= 0;
  return (
    <>
      <div className="tear" data-state={expired ? "expired" : "live"} style={{ ["--left" as string]: Math.max(0, left) }} role="timer" aria-live="off">
        <div className="tear__left" />
      </div>
      <p className="tear-caption">{expired ? "Quote expired. Get a new quote to continue." : `Price locked for ${seconds}s`}</p>
    </>
  );
}

export interface TokenOption {
  mint: string; symbol: string; name: string; logo?: string;
  pay: string;
  note?: string;
  best?: boolean;
  blockedReason?: string;
}

export function TokenList({ tokens, selected, onSelect }: { tokens: TokenOption[]; selected?: string; onSelect: (mint: string) => void }) {
  return (
    <ul className="tokens" role="radiogroup" aria-label="Pay with">
      {tokens.map((t) => {
        const blocked = !!t.blockedReason;
        return (
          <li key={t.mint}>
            <button className="token" role="radio" aria-checked={selected === t.mint} aria-disabled={blocked} onClick={() => !blocked && onSelect(t.mint)}>
              <span className="token__mark">{t.logo ? <img src={t.logo} alt="" /> : t.symbol.slice(0, 3)}</span>
              <span>
                <span className="token__name">{t.name}</span>{" "}
                {t.best && <Badge kind="best">Lowest cost</Badge>}
                {blocked && <Badge kind="blocked">Blocked</Badge>}
                {t.note && !blocked && <span className="small soft"><br />{t.note}</span>}
              </span>
              <span className="token__pay">{t.pay}</span>
              {blocked && <span className="token__reason">{t.blockedReason}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function Attribution() {
  return (
    <p className="attribution">
      Prices and pool data provided by <a href="https://www.coingecko.com?utm_source=ebun&utm_medium=referral" target="_blank" rel="noreferrer">CoinGecko</a>
    </p>
  );
}

/** The Ebun mark: a ticket with a dashed tear, then the name. */
export function Logo() {
  return (
    <span className="logo">
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
        <path d="M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a3 3 0 0 0 0 6v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a3 3 0 0 0 0-6z" fill="var(--marigold)" />
        <path d="M9 8.5v7M9 12h6" stroke="#0f2a22" strokeWidth="2" strokeLinecap="round" strokeDasharray="0.1 3.4" />
      </svg>
      <span>ebun</span>
    </span>
  );
}

/** Label and value pairs, aligned on the right. Used for the quote and the receipt. */
export function Breakdown({ rows }: { rows: { label: string; value: ReactNode; hint?: string }[] }) {
  return (
    <dl className="breakdown">
      {rows.map((r) => (
        <div key={r.label} className="breakdown__row">
          <dt>{r.label}{r.hint && <small>{r.hint}</small>}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Placeholder rows while something loads, so the page doesn't jump. */
export function Skeleton({ rows = 3, label }: { rows?: number; label: string }) {
  return (
    <div role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" style={{ animationDelay: `${i * 120}ms` }} />)}
    </div>
  );
}

/** Shown after a payment confirms. The check draws itself in. */
export function Receipt({ name, note, amount, currency, rows, explorerUrl, onDone, title = "Paid", message }: {
  name: string; note: string; amount: number; currency: string; title?: string; message?: ReactNode;
  rows: { label: string; value: ReactNode }[]; explorerUrl?: string; onDone?: () => void;
}) {
  return (
    <section aria-label="Receipt" className="receipt">
      <Ticket className="ticket--receipt">
        <svg className="check" viewBox="0 0 52 52" width="56" height="56" aria-hidden="true">
          <circle cx="26" cy="26" r="24" />
          <path d="M15 27l8 8 14-16" />
        </svg>
        <h1>{title}</h1>
        <p className="soft">{message ?? `${name} has been paid${note ? ` for ${note}` : ""}.`}</p>
        <Amount value={amount} currency={currency} hero />
        <Breakdown rows={rows} />
        {explorerUrl && <a className="receipt__link" href={explorerUrl} target="_blank" rel="noreferrer">View the transaction on Solscan</a>}
      </Ticket>
      {onDone && <Button onClick={onDone}>Back to chat</Button>}
    </section>
  );
}
