/**
 * Lesson 6: Verify Market State
 *
 * After creating an app session (market), we can query it from any
 * participant's perspective. This script demonstrates three query types:
 *
 *   1. get_app_sessions  -- list active app sessions for a participant
 *   2. get_app_definition -- fetch the governance rules (weights, quorum, etc.)
 *   3. get_ledger_entries -- see the ledger movements (credits/debits)
 *
 * This confirms that funds were correctly locked and governance rules
 * match expectations.
 */

import "dotenv/config";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import WebSocket from "ws";
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  createGetAppSessionsMessage,
  parseGetAppSessionsResponse,
  createGetAppDefinitionMessage,
  parseGetAppDefinitionResponse,
  createGetLedgerEntriesMessage,
  parseGetLedgerEntriesResponse,
  RPCChannelStatus,
} from "@erc7824/nitrolite";
import { CLEARNODE_WS } from "../config.js";
import { authenticate } from "../helpers/auth.js";
import { sendAndWait } from "../helpers/rpc.js";
import type { MarketState } from "../market/types.js";

// --- Load saved market state ---
const __dirname = dirname(fileURLToPath(import.meta.url));
const statePath = join(__dirname, "..", "..", "market-state.json");
const marketState: MarketState = JSON.parse(readFileSync(statePath, "utf-8"));

console.log("=== Verifying Market ===\n");
console.log(`App Session ID: ${marketState.appSessionId}`);
console.log(`Question: "${marketState.definition.question}"\n`);

const APP_NAME = "prediction-market";

/** Helper: open a WebSocket and wait for connection */
function openWebSocket(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(CLEARNODE_WS);
    ws.addEventListener("open", () => resolve(ws));
    ws.addEventListener("error", (e) => reject(e));
  });
}

const WALLETS = [
  { role: "Bettor A", key: process.env.PRIVATE_KEY_A! },
  { role: "Bettor B", key: process.env.PRIVATE_KEY_B! },
  { role: "Judge", key: process.env.JUDGE_PRIVATE_KEY! },
];

async function main() {
  // --- 1. List app sessions from each participant's perspective ---
  console.log("--- App Sessions by Participant ---\n");

  for (const { role, key } of WALLETS) {
    const account = privateKeyToAccount(key as `0x${string}`);
    const walletClient = createWalletClient({
      account, chain: sepolia, transport: http(),
    });

    const ws = await openWebSocket();
    try {
      const signer = await authenticate(ws, walletClient, { application: APP_NAME });

      const msg = await createGetAppSessionsMessage(
        signer,
        account.address,
        RPCChannelStatus.Open,
      );
      const raw = await sendAndWait(ws, msg, "get_app_sessions");
      const response = parseGetAppSessionsResponse(raw);

      console.log(`\n  ${role} (${account.address}):`);
      console.log(`  Active sessions: ${response.params.appSessions.length}`);

      for (const session of response.params.appSessions) {
        console.log(`    - ${session.appSessionId.slice(0, 18)}...`);
        console.log(`      App: ${session.application}`);
        console.log(`      Status: ${session.status}`);
        console.log(`      Version: ${session.version}`);
        console.log(`      Participants: ${session.participants.length}`);
        console.log(`      Weights: [${session.weights}]  Quorum: ${session.quorum}`);
        if (session.sessionData) {
          try {
            const data = JSON.parse(session.sessionData);
            console.log(`      Question: "${data.question}"`);
          } catch {
            console.log(`      Session data: ${session.sessionData}`);
          }
        }
      }
    } finally {
      ws.close();
    }
  }

  // --- 2. Fetch the app definition for our market ---
  console.log("\n--- App Definition ---\n");

  const account = privateKeyToAccount(WALLETS[0].key as `0x${string}`);
  const walletClient = createWalletClient({
    account, chain: sepolia, transport: http(),
  });

  const ws = await openWebSocket();
  try {
    const signer = await authenticate(ws, walletClient, { application: APP_NAME });

    const defMsg = await createGetAppDefinitionMessage(
      signer,
      marketState.appSessionId,
    );
    const defRaw = await sendAndWait(ws, defMsg, "get_app_definition");
    const defResponse = parseGetAppDefinitionResponse(defRaw);

    console.log(`  Protocol: ${defResponse.params.protocol}`);
    console.log(`  Participants:`);
    defResponse.params.participants.forEach((p, i) => {
      const role = i === 0 ? "Bettor A" : i === 1 ? "Bettor B" : "Judge";
      console.log(`    [${i}] ${p} (${role}, weight: ${defResponse.params.weights[i]})`);
    });
    console.log(`  Quorum: ${defResponse.params.quorum}`);
    console.log(`  Challenge: ${defResponse.params.challenge}s`);

    // --- 3. Check ledger entries ---
    console.log("\n--- Ledger Entries ---\n");

    const ledgerMsg = await createGetLedgerEntriesMessage(
      signer,
      marketState.appSessionId,
    );
    const ledgerRaw = await sendAndWait(ws, ledgerMsg, "get_ledger_entries");
    const ledgerResponse = parseGetLedgerEntriesResponse(ledgerRaw);

    if (ledgerResponse.params.ledgerEntries.length === 0) {
      console.log("  (no ledger entries found)");
    } else {
      for (const entry of ledgerResponse.params.ledgerEntries) {
        const direction = entry.credit !== "0" ? "CREDIT" : "DEBIT";
        const amount = entry.credit !== "0" ? entry.credit : entry.debit;
        console.log(`  ${direction} ${amount} ${entry.asset} | ${entry.participant.slice(0, 10)}... | type: ${entry.accountType}`);
      }
    }
  } finally {
    ws.close();
  }

  // --- Summary ---
  console.log("\n=== Market Summary ===\n");
  console.log(`Question:     "${marketState.definition.question}"`);
  console.log(`Outcomes:     ${marketState.definition.outcomes.join(" / ")}`);
  console.log(`Bet per side: ${marketState.definition.betAmount} ytest.usd`);
  console.log(`Total pot:    ${(BigInt(marketState.definition.betAmount) * 2n).toString()} ytest.usd`);
  console.log(`Status:       ${marketState.status}`);
  console.log(`Version:      ${marketState.version}`);
  console.log(`\nThe market is open and ready for the judge to resolve.`);
}

main().catch(console.error);
