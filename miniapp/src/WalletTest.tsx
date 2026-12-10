import { useEffect, useState } from "react";
import { Button } from "./ui";
import { inTelegram, tg } from "./tg";
import { testStandard, standardWallets } from "./wallet/standard";
import { handleRedirect, phantomConnected, startConnect, startSign } from "./wallet/phantomLink";

type Result = { ok: boolean; msg: string } | undefined;

function Row({ title, hint, children, result }: { title: string; hint: string; children: React.ReactNode; result: Result }) {
  return (
    <section style={{ display: "grid", gap: "var(--s2)" }}>
      <h2>{title}</h2>
      <p className="soft small">{hint}</p>
      {children}
      {result && <p role="status" className="small" style={{ color: result.ok ? "var(--mint)" : "var(--signal)", fontWeight: 600 }}>{result.ok ? "Works: " : "Failed: "}{result.msg}</p>}
    </section>
  );
}

/** Day 1: can a wallet connect and sign from inside a Telegram Mini App on a real phone? Open at /?test */
export function WalletTest() {
  const [res, setRes] = useState<Record<string, Result>>({});
  const [log, setLog] = useState<string[]>([]);
  const say = (s: string) => setLog((l) => [...l, s]);
  const set = (k: string, r: Result) => setRes((p) => ({ ...p, [k]: r }));
  const run = (k: string, fn: () => Promise<string>) => async () => {
    try { set(k, { ok: true, msg: await fn() }); } catch (e) { set(k, { ok: false, msg: (e as Error).message }); }
  };

  useEffect(() => {
    tg()?.ready(); tg()?.expand();
    try {
      const msg = handleRedirect();
      if (msg) set("link", { ok: true, msg });
    } catch (e) { set("link", { ok: false, msg: (e as Error).message }); }
    say(`in Telegram: ${inTelegram()} · platform: ${tg()?.platform ?? "n/a"} · wallets: ${standardWallets().map((w) => w.name).join(", ") || "none"}`);
    say(navigator.userAgent);
  }, []);

  return (
    <main className="screen">
      <h1>Wallet test</h1>
      <p className="soft">Devnet only. Each test asks your wallet to sign a 1-lamport self-transfer. Nothing is sent.</p>

      <Row title="1. Injected wallet" hint="Uses a wallet the webview exposes (Wallet Standard)." result={res.std}>
        <Button onClick={run("std", () => testStandard(say))}>Connect and sign</Button>
      </Row>

      <Row title="2. Phantom deep link" hint="Opens Phantom and returns here. Connect first, then sign." result={res.link}>
        <Button onClick={startConnect}>Connect with Phantom</Button>
        <Button variant="quiet" disabled={!phantomConnected()} onClick={() => startSign().catch((e) => set("link", { ok: false, msg: e.message }))}>Sign with Phantom</Button>
      </Row>

      <Row title="3. WalletConnect" hint="Not wired yet. Needs a WalletConnect project id." result={undefined}>
        <Button variant="quiet" disabled>Not available yet</Button>
      </Row>

      <Row title="4. Default browser" hint="Opens this page in your phone's browser, where tests 1 and 2 run again." result={undefined}>
        <Button variant="quiet" onClick={() => { const u = `${location.origin}/?test`; tg() ? tg()!.openLink(u) : window.open(u); }}>Open in browser</Button>
      </Row>

      <details>
        <summary className="small">Debug info</summary>
        <pre className="small" style={{ whiteSpace: "pre-wrap", wordBreak: "break-all" }}>{log.join("\n")}</pre>
      </details>
    </main>
  );
}
