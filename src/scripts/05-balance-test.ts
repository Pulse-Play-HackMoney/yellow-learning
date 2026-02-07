/**
 * Lesson 4 (Part 2): Check Unified Balances
 *
 * After creating a channel (or receiving faucet tokens), check each wallet's
 * unified balance. The unified balance is the off-chain aggregate of all
 * your funds available for use in app sessions.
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

const WALLETS = [
  { role: "Bettor A", key: process.env.PRIVATE_KEY_A },
  { role: "Bettor B", key: process.env.PRIVATE_KEY_B },
  { role: "Judge", key: process.env.JUDGE_PRIVATE_KEY },
] as const;

async function checkBalance(role: string, privateKey: string): Promise<void> {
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

  const ws2 = new WebSocket(CLEARNODE_WS);
  await new Promise<void>((resolve, reject) => {
    ws2.addEventListener("open", () => resolve());
    ws2.addEventListener("error", (e) => reject(e));
  });

  try {
    const signer = await authenticate(ws, walletClient);

    const msg = await createGetLedgerBalancesMessage(signer);
    const raw = await sendAndWait(ws2, msg, "get_ledger_balances");
    const response = parseGetLedgerBalancesResponse(raw);

    console.log(`${role} (${account.address}):`);
    if (response.params.ledgerBalances.length === 0) {
      console.log("  (no balances)");
    } else {
      for (const b of response.params.ledgerBalances) {
        console.log(`  ${b.asset}: ${b.amount}`);
      }
    }
  } finally {
    ws.close();
    ws2.close();
  }
}

async function main() {
  console.log("=== Unified Balances ===\n");

  for (const { role, key } of WALLETS) {
    if (!key) {
      console.log(`${role}: (missing private key in .env)`);
      continue;
    }
    await checkBalance(role, key);
    console.log();
  }
}

main().catch(console.error);
