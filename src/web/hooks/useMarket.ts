/**
 * useMarket -- React hook for prediction market operations.
 *
 * Provides functions to create, list, resolve, and close markets.
 * All operations go through the Yellow Network Clearnode.
 */

import { useState, useCallback } from "react";
import {
  createAppSessionMessage,
  createGetAppSessionsMessage,
  createSubmitAppStateMessage,
  createCloseAppSessionMessage,
  parseGetAppSessionsResponse,
  RPCProtocolVersion,
  RPCChannelStatus,
  RPCAppStateIntent,
  type RPCAppDefinition,
  type RPCAppSessionAllocation,
  type RPCAppSession,
} from "@erc7824/nitrolite";
import type { Role, YellowConnection } from "./useYellow";
import { sendAndWaitBrowser } from "./useYellow";

const APP_NAME = "prediction-market";

export interface Market {
  appSessionId: `0x${string}`;
  question: string;
  outcomes: [string, string];
  betAmount: string;
  status: string;
  version: number;
}

export function useMarket(connections: Partial<Record<Role, YellowConnection>>) {
  const [markets, setMarkets] = useState<Market[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const getConn = (role: Role): YellowConnection => {
    const conn = connections[role];
    if (!conn) throw new Error(`${role} is not connected`);
    return conn;
  };

  // --- Create a new market ---
  const createMarket = useCallback(
    async (question: string, betAmount: string) => {
      setLoading(true);
      setError(null);

      try {
        const connA = getConn("bettorA");
        const connB = getConn("bettorB");
        const connJudge = getConn("judge");

        const appDefinition: RPCAppDefinition = {
          protocol: RPCProtocolVersion.NitroRPC_0_4,
          participants: [connA.address, connB.address, connJudge.address],
          weights: [1, 1, 2],
          quorum: 2,
          challenge: 3600,
          nonce: Date.now(),
          application: APP_NAME,
        };

        const allocations: RPCAppSessionAllocation[] = [
          { participant: connA.address, asset: "ytest.usd", amount: betAmount },
          { participant: connB.address, asset: "ytest.usd", amount: betAmount },
          { participant: connJudge.address, asset: "ytest.usd", amount: "0" },
        ];

        // Build message signed by Bettor A
        const sessionMsg = await createAppSessionMessage(connA.signer, {
          definition: appDefinition,
          allocations,
          session_data: JSON.stringify({
            question,
            outcomes: ["Yes", "No"],
            betAmount,
          }),
        });

        // Collect all signatures
        const msgObj = JSON.parse(sessionMsg);
        const sigB = await connB.signer(msgObj.req);
        const sigJudge = await connJudge.signer(msgObj.req);
        msgObj.sig.push(sigB);
        msgObj.sig.push(sigJudge);

        const responseRaw = await sendAndWaitBrowser(
          connA.ws,
          JSON.stringify(msgObj),
          "create_app_session",
        );
        const parsed = JSON.parse(responseRaw);
        const appSessionId = parsed.res[2].app_session_id;

        // Refresh market list
        await refreshMarkets();

        return appSessionId;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to create market";
        setError(msg);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [connections],
  );

  // --- List active markets ---
  const refreshMarkets = useCallback(async () => {
    setError(null);
    try {
      const connA = getConn("bettorA");

      const msg = await createGetAppSessionsMessage(
        connA.signer,
        connA.address,
        RPCChannelStatus.Open,
      );
      const raw = await sendAndWaitBrowser(connA.ws, msg, "get_app_sessions");
      const response = parseGetAppSessionsResponse(raw);

      const parsed: Market[] = response.params.appSessions
        .filter((s: RPCAppSession) => s.application === APP_NAME)
        .map((s: RPCAppSession) => {
          let question = "Unknown";
          let outcomes: [string, string] = ["Yes", "No"];
          let betAmount = "0";

          if (s.sessionData) {
            try {
              const data = JSON.parse(s.sessionData);
              question = data.question ?? question;
              outcomes = data.outcomes ?? outcomes;
              betAmount = data.betAmount ?? betAmount;
            } catch {
              // ignore parse errors
            }
          }

          return {
            appSessionId: s.appSessionId as `0x${string}`,
            question,
            outcomes,
            betAmount,
            status: s.status,
            version: s.version,
          };
        });

      setMarkets(parsed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to fetch markets";
      setError(msg);
    }
  }, [connections]);

  // --- Judge resolves a market ---
  const resolveMarket = useCallback(
    async (appSessionId: `0x${string}`, outcome: 0 | 1, currentVersion: number) => {
      setLoading(true);
      setError(null);

      try {
        const connA = getConn("bettorA");
        const connB = getConn("bettorB");
        const connJudge = getConn("judge");

        // Winner gets the full pot
        // We need to figure out the bet amount from the session
        // For now, use the allocations approach
        const winner = outcome === 0 ? connA.address : connB.address;
        const loser = outcome === 0 ? connB.address : connA.address;

        // We don't know the exact bet amount from the session ID alone,
        // so we look it up from our local market list
        const market = markets.find((m) => m.appSessionId === appSessionId);
        const betAmount = market?.betAmount || "1000000";
        const totalPot = (BigInt(betAmount) * 2n).toString();

        const allocations: RPCAppSessionAllocation[] = [
          { participant: winner, asset: "ytest.usd", amount: totalPot },
          { participant: loser, asset: "ytest.usd", amount: "0" },
          { participant: connJudge.address, asset: "ytest.usd", amount: "0" },
        ];

        const submitMsg = await createSubmitAppStateMessage(connJudge.signer, {
          app_session_id: appSessionId,
          intent: RPCAppStateIntent.Operate,
          version: currentVersion + 1,
          allocations,
        });

        await sendAndWaitBrowser(connJudge.ws, submitMsg, "submit_app_state");
        await refreshMarkets();
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to resolve market";
        setError(msg);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [connections, markets],
  );

  // --- Close a resolved market ---
  const closeMarket = useCallback(
    async (appSessionId: `0x${string}`, outcome: 0 | 1) => {
      setLoading(true);
      setError(null);

      try {
        const connA = getConn("bettorA");
        const connB = getConn("bettorB");
        const connJudge = getConn("judge");

        const winner = outcome === 0 ? connA.address : connB.address;
        const loser = outcome === 0 ? connB.address : connA.address;

        const market = markets.find((m) => m.appSessionId === appSessionId);
        const betAmount = market?.betAmount || "1000000";
        const totalPot = (BigInt(betAmount) * 2n).toString();

        const allocations: RPCAppSessionAllocation[] = [
          { participant: winner, asset: "ytest.usd", amount: totalPot },
          { participant: loser, asset: "ytest.usd", amount: "0" },
          { participant: connJudge.address, asset: "ytest.usd", amount: "0" },
        ];

        const closeMsg = await createCloseAppSessionMessage(connJudge.signer, {
          app_session_id: appSessionId,
          allocations,
        });

        await sendAndWaitBrowser(connJudge.ws, closeMsg, "close_app_session");
        await refreshMarkets();
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to close market";
        setError(msg);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [connections, markets],
  );

  return {
    markets,
    loading,
    error,
    createMarket,
    refreshMarkets,
    resolveMarket,
    closeMarket,
  };
}
