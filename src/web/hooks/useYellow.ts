/**
 * useYellow -- React hook for Yellow Network WebSocket + auth.
 *
 * Manages WebSocket connections and authentication for all three
 * wallets (Bettor A, Bettor B, Judge). In the browser, we use
 * the native WebSocket API (no `ws` package needed).
 *
 * NOTE: Using private keys in the browser is for demo only.
 * In production, you'd use a browser wallet (MetaMask, etc.).
 */

import { useState, useCallback, useRef } from "react";
import { createWalletClient, http } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  createAuthRequestMessage,
  createAuthVerifyMessageFromChallenge,
  createEIP712AuthMessageSigner,
  createECDSAMessageSigner,
  type MessageSigner,
} from "@erc7824/nitrolite";

const CLEARNODE_WS = "wss://clearnet-sandbox.yellow.com/ws";
const APP_NAME = "prediction-market";

export type Role = "bettorA" | "bettorB" | "judge";

export interface WalletInfo {
  address: `0x${string}`;
  privateKey: `0x${string}`;
}

export interface YellowConnection {
  ws: WebSocket;
  signer: MessageSigner;
  address: `0x${string}`;
}

/** Parse response from raw WebSocket message */
function parseWsMessage(raw: string): { method: string; params: Record<string, unknown> } {
  const parsed = JSON.parse(raw);
  const msg = parsed.res || parsed.req;
  return { method: msg?.[1] ?? "", params: msg?.[2] ?? {} };
}

/** Promise-based send/wait for browser WebSocket */
export function sendAndWaitBrowser(
  ws: WebSocket,
  message: string,
  expectedMethod: string,
  timeoutMs = 15_000,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      ws.removeEventListener("message", handler);
      reject(new Error(`Timed out waiting for '${expectedMethod}'`));
    }, timeoutMs);

    function handler(event: MessageEvent) {
      const raw = String(event.data);
      try {
        const { method } = parseWsMessage(raw);
        if (method === "error") {
          clearTimeout(timeout);
          ws.removeEventListener("message", handler);
          const parsed = JSON.parse(raw);
          reject(new Error(`RPC error: ${JSON.stringify(parsed.res?.[2])}`));
          return;
        }
        if (method !== expectedMethod) return;
      } catch {
        return;
      }
      clearTimeout(timeout);
      ws.removeEventListener("message", handler);
      resolve(raw);
    }

    ws.addEventListener("message", handler);
    ws.send(message);
  });
}

/** Open a browser WebSocket and wait for connection */
function openWs(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(CLEARNODE_WS);
    ws.addEventListener("open", () => resolve(ws));
    ws.addEventListener("error", () => reject(new Error("WebSocket connection failed")));
  });
}

/** Authenticate a wallet with the Clearnode (browser version) */
async function authenticateBrowser(
  ws: WebSocket,
  privateKey: `0x${string}`,
): Promise<{ signer: MessageSigner; address: `0x${string}` }> {
  const account = privateKeyToAccount(privateKey);
  const walletClient = createWalletClient({
    account,
    chain: sepolia,
    transport: http(),
  });

  const sessionPrivateKey = generatePrivateKey();
  const sessionAccount = privateKeyToAccount(sessionPrivateKey);
  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + 3600);
  const allowances = [{ asset: "ytest.usd", amount: "1000000000" }];
  const scope = "console";

  // Step 1: auth_request
  const authRequestMsg = await createAuthRequestMessage({
    address: account.address,
    session_key: sessionAccount.address,
    application: APP_NAME,
    allowances,
    expires_at: expiresAt,
    scope,
  });

  const challengeRaw = await sendAndWaitBrowser(ws, authRequestMsg, "auth_challenge");
  const challengeParsed = JSON.parse(challengeRaw);
  const challenge = challengeParsed.res[2].challenge_message;

  // Step 2: Sign challenge with EIP-712
  const eip712Signer = createEIP712AuthMessageSigner(
    walletClient,
    { scope, session_key: sessionAccount.address, expires_at: expiresAt, allowances },
    { name: APP_NAME },
  );

  const verifyMsg = await createAuthVerifyMessageFromChallenge(eip712Signer, challenge);
  const verifyRaw = await sendAndWaitBrowser(ws, verifyMsg, "auth_verify");
  const verifyParsed = JSON.parse(verifyRaw);

  if (!verifyParsed.res[2].success) {
    throw new Error("Authentication failed");
  }

  return {
    signer: createECDSAMessageSigner(sessionPrivateKey),
    address: account.address,
  };
}

// --- The Hook ---

export function useYellow() {
  const [connections, setConnections] = useState<Partial<Record<Role, YellowConnection>>>({});
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const connectingRef = useRef(false);

  const wallets: Record<Role, WalletInfo> = {
    bettorA: {
      address: privateKeyToAccount(import.meta.env.VITE_PRIVATE_KEY_A as `0x${string}`).address,
      privateKey: import.meta.env.VITE_PRIVATE_KEY_A as `0x${string}`,
    },
    bettorB: {
      address: privateKeyToAccount(import.meta.env.VITE_PRIVATE_KEY_B as `0x${string}`).address,
      privateKey: import.meta.env.VITE_PRIVATE_KEY_B as `0x${string}`,
    },
    judge: {
      address: privateKeyToAccount(import.meta.env.VITE_JUDGE_PRIVATE_KEY as `0x${string}`).address,
      privateKey: import.meta.env.VITE_JUDGE_PRIVATE_KEY as `0x${string}`,
    },
  };

  const connectAll = useCallback(async () => {
    if (connectingRef.current) return;
    connectingRef.current = true;
    setConnecting(true);
    setError(null);

    try {
      const result: Partial<Record<Role, YellowConnection>> = {};

      for (const role of ["bettorA", "bettorB", "judge"] as Role[]) {
        const ws = await openWs();
        const { signer, address } = await authenticateBrowser(ws, wallets[role].privateKey);
        result[role] = { ws, signer, address };
      }

      setConnections(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connection failed");
    } finally {
      setConnecting(false);
      connectingRef.current = false;
    }
  }, []);

  const disconnect = useCallback(() => {
    Object.values(connections).forEach((conn) => conn?.ws.close());
    setConnections({});
  }, [connections]);

  const isConnected = Object.keys(connections).length === 3;

  return {
    wallets,
    connections,
    isConnected,
    connecting,
    error,
    connectAll,
    disconnect,
  };
}
