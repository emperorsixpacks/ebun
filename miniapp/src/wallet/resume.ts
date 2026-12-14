/**
 * Coming back from the wallet app. Telegram's web view is paused while the wallet is in front, and the connection to the
 * wallet's relay can be stale when it returns, so the page never hears that the wallet said yes and the spinner stays.
 *
 * `connected` says whether the wallet has connected as far as the page knows. When the page returns after being left
 * unconnected: if it is connected, close the connect window; if not after a few seconds, restart the page once, which
 * reconnects to the relay and picks up the wallet's answer. At most once every two minutes, so it can never loop.
 */
export interface ResumeDeps {
  connected: () => boolean;
  closeWindow: () => void;
  reload: () => void;
  now: () => number;
  /** When the page last restarted itself, or 0. */
  lastReload: () => number;
  markReload: (at: number) => void;
  wait: (ms: number) => Promise<void>;
}

export const RELOAD_COOLDOWN_MS = 120_000;

/** Returns what it did, so it can be tested and shown. */
export async function onReturn(d: ResumeDeps, checks = 5, everyMs = 1000): Promise<"connected" | "restarted" | "waiting"> {
  for (let i = 0; i < checks; i++) {
    if (d.connected()) { d.closeWindow(); return "connected"; }
    await d.wait(everyMs);
  }
  if (d.connected()) { d.closeWindow(); return "connected"; }
  const t = d.now();
  if (t - d.lastReload() < RELOAD_COOLDOWN_MS) return "waiting";
  d.markReload(t);
  d.reload();
  return "restarted";
}
