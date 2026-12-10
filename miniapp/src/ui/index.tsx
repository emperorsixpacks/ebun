import type { ButtonHTMLAttributes, ReactNode } from "react";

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
export function Ticket({ children }: { children: ReactNode }) {
  return <section className="ticket">{children}</section>;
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
      Prices and pool data from <a href="https://www.coingecko.com" target="_blank" rel="noreferrer">CoinGecko</a>
    </p>
  );
}
