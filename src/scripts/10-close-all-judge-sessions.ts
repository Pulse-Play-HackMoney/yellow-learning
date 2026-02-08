/**
 * Close All Judge App Sessions
 *
 * Fetches all active app sessions for the judge and closes those that have
 * been resolved. Useful for batch-settling multiple prediction markets.
 *
 * Only sessions with status "resolved" (sessionData.resolvedOutcome set) can
 * be closed. Open sessions must be resolved first via 08-resolve-market.ts.
 *
 * Usage: npx tsx src/scripts/10-close-all-judge-sessions.ts [--dry-run]
 *   --dry-run  List sessions without closing them
 */

import "dotenv/config";
import WebSocket from "ws";
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  createGetAppSessionsMessage,
  parseGetAppSessionsResponse,
  createGetLedgerEntriesMessage,
  parseGetLedgerEntriesResponse,
  createCloseAppSessionMessage,
  parseCloseAppSessionResponse,
  RPCChannelStatus,
  MessageSigner,
} from "@erc7824/nitrolite";
import { CLEARNODE_WS } from "../config.js";
import { authenticate } from "../helpers/auth.js";
import { sendAndWait } from "../helpers/rpc.js";
import { computeResolutionAllocations } from "../market/engine.js";
import type { MarketDefinition } from "../market/types.js";

const APP_NAME = "pulse-play";
const DEFAULT_BET_AMOUNT = "1000000";

/** Helper: open a WebSocket and wait for connection */
function openWebSocket(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(CLEARNODE_WS);
    ws.addEventListener("open", () => resolve(ws));
    ws.addEventListener("error", (e) => reject(e));
  });
}

interface ParsedSession {
  appSessionId: `0x${string}`;
  status: string;
  version: number;
  participants: readonly `0x${string}`[];
  sessionData: Record<string, unknown> | null;
  question?: string;
  outcome?: 0 | 1;
  betAmount: string;
}

/**
 * Parse session data and determine if the session is resolved.
 * Extracts betAmount from sessionData or uses default.
 */
function parseSession(session: {
  appSessionId: string;
  status: string;
  version: number;
  participants: readonly string[];
  sessionData?: string;
}): ParsedSession {
  let sessionData: Record<string, unknown> | null = null;
  let question: string | undefined;
  let outcome: 0 | 1 | undefined;
  let betAmount = DEFAULT_BET_AMOUNT;

  if (session.sessionData) {
    try {
      sessionData = JSON.parse(session.sessionData) as Record<string, unknown>;
      question = sessionData?.question as string | undefined;
      const resolved = sessionData?.resolvedOutcome;
      if (typeof resolved === "number" && (resolved === 0 || resolved === 1)) {
        outcome = resolved as 0 | 1;
      }
      if (typeof sessionData?.betAmount === "string") {
        betAmount = sessionData.betAmount;
      }
    } catch {
      // Ignore parse errors
    }
  }

  return {
    appSessionId: session.appSessionId as `0x${string}`,
    status: session.status,
    version: session.version,
    participants: session.participants as readonly `0x${string}`[],
    sessionData,
    question,
    outcome,
    betAmount,
  };
}

/**
 * Infer betAmount from ledger entries (initial credits) when not in sessionData.
 */
