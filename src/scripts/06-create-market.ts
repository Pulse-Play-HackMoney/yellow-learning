/**
 * Lesson 5: Create a Prediction Market (App Session)
 *
 * An App Session is a multi-party off-chain channel with custom governance.
 * For our prediction market:
 *   - 3 participants: bettorA, bettorB, judge
 *   - Weights: [1, 1, 2] -- judge has double voting power
 *   - Quorum: 2 -- judge alone can resolve (weight 2 >= 2),
 *                   both bettors together can cooperate (1+1 = 2 >= 2),
 *                   single bettor cannot act alone (1 < 2)
 *   - Each bettor locks their bet amount from their unified balance
 *   - The judge locks 0 (they don't bet, they arbitrate)
 *
 * The market question is stored as session_data (JSON stringified).
 *
 * IMPORTANT: All participants must be authenticated with the Clearnode
 * before creating the session. The Clearnode validates that every
 * participant has an active auth session.
 */

import "dotenv/config";
import { writeFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import WebSocket from "ws";
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  createAppSessionMessage,
  parseCreateAppSessionResponse,
  RPCProtocolVersion,
  type RPCAppDefinition,
  type RPCAppSessionAllocation,
} from "@erc7824/nitrolite";
import { CLEARNODE_WS } from "../config.js";
import { authenticate } from "../helpers/auth.js";
import { sendAndWait } from "../helpers/rpc.js";
import type { MarketDefinition, MarketState } from "../market/types.js";

// --- Load keys ---
const privateKeyA = process.env.PRIVATE_KEY_A as `0x${string}`;
const privateKeyB = process.env.PRIVATE_KEY_B as `0x${string}`;
const judgeKey = process.env.JUDGE_PRIVATE_KEY as `0x${string}`;

if (!privateKeyA || !privateKeyB || !judgeKey) {
  console.error("Missing private keys in .env");
  process.exit(1);
}

const accountA = privateKeyToAccount(privateKeyA);
const accountB = privateKeyToAccount(privateKeyB);
const judgeAccount = privateKeyToAccount(judgeKey);

// --- Define the market ---
const market: MarketDefinition = {
  question: "Will ETH hit $5,000 by June 2025?",
  outcomes: ["Yes", "No"],
  resolutionDeadline: Math.floor(Date.now() / 1000) + 86400, // 24 hours from now
  judge: judgeAccount.address,
  bettorA: accountA.address,
  bettorB: accountB.address,
  betAmount: "1000000", // 1 USD (6 decimals)
};

const APP_NAME = "prediction-market";

/** Helper: open a WebSocket and wait for connection */
function openWebSocket(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(CLEARNODE_WS);
    ws.addEventListener("open", () => resolve(ws));
    ws.addEventListener("error", (e) => reject(e));
  });
}

async function main() {
  console.log("=== Creating Prediction Market ===\n");
  console.log(`Question: "${market.question}"`);
  console.log(`Outcomes: ${market.outcomes[0]} / ${market.outcomes[1]}`);
  console.log(`Bet amount: ${market.betAmount} ytest.usd (1 USD per side)`);
  console.log(`Bettor A: ${market.bettorA}`);
  console.log(`Bettor B: ${market.bettorB}`);
  console.log(`Judge:    ${market.judge}\n`);

  // --- Step 1: Authenticate ALL participants ---
  //
  // The Clearnode requires every participant listed in the app definition
  // to have an active auth session before the session can be created.

  console.log("--- Authenticating all participants ---\n");

  const authConfig = { application: APP_NAME };

  // Bettor A
  console.log("[Bettor A]");
  const wsA = await openWebSocket();
  const walletClientA = createWalletClient({
    account: accountA, chain: sepolia, transport: http(),
  });
  const signerA = await authenticate(wsA, walletClientA, authConfig);

  // Bettor B
  console.log("\n[Bettor B]");
  const wsB = await openWebSocket();
  const walletClientB = createWalletClient({
    account: accountB, chain: sepolia, transport: http(),
  });
  const signerB = await authenticate(wsB, walletClientB, authConfig);

  // Judge
  console.log("\n[Judge]");
  const wsJudge = await openWebSocket();
  const walletClientJudge = createWalletClient({
    account: judgeAccount, chain: sepolia, transport: http(),
  });
  const signerJudge = await authenticate(wsJudge, walletClientJudge, authConfig);

  // --- Step 2: Build the App Session definition ---

  const appDefinition: RPCAppDefinition = {
    protocol: RPCProtocolVersion.NitroRPC_0_4,
    participants: [market.bettorA, market.bettorB, market.judge],
    weights: [1, 1, 2],
    quorum: 2,
    challenge: 3600,
    nonce: Date.now(),
    application: APP_NAME,
  };

  const allocations: RPCAppSessionAllocation[] = [
    { participant: market.bettorA, asset: "ytest.usd", amount: market.betAmount },
    { participant: market.bettorB, asset: "ytest.usd", amount: market.betAmount },
    { participant: market.judge,   asset: "ytest.usd", amount: "0" },
  ];

  // --- Step 3: Create the app session (as Bettor A) ---

  console.log("\n--- Creating app session ---\n");

  // Build the message with Bettor A's signature
  const sessionMsg = await createAppSessionMessage(signerA, {
    definition: appDefinition,
    allocations,
    session_data: JSON.stringify({
      question: market.question,
      outcomes: market.outcomes,
      resolutionDeadline: market.resolutionDeadline,
    }),
  });

  // The message has a "sig" array with only Bettor A's signature.
  // The Clearnode needs all participants to sign.
  // We parse the message, have each participant sign the payload, and
  // append their signatures.
  const msgObj = JSON.parse(sessionMsg);
  const payload = msgObj.req;  // The raw RPC data that gets signed

  const sigB = await signerB(payload);
  const sigJudge = await signerJudge(payload);
  msgObj.sig.push(sigB);
  msgObj.sig.push(sigJudge);

  console.log(`  Collected ${msgObj.sig.length} signatures from all participants`);

  const responseRaw = await sendAndWait(wsA, JSON.stringify(msgObj), "create_app_session");
  const response = parseCreateAppSessionResponse(responseRaw);

  console.log("=== Market Created ===\n");
  console.log("App Session ID:", response.params.appSessionId);
  console.log("Version:", response.params.version);
  console.log("Status:", response.params.status);

  // --- Save market state for later scripts ---
  const marketState: MarketState = {
    appSessionId: response.params.appSessionId,
    version: response.params.version,
    status: "open",
    definition: market,
  };

  const __dirname = dirname(fileURLToPath(import.meta.url));
  const statePath = join(__dirname, "..", "..", "market-state.json");
  writeFileSync(statePath, JSON.stringify(marketState, null, 2));
  console.log(`\nMarket state saved to market-state.json`);

  console.log("\n--- What just happened ---");
  console.log(`1. All 3 participants authenticated with the Clearnode`);
  console.log(`2. Bettor A created the app session (market)`);
  console.log(`3. Each bettor's unified balance was debited ${market.betAmount} ytest.usd`);
  console.log(`4. Those funds are now escrowed in the app session`);
  console.log(`5. The judge can now resolve the market (Lesson 7)`);

  // Cleanup
  wsA.close();
  wsB.close();
  wsJudge.close();
}

main().catch(console.error);
