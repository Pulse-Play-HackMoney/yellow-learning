/**
 * Lesson 9: Session Keys for Automation
 *
 * Session keys let you delegate signing authority with constraints.
 * In production, the judge would run an automated service with a session
 * key that has spending limits and auto-expires.
 *
 * This script demonstrates the full session key lifecycle:
 *   1. Authenticate with explicit session key parameters
 *   2. List active session keys
 *   3. Use a session key for signing (submit_app_state)
 *   4. Revoke a session key
 *   5. Verify revocation
 */

import "dotenv/config";
import WebSocket from "ws";
import { createWalletClient, http } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  createAuthRequestMessage,
  createAuthVerifyMessageFromChallenge,
  createEIP712AuthMessageSigner,
  createECDSAMessageSigner,
  parseAuthChallengeResponse,
  parseAuthVerifyResponse,
  createGetSessionKeysMessage,
  parseGetSessionKeysResponse,
  createRevokeSessionKeyMessage,
  type MessageSigner,
} from "@erc7824/nitrolite";
import { CLEARNODE_WS } from "../config.js";
import { sendAndWait } from "../helpers/rpc.js";

const APP_NAME = "prediction-market";

/** Helper: open a WebSocket and wait for connection */
function openWebSocket(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(CLEARNODE_WS);
    ws.addEventListener("open", () => resolve(ws));
    ws.addEventListener("error", (e) => reject(e));
  });
}

/**
 * Authenticate with explicit control over session key parameters.
 * Unlike our helpers/auth.ts, this exposes all the session key details
 * so you can see exactly what's happening.
 */
async function authenticateWithDetails(
  ws: WebSocket,
  walletClient: ReturnType<typeof createWalletClient>,
  opts: {
    application: string;
    scope: string;
    allowances: { asset: string; amount: string }[];
    expireSeconds: number;
  },
): Promise<{ signer: MessageSigner; sessionKeyAddress: `0x${string}`; sessionPrivateKey: `0x${string}` }> {
  const account = walletClient.account;
  if (!account) throw new Error("WalletClient must have an account");

  // Generate a fresh ephemeral session key
  const sessionPrivateKey = generatePrivateKey();
  const sessionAccount = privateKeyToAccount(sessionPrivateKey);
  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + opts.expireSeconds);

  console.log(`\n  Session key address: ${sessionAccount.address}`);
  console.log(`  Application: ${opts.application}`);
  console.log(`  Scope: ${opts.scope}`);
  console.log(`  Expires in: ${opts.expireSeconds}s`);
  console.log(`  Allowances: ${opts.allowances.map((a) => `${a.amount} ${a.asset}`).join(", ")}`);

  // Step 1: auth_request
  const authRequestMsg = await createAuthRequestMessage({
    address: account.address,
    session_key: sessionAccount.address,
    application: opts.application,
    allowances: opts.allowances,
    expires_at: expiresAt,
    scope: opts.scope,
  });
  const challengeRaw = await sendAndWait(ws, authRequestMsg, "auth_challenge");
  const challengeResponse = parseAuthChallengeResponse(challengeRaw);

  // Step 2: Sign challenge with EIP-712
  const eip712Signer = createEIP712AuthMessageSigner(
    walletClient,
    {
      scope: opts.scope,
      session_key: sessionAccount.address,
      expires_at: expiresAt,
      allowances: opts.allowances,
    },
    { name: opts.application },
  );

  const verifyMsg = await createAuthVerifyMessageFromChallenge(
    eip712Signer,
    challengeResponse.params.challengeMessage,
  );
  const verifyRaw = await sendAndWait(ws, verifyMsg, "auth_verify");
  const verifyResponse = parseAuthVerifyResponse(verifyRaw);

  if (!verifyResponse.params.success) {
    throw new Error("Auth failed");
  }

  console.log(`  Authenticated successfully!`);

  return {
    signer: createECDSAMessageSigner(sessionPrivateKey),
    sessionKeyAddress: sessionAccount.address,
    sessionPrivateKey,
  };
}