async function getBetAmountFromLedger(
  ws: WebSocket,
  signer: MessageSigner,
  appSessionId: `0x${string}`,
  bettorA: `0x${string}`,
): Promise<string> {
  const msg = await createGetLedgerEntriesMessage(signer, appSessionId);
  const raw = await sendAndWait(ws, msg, "get_ledger_entries");
  const response = parseGetLedgerEntriesResponse(raw);

  for (const entry of response.params.ledgerEntries) {
    if (entry.participant === bettorA && entry.credit !== "0" && entry.asset === "ytest.usd") {
      return entry.credit;
    }
  }
  return DEFAULT_BET_AMOUNT;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");

  const judgeKey = process.env.JUDGE_PRIVATE_KEY;
  if (!judgeKey) {
    console.error("Missing JUDGE_PRIVATE_KEY in .env");
    process.exit(1);
  }

  const judgeAccount = privateKeyToAccount(judgeKey as `0x${string}`);
  const walletClient = createWalletClient({
    account: judgeAccount,
    chain: sepolia,
    transport: http(),
  });

  console.log("=== Close All Judge App Sessions ===\n");
  if (dryRun) {
    console.log("(DRY RUN - no sessions will be closed)\n");
  }

  const ws = await openWebSocket();
  try {
    const signer = await authenticate(ws, walletClient, { application: APP_NAME });

    // --- 1. Fetch all app sessions for the judge ---
    const msg = await createGetAppSessionsMessage(
      signer,
      judgeAccount.address,
      RPCChannelStatus.Open,
    );
    const raw = await sendAndWait(ws, msg, "get_app_sessions");
    const response = parseGetAppSessionsResponse(raw);

    const predictionMarkets = response.params.appSessions.filter(
      (s) => s.application === APP_NAME,
    );

    console.log(`Found ${predictionMarkets.length} prediction-market session(s) for judge.\n`);

    if (predictionMarkets.length === 0) {
      console.log("No sessions to process.");
      return;
    }

    const resolvedSessions: ParsedSession[] = [];
    const openSessions: ParsedSession[] = [];

    for (const s of predictionMarkets) {
      const parsed = parseSession(s);
      if (parsed.outcome !== undefined) {
        resolvedSessions.push(parsed);
      } else {
        openSessions.push(parsed);
      }
    }

    if (openSessions.length > 0) {
      console.log("--- Open (not resolved) - skipped ---");
      for (const s of openSessions) {
        console.log(`  ${s.appSessionId.slice(0, 18)}... | "${s.question ?? "?"}"`);
      }
      console.log("");
    }

    if (resolvedSessions.length === 0) {
      console.log("No resolved sessions to close.");
      return;
    }

    console.log(`--- Resolved - will close (${resolvedSessions.length}) ---\n`);

    for (const session of resolvedSessions) {
      if (session.participants.length !== 3) {
        console.warn(`  Skipping ${session.appSessionId.slice(0, 18)}...: expected 3 participants, got ${session.participants.length}\n`);
        continue;
      }
      const [bettorA, bettorB, judge] = session.participants;

      // Use betAmount from sessionData, or infer from ledger if script-created market
      let betAmount = session.betAmount;
      if (betAmount === DEFAULT_BET_AMOUNT && session.sessionData?.betAmount == null) {
        betAmount = await getBetAmountFromLedger(ws, signer, session.appSessionId, bettorA);
      }

      const market: MarketDefinition = {
        question: session.question ?? "Unknown",
        outcomes: ["Yes", "No"],
        resolutionDeadline: 0,
        judge,
        bettorA,
        bettorB,
        betAmount,
      };

      const allocations = computeResolutionAllocations(market, session.outcome!);

      console.log(`Closing: ${session.appSessionId.slice(0, 18)}...`);
      console.log(`  Question: "${session.question ?? "?"}"`);
      console.log(`  Outcome: ${session.outcome} | Pot: ${(BigInt(betAmount) * 2n).toString()} ytest.usd`);

      if (dryRun) {
        console.log("  [dry-run: skipped]\n");
        continue;
      }

      const closeMsg = await createCloseAppSessionMessage(signer, {
        app_session_id: session.appSessionId,
        allocations,
      });

      const responseRaw = await sendAndWait(ws, closeMsg, "close_app_session");
      const closeResponse = parseCloseAppSessionResponse(responseRaw);

      console.log(`  Status: ${closeResponse.params.status} | Version: ${closeResponse.params.version}\n`);
    }

    if (!dryRun && resolvedSessions.length > 0) {
      console.log(`=== Closed ${resolvedSessions.length} session(s) ===`);
    }
  } finally {
    ws.close();
  }
}

main().catch(console.error);
