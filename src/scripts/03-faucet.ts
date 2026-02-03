/**
 * Lesson 3: Request Test Tokens from the Yellow Network Faucet
 *
 * The Sandbox faucet distributes ytest.usd tokens to your unified balance.
 * We need to fund all three wallets: Bettor A, Bettor B, and the Judge.
 *
 * After requesting tokens, we verify by authenticating with the Clearnode
 * and checking each wallet's ledger balance.
 */

import "dotenv/config";
import WebSocket from "ws";
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  createGetLedgerBalancesMessage,
  parseGetLedgerBalancesResponse,
} from "@erc7824/nitrolite";
import { CLEARNODE_WS } from "../config.js";
import { authenticate } from "../helpers/auth.js";
import { sendAndWait } from "../helpers/rpc.js";

// --- Load private keys ---
const KEYS = {
  "Bettor A": process.env.PRIVATE_KEY_A,
  "Bettor B": process.env.PRIVATE_KEY_B,
  "Judge": process.env.JUDGE_PRIVATE_KEY,
} as const;

for (const [role, key] of Object.entries(KEYS)) {
  if (!key) {
    console.error(`Missing ${role} private key in .env`);
    process.exit(1);
  }
}

const FAUCET_URL = "https://clearnet-sandbox.yellow.com/faucet/requestTokens";

/**
 * Request tokens from the faucet for a given wallet address.
 */
async function requestTokens(address: string): Promise<void> {
  const response = await fetch(FAUCET_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userAddress: address }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Faucet request failed (${response.status}): ${text}`);
  }

  const data = await response.json();
  console.log(`  Faucet response:`, data);
}

/**
 * Check a wallet's unified balance by authenticating and querying the Clearnode.
 */
async function checkBalance(
  privateKey: string,
  role: string,
): Promise<void> {
  const account = privateKeyToAccount(privateKey as `0x${string}`);
  const walletClient = createWalletClient({
    account,
    chain: sepolia,
    transport: http(),
  });

  const ws = new WebSocket(CLEARNODE_WS);

  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", (e) => reject(e));
  });

  try {
    const signer = await authenticate(ws, walletClient);

    const balanceMsg = await createGetLedgerBalancesMessage(signer);
    const balanceRaw = await sendAndWait(ws, balanceMsg, "get_ledger_balances");
    const balances = parseGetLedgerBalancesResponse(balanceRaw);

    console.log(`\n  ${role} (${account.address}) balances:`);
    if (balances.params.ledgerBalances.length === 0) {
      console.log("    (no balances yet)");
    } else {
      for (const b of balances.params.ledgerBalances) {
        console.log(`    ${b.asset}: ${b.amount}`);
      }
    }
  } finally {
    ws.close();
  }
}

// --- Main ---
async function main() {
  // Step 1: Request tokens for all three wallets
  console.log("=== Requesting Test Tokens ===\n");

  for (const [role, key] of Object.entries(KEYS)) {
    const account = privateKeyToAccount(key as `0x${string}`);
    console.log(`${role}: ${account.address}`);
    try {
      await requestTokens(account.address);
    } catch (err) {
      console.error(`  Failed:`, err);
    }
  }

  // Step 2: Verify balances via Clearnode
  console.log("\n=== Checking Unified Balances ===\n");

  for (const [role, key] of Object.entries(KEYS)) {
    try {
      await checkBalance(key!, role);
    } catch (err) {
      console.error(`  Failed to check ${role} balance:`, err);
    }
    console.log();
  }

  console.log("Done! All wallets should now have ytest.usd tokens.");
}

main().catch(console.error);
