/**
 * Wagmi Example Entry Point
 *
 * This file sets up the React app with the required providers:
 * - WagmiProvider: Manages wallet connection state
 * - QueryClientProvider: Required by wagmi for async state management
 *
 * These providers wrap the WagmiExample component which demonstrates
 * the 4-phase authentication flow with MetaMask.
 */

import React from "react";
import ReactDOM from "react-dom/client";
import { WagmiProvider } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { config } from "./wagmi-config";
import WagmiExample from "./WagmiExample";

// Create a react-query client for wagmi's internal state management
const queryClient = new QueryClient();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <WagmiExample />
      </QueryClientProvider>
    </WagmiProvider>
  </React.StrictMode>,
);