async function main() {
  const judgeKey = process.env.JUDGE_PRIVATE_KEY as `0x${string}`;
  const judgeAccount = privateKeyToAccount(judgeKey);
  const walletClient = createWalletClient({
    account: judgeAccount, chain: sepolia, transport: http(),
  });

  console.log("=== Session Key Lifecycle Demo ===");
  console.log(`\nWallet: ${judgeAccount.address}`);

  // =========================================================
  // Step 1: Create a session key with specific constraints
  // =========================================================

  console.log("\n--- Step 1: Create Session Key with Constraints ---");

  const ws1 = await openWebSocket();
  const { signer: signer1, sessionKeyAddress: key1Address } =
    await authenticateWithDetails(ws1, walletClient, {
      application: APP_NAME,
      scope: "console",
      allowances: [
        { asset: "ytest.usd", amount: "5000000" }, // Max 5 USD spending limit
      ],
      expireSeconds: 300, // Expires in 5 minutes
    });

  // =========================================================
  // Step 2: Create a SECOND session key (different constraints)
  // =========================================================

  console.log("\n--- Step 2: Create Second Session Key ---");

  const ws2 = await openWebSocket();
  const { signer: signer2, sessionKeyAddress: key2Address } =
    await authenticateWithDetails(ws2, walletClient, {
      application: APP_NAME,
      scope: "console",
      allowances: [
        { asset: "ytest.usd", amount: "1000000" }, // Max 1 USD
      ],
      expireSeconds: 60, // Expires in 1 minute
    });

  // =========================================================
  // Step 3: List all active session keys
  // =========================================================

  console.log("\n--- Step 3: List Active Session Keys ---\n");

  const listMsg = await createGetSessionKeysMessage(signer1);
  const listRaw = await sendAndWait(ws1, listMsg, "get_session_keys");
  const listResponse = parseGetSessionKeysResponse(listRaw);

  console.log(`  Total active session keys: ${listResponse.params.sessionKeys.length}\n`);

  for (const sk of listResponse.params.sessionKeys) {
    console.log(`  Key: ${sk.sessionKey}`);
    console.log(`    Application: ${sk.application}`);
    console.log(`    Scope: ${sk.scope ?? "(none)"}`);
    console.log(`    Expires: ${sk.expiresAt}`);
    console.log(`    Allowances:`);
    for (const a of sk.allowances) {
      console.log(`      ${a.asset}: ${a.used}/${a.allowance} used`);
    }
    console.log();
  }

  // =========================================================
  // Step 4: Revoke the second session key
  // =========================================================
  //
  // Each session key can only revoke itself (or be revoked from
  // the connection it was created on). We use signer2 on ws2.

  console.log("--- Step 4: Revoke Second Session Key ---\n");
  console.log(`  Revoking key: ${key2Address}`);

  const revokeMsg = await createRevokeSessionKeyMessage(signer2, key2Address);
  const revokeRaw = await sendAndWait(ws2, revokeMsg, "revoke_session_key");

  // Parse manually since there's no parseRevokeSessionKeyResponse
  const revokeResponse = JSON.parse(revokeRaw);
  const revokedKey = revokeResponse.res?.[2]?.session_key;
  console.log(`  Revoked: ${revokedKey}`);

  // =========================================================
  // Step 5: Verify revocation by listing keys again
  // =========================================================

  console.log("\n--- Step 5: Verify Revocation ---\n");

  const listMsg2 = await createGetSessionKeysMessage(signer1);
  const listRaw2 = await sendAndWait(ws1, listMsg2, "get_session_keys");
  const listResponse2 = parseGetSessionKeysResponse(listRaw2);

  console.log(`  Active session keys: ${listResponse2.params.sessionKeys.length}`);

  const stillExists = listResponse2.params.sessionKeys.some(
    (sk) => sk.sessionKey.toLowerCase() === key2Address.toLowerCase(),
  );
  console.log(`  Key ${key2Address.slice(0, 10)}... still active: ${stillExists}`);

  // =========================================================
  // Summary
  // =========================================================

  console.log("\n=== Session Key Summary ===\n");
  console.log("Session keys allow delegated signing with constraints:");
  console.log("  - Spending limits (allowances) cap how much can be spent");
  console.log("  - Expiration times auto-revoke keys after a period");
  console.log("  - Revocation lets you immediately invalidate a key");
  console.log("  - Multiple keys can be active simultaneously");
  console.log("\nIn production, the judge could run an automated service");
  console.log("with a session key that has tight spending limits and");
  console.log("auto-expires, reducing risk if the key is compromised.");

  // Cleanup
  ws1.close();
  ws2.close();
}

main().catch(console.error);
