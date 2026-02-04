/**
 * Lesson 7: Judge Resolves the Market
 *
 * The judge submits a state update (submit_app_state) that redistributes
 * all funds to the winner. Because the judge has weight 2 and quorum is 2,
 * the judge's single signature is sufficient.
 *
 * Key rules for submit_app_state with NitroRPC/0.4:
 *   - intent: "operate" (normal state transition)
 *   - version: must be previousVersion + 1 (exactly)
 *   - allocations: the FINAL distribution, not deltas
 *
 * Usage: npx tsx src/scripts/08-resolve-market.ts [--outcome=0|1]
 *   --outcome=0  →  Bettor A wins ("Yes")
 *   --outcome=1  →  Bettor B wins ("No")
 *   Default: outcome 0 (Bettor A wins)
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
  createSubmitAppStateMessage,
  parseSubmitAppStateResponse,
  RPCAppStateIntent,
} from "@erc7824/nitrolite";
import { CLEARNODE_WS } from "../config.js";
import { authenticate } from "../helpers/auth.js";
import { sendAndWait } from "../helpers/rpc.js";
import type { MarketState } from "../market/types.js";
import { computeResolutionAllocations } from "../market/engine.js";

// --- Parse --outcome flag ---
const outcomeArg = process.argv.find((a) => a.startsWith("--outcome="));
const outcome: 0 | 1 = outcomeArg?.split("=")[1] === "1" ? 1 : 0;

// --- Load saved market state ---
const __dirname = dirname(fileURLToPath(import.meta.url));
const statePath = join(__dirname, "..", "..", "market-state.json");
const marketState: MarketState = JSON.parse(readFileSync(statePath, "utf-8"));

if (marketState.status !== "open") {
  console.error(`Market is already ${marketState.status}. Cannot resolve.`);
  process.exit(1);
}

const market = marketState.definition;
const winnerLabel = market.outcomes[outcome];
const winnerAddress = outcome === 0 ? market.bettorA : market.bettorB;

console.log("=== Resolving Market ===\n");
console.log(`Question: "${market.question}"`);
console.log(`Outcome:  ${winnerLabel} (outcome ${outcome})`);
console.log(`Winner:   ${winnerAddress}`);
console.log(`Pot:      ${(BigInt(market.betAmount) * 2n).toString()} ytest.usd\n`);

const APP_NAME = "prediction-market";

async function main() {
  // --- Authenticate as judge ---
  const judgeKey = process.env.JUDGE_PRIVATE_KEY as `0x${string}`;
  const judgeAccount = privateKeyToAccount(judgeKey);
  const walletClient = createWalletClient({
    account: judgeAccount, chain: sepolia, transport: http(),
  });

  const ws = new WebSocket(CLEARNODE_WS);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", (e) => reject(e));
  });

  try {
    console.log("Authenticating as judge...");
    const signer = await authenticate(ws, walletClient, { application: APP_NAME });

    // --- Compute resolution allocations ---
    const allocations = computeResolutionAllocations(market, outcome);

    console.log("\nResolution allocations:");
    for (const a of allocations) {
      console.log(`  ${a.participant.slice(0, 10)}...: ${a.amount} ${a.asset}`);
    }

    // --- Submit the state update ---
    //
    // Version must be previousVersion + 1.
    // Intent is "operate" -- a normal state transition.
    // The judge's weight (2) meets the quorum (2) alone.

    const newVersion = marketState.version + 1;

    console.log(`\nSubmitting state update (version ${marketState.version} → ${newVersion})...`);

    const submitMsg = await createSubmitAppStateMessage(signer, {
      app_session_id: marketState.appSessionId,
      intent: RPCAppStateIntent.Operate,
      version: newVersion,
      allocations,
      session_data: JSON.stringify({
        question: market.question,
        outcomes: market.outcomes,
        resolvedOutcome: outcome,
        resolvedAt: Math.floor(Date.now() / 1000),
      }),
    });

    const responseRaw = await sendAndWait(ws, submitMsg, "submit_app_state");
    const response = parseSubmitAppStateResponse(responseRaw);

    console.log("\n=== Market Resolved ===\n");
    console.log("App Session ID:", response.params.appSessionId);
    console.log("New version:", response.params.version);
    console.log("Status:", response.params.status);

    // --- Update saved state ---
    marketState.version = response.params.version;
    marketState.status = "resolved";
    marketState.outcome = outcome;
    writeFileSync(statePath, JSON.stringify(marketState, null, 2));
    console.log("\nMarket state updated in market-state.json");

    console.log(`\n--- Result ---`);
    console.log(`"${market.question}" → ${winnerLabel}`);
    console.log(`${(BigInt(market.betAmount) * 2n).toString()} ytest.usd → ${winnerAddress}`);
    console.log(`\nNext: run 09-close-market.ts to settle funds back to unified balances.`);
  } finally {
    ws.close();
  }
}

main().catch(console.error);
