/**
 * Wagmi Configuration for Yellow Network Authentication
 *
 * This configuration sets up wagmi with the injected (MetaMask) connector
 * for the Sepolia testnet. The key insight is that wagmi's walletClient
 * is viem-compatible, so it works directly with @erc7824/nitrolite.
 */

import { http, createConfig } from "wagmi";
import { sepolia } from "wagmi/chains";
import { injected } from "wagmi/connectors";

/**
 * Wagmi config for connecting to MetaMask on Sepolia.
 *
 * We use a single connector (injected) which represents browser wallets
 * like MetaMask. When the user clicks "Connect", wagmi triggers the
 * MetaMask popup automatically.
 */
export const config = createConfig({
  chains: [sepolia],
  connectors: [injected()],
  transports: {
    [sepolia.id]: http(),
  },
});

declare module "wagmi" {
  interface Register {
    config: typeof config;
  }
}
