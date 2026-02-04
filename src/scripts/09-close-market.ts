/**
 * Lesson 8: Close & Settle the Market
 *
 * After the judge resolves the market (submit_app_state), the session
 * must be CLOSED to actually move funds back to unified balances.
 *
 * The close allocations must match the last submit_app_state allocations.
 * The judge can close alone (weight 2 >= quorum 2).
 *
 * After closing:
 *   - Winner's unified balance increases by the pot
 *   - Loser's unified balance stays the same (their bet was lost)
 *   - The app session status becomes "closed"
 */

import "dotenv/config";
import { readFileSync, writeFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import WebSocket from "ws";
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  createCloseAppSessionMessage,
  parseCloseAppSessionResponse,
  createGetLedgerBalancesMessage,
  parseGetLedgerBalancesResponse,
} from "@erc7824/nitrolite";
import { CLEARNODE_WS } from "../config.js";
import { authenticate } from "../helpers/auth.js";
import { sendAndWait } from "../helpers/rpc.js";
import type { MarketState } from "../market/types.js";
import { computeResolutionAllocations } from "../market/engine.js";

// --- Load saved market state ---
const __dirname = dirname(fileURLToPath(import.meta.url));
const statePath = join(__dirname, "..", "..", "market-state.json");
const marketState: MarketState = JSON.parse(readFileSync(statePath, "utf-8"));

if (marketState.status !== "resolved") {
  console.error(`Market status is "${marketState.status}". Must be "resolved" to close.`);
  console.error("Run 08-resolve-market.ts first.");
  process.exit(1);
}

if (marketState.outcome === undefined) {
  console.error("No outcome recorded. Run 08-resolve-market.ts first.");
  process.exit(1);
}

const market = marketState.definition;
const outcome = marketState.outcome;
const winnerLabel = market.outcomes[outcome];
const winnerAddress = outcome === 0 ? market.bettorA : market.bettorB;
const loserAddress = outcome === 0 ? market.bettorB : market.bettorA;

console.log("=== Closing & Settling Market ===\n");
console.log(`Question: "${market.question}"`);
console.log(`Result:   ${winnerLabel} (outcome ${outcome})`);
console.log(`Winner:   ${winnerAddress}`);

const APP_NAME = "prediction-market";

/** Helper: open a WebSocket and wait for connection */
function openWebSocket(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(CLEARNODE_WS);
    ws.addEventListener("open", () => resolve(ws));
    ws.addEventListener("error", (e) => reject(e));
  });
}

/** Check a wallet's unified balance */
async function getBalance(privateKey: string): Promise<string> {
  const account = privateKeyToAccount(privateKey as `0x${string}`);
  const walletClient = createWalletClient({
    account, chain: sepolia, transport: http(),
  });
  const ws = await openWebSocket();
  try {
    const signer = await authenticate(ws, walletClient, { application: APP_NAME });
    const msg = await createGetLedgerBalancesMessage(signer);
    const raw = await sendAndWait(ws, msg, "get_ledger_balances");
    const response = parseGetLedgerBalancesResponse(raw);
    const usd = response.params.ledgerBalances.find((b) => b.asset === "ytest.usd");
    return usd?.amount ?? "0";
  } finally {
    ws.close();
  }
}

async function main() {
  // --- Record balances BEFORE closing ---
  console.log("\n--- Balances Before Close ---\n");

  const balanceBefore = {
    bettorA: await getBalance(process.env.PRIVATE_KEY_A!),
    bettorB: await getBalance(process.env.PRIVATE_KEY_B!),
    judge: await getBalance(process.env.JUDGE_PRIVATE_KEY!),
  };
  console.log(`  Bettor A: ${balanceBefore.bettorA}`);
  console.log(`  Bettor B: ${balanceBefore.bettorB}`);
  console.log(`  Judge:    ${balanceBefore.judge}`);

  // --- Close the app session as judge ---
  console.log("\n--- Closing App Session ---\n");

  const judgeKey = process.env.JUDGE_PRIVATE_KEY as `0x${string}`;
  const judgeAccount = privateKeyToAccount(judgeKey);
  const walletClient = createWalletClient({
    account: judgeAccount, chain: sepolia, transport: http(),
  });

  const ws = await openWebSocket();
  try {
    const signer = await authenticate(ws, walletClient, { application: APP_NAME });

    // The close allocations must match the last submit_app_state allocations
    const allocations = computeResolutionAllocations(market, outcome);

    const closeMsg = await createCloseAppSessionMessage(signer, {
      app_session_id: marketState.appSessionId,
      allocations,
    });

    const responseRaw = await sendAndWait(ws, closeMsg, "close_app_session");
    const response = parseCloseAppSessionResponse(responseRaw);

    console.log("App Session ID:", response.params.appSessionId);
    console.log("Final version:", response.params.version);
    console.log("Status:", response.params.status);
  } finally {
    ws.close();
  }

  // --- Record balances AFTER closing ---
  console.log("\n--- Balances After Close ---\n");

  const balanceAfter = {
    bettorA: await getBalance(process.env.PRIVATE_KEY_A!),
    bettorB: await getBalance(process.env.PRIVATE_KEY_B!),
    judge: await getBalance(process.env.JUDGE_PRIVATE_KEY!),
  };
  console.log(`  Bettor A: ${balanceAfter.bettorA}`);
  console.log(`  Bettor B: ${balanceAfter.bettorB}`);
  console.log(`  Judge:    ${balanceAfter.judge}`);

  // --- Settlement summary ---
  const diffA = BigInt(balanceAfter.bettorA) - BigInt(balanceBefore.bettorA);
  const diffB = BigInt(balanceAfter.bettorB) - BigInt(balanceBefore.bettorB);

  console.log("\n=== Settlement Summary ===\n");
  console.log(`Bettor A: ${diffA >= 0n ? "+" : ""}${diffA} ytest.usd`);
  console.log(`Bettor B: ${diffB >= 0n ? "+" : ""}${diffB} ytest.usd`);
  console.log(`\nWinner (${winnerLabel}): received ${(BigInt(market.betAmount) * 2n).toString()} ytest.usd`);

  // --- Update saved state ---
  marketState.status = "closed";
  writeFileSync(statePath, JSON.stringify(marketState, null, 2));
  console.log("\nMarket state updated to 'closed' in market-state.json");
  console.log("\nThe full prediction market lifecycle is complete!");
}

main().catch(console.error);
