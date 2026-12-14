import { createAppKit } from "@reown/appkit/react";
import { SolanaAdapter } from "@reown/appkit-adapter-solana/react";
import { solana, type AppKitNetwork } from "@reown/appkit/networks";
import { CoreHelperUtil } from "@reown/appkit-controllers";
import { singleEncoded } from "./links";
import { onReturn } from "./resume";

const projectId: string | undefined = import.meta.env.VITE_WC_PROJECT_ID;

/** False until VITE_WC_PROJECT_ID is set; the UI shows setup instructions instead of crashing. */
export const walletConfigured = !!projectId;

// @reown/appkit 2.0.0 ships network types that its own AppKitNetwork rejects (viem chain-type drift).
// Runtime values are correct; revisit the cast when upgrading.
// Payments settle on mainnet: CoinGecko pools and Jupiter routes are mainnet-only.
const networks = [solana] as unknown as [AppKitNetwork, ...AppKitNetwork[]];

/**
 * The wallet modal in Ebun's own look: ink-green surfaces, mint accent, the Bricolage face, our corner radius.
 * AppKit only exposes a handful of variables, so we set the same values under both of its prefixes.
 * The accent stays mint in both modes because the modal puts white text on it, and mint keeps that readable.
 */
const palette = {
  light: { tint: "#0f2a22", strength: 5, qr: "#0f2a22" },
  dark: { tint: "#4cc388", strength: 7, qr: "#0f2a22" },
};
const themeFor = (dark: boolean) => {
  const p = dark ? palette.dark : palette.light;
  const v = {
    accent: "#1f7a50",
    "font-family": '"Bricolage Grotesque Variable", system-ui, sans-serif',
    "color-mix": p.tint,
    "color-mix-strength": p.strength,
    "border-radius-master": "6px",
    "qr-color": p.qr,
  };
  return Object.fromEntries(["w3m", "apkt"].flatMap((ns) => Object.entries(v).map(([k, val]) => [`--${ns}-${k}`, val])));
};

/**
 * Reown's registry has no phone deep link for Phantom or Solflare, so tapping them from inside Telegram hangs forever.
 * Hide those two and put wallets that do open on a phone at the top. Ids come from Reown's wallet registry.
 */
const WALLETS = {
  trust: "4622a2b2d6af1c9844944291e5e7351a6aa24cd7b23099efac1b2fd875da31a0",
  backpack: "2bd8c14e035c2d48f184aaa168559e86b0e3433228d3c4075900a221785019b0",
  okx: "971e689d0a5be527bac79629b4ee9b925e82208e5168b733496a09c0faed0709",
  bitget: "38f5d18bd8522c244bdd70cb4a68e0e718865155811c043f052fb9f1c51de662",
  exodus: "e9ff15be73584489ca4a66f64d32c4537711797e30b6660dbcb71ea72a42b1f4",
  jupiter: "0ef262ca2a56b88d179c93a21383fee4e135bd7bc6680e5c2356ff8e38301037",
  phantom: "a797aa35c0fadbfc1a53e7f675162ed5226968b44a19ee3d24385c64d1d3c393",
  solflare: "1ca0bdd4747578705b1939af023d120677c64fe6ca76add81fda36e350605e79",
};

/** Names shown to people, so the app can say which wallets work. Keep in step with WALLETS. */
export const SUPPORTED_WALLETS = ["Trust Wallet", "Backpack", "OKX", "Bitget", "Exodus", "Jupiter"];

const scheme = window.matchMedia("(prefers-color-scheme: dark)");

// AppKit double-encodes the wallet link on Android inside Telegram, which some wallets reject. Hand them the normal one.
const buildNativeLink = CoreHelperUtil.formatNativeUrl.bind(CoreHelperUtil);
CoreHelperUtil.formatNativeUrl = (appUrl, wcUri, universalLink) => singleEncoded(buildNativeLink(appUrl, wcUri, universalLink));

// Module level, once. Never call createAppKit inside a component.
export let appKit: ReturnType<typeof createAppKit> | undefined;
if (projectId) {
  const modal = appKit = createAppKit({
    adapters: [new SolanaAdapter()],
    networks,
    defaultNetwork: networks[0],
    projectId,
    metadata: {
      name: "Ebun",
      description: "Pay any bill with any Solana token",
      url: location.origin, // wallets verify this against the page's domain
      icons: [`${location.origin}/icon.png`],
    },
    featuredWalletIds: [WALLETS.trust, WALLETS.backpack, WALLETS.okx, WALLETS.bitget, WALLETS.exodus, WALLETS.jupiter],
    excludeWalletIds: [WALLETS.phantom, WALLETS.solflare],
    features: { analytics: false },
    themeMode: scheme.matches ? "dark" : "light",
    themeVariables: themeFor(scheme.matches),
  });
  // The wallet app is the only way in. Email and social logins would create an embedded wallet we don't use.
  // Those are switched on by the Reown dashboard's remote config, so turn them off here and keep them off.
  const walletOnly = { email: false, socials: false } as const;
  modal.updateRemoteFeatures(walletOnly);
  modal.subscribeRemoteFeatures((f) => { if (f?.email || f?.socials) modal.updateRemoteFeatures(walletOnly); });
  // Report what AppKit is doing, so a connection that hangs can be diagnosed from the phone's screen.
  modal.subscribeEvents((e) => {
    const d = e.data as unknown as { event: string; properties?: Record<string, unknown> };
    const p = d.properties;
    const detail = [p?.name, p?.platform, p?.message, p?.method].filter(Boolean).join(" ");
    window.dispatchEvent(new CustomEvent("wallet-step", { detail: `${d.event}${detail ? ` · ${detail}` : ""}` }));
  });
  // Back from the wallet app: if the page was left unconnected, find out whether the wallet said yes (see ./resume).
  let leftUnconnected = false;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { leftUnconnected = !modal.getIsConnectedState(); return; }
    if (!leftUnconnected) return;
    leftUnconnected = false;
    window.dispatchEvent(new CustomEvent("wallet-step", { detail: "back from the wallet, checking" }));
    void onReturn({
      connected: () => modal.getIsConnectedState(),
      closeWindow: () => void modal.close(),
      reload: () => location.reload(),
      now: () => Date.now(),
      lastReload: () => Number(sessionStorage.getItem("ebun-resumed") ?? 0),
      markReload: (at) => sessionStorage.setItem("ebun-resumed", String(at)),
      wait: (ms) => new Promise((r) => setTimeout(r, ms)),
    }).then((what) => window.dispatchEvent(new CustomEvent("wallet-step", { detail: `back from the wallet: ${what}` })));
  });
  // Follow the phone's light/dark setting the same way the rest of the app does.
  scheme.addEventListener("change", (e) => {
    modal.setThemeMode(e.matches ? "dark" : "light");
    modal.setThemeVariables(themeFor(e.matches));
  });
}
