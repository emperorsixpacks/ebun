import { createAppKit } from "@reown/appkit/react";
import { SolanaAdapter } from "@reown/appkit-adapter-solana/react";
import { solana, type AppKitNetwork } from "@reown/appkit/networks";

const projectId: string | undefined = import.meta.env.VITE_WC_PROJECT_ID;

/** False until VITE_WC_PROJECT_ID is set; the UI shows setup instructions instead of crashing. */
export const walletConfigured = !!projectId;

// @reown/appkit 2.0.0 ships network types that its own AppKitNetwork rejects (viem chain-type drift).
// Runtime values are correct; revisit the cast when upgrading.
// Payments settle on mainnet: CoinGecko pools and Jupiter routes are mainnet-only.
const networks = [solana] as unknown as [AppKitNetwork, ...AppKitNetwork[]];

// Module level, once. Never call createAppKit inside a component.
if (projectId) {
  createAppKit({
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
    features: { analytics: false, email: false, socials: false },
    themeVariables: { "--w3m-accent": "#f0b429", "--w3m-font-family": "Bricolage Grotesque Variable, system-ui, sans-serif" },
  });
}
