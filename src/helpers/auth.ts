/**
 * Reusable 3-step authentication flow for Yellow Network.
 *
 * 1. auth_request  -- register a session key with the Clearnode
 * 2. auth_challenge -- Clearnode responds with a challenge string
 * 3. auth_verify   -- sign the challenge with EIP-712 using the main wallet
 *
 * After auth, subsequent messages are signed with the lightweight session key
 * (via the returned MessageSigner), not the main wallet.
 */

import type WebSocket from "ws";
import {
  createAuthRequestMessage,
  createAuthVerifyMessageFromChallenge,
  createEIP712AuthMessageSigner,
  createECDSAMessageSigner,
  parseAuthChallengeResponse,
  parseAuthVerifyResponse,
  type MessageSigner,
} from "@erc7824/nitrolite";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { WalletClient } from "viem";
import { sendAndWait } from "./rpc.js";

/** Auth parameters shared between request and EIP-712 signer */
interface AuthConfig {
  scope: string;
  application: string;
  allowances: { asset: string; amount: string }[];
  expireSeconds: number;
}

const DEFAULT_AUTH_CONFIG: AuthConfig = {
  scope: "console",
  application: "yellow-quickstart",
  allowances: [{ asset: "ytest.usd", amount: "1000000000" }],
  expireSeconds: 3600, // 1 hour
};

/**
 * Authenticate a wallet with the Clearnode.
 *
 * @param ws - An open WebSocket connection
 * @param walletClient - A viem WalletClient with the main wallet's account
 * @param config - Optional auth config overrides
 * @returns A MessageSigner function that signs messages with the session key
 */
export async function authenticate(
  ws: WebSocket,
  walletClient: WalletClient,
  config: Partial<AuthConfig> = {},
): Promise<MessageSigner> {
  const opts = { ...DEFAULT_AUTH_CONFIG, ...config };
  const account = walletClient.account;
  if (!account) {
    throw new Error("WalletClient must have an account attached");
  }

  // --- Step 1: Generate a session key and send auth_request ---

  // The session key is a fresh ephemeral key used for signing messages after auth.
  // This avoids prompting the main wallet for every single RPC call.
  const sessionPrivateKey = generatePrivateKey();
  const sessionAccount = privateKeyToAccount(sessionPrivateKey);

  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + opts.expireSeconds);

  const authParams = {
    address: account.address,
    session_key: sessionAccount.address,
    application: opts.application,
    allowances: opts.allowances,
    expires_at: expiresAt,
    scope: opts.scope,
  };

  console.log(`  Sending auth_request for ${account.address}...`);
  const authRequestMsg = await createAuthRequestMessage(authParams);

  // --- Step 2: Wait for auth_challenge response ---

  const challengeRaw = await sendAndWait(ws, authRequestMsg, "auth_challenge");
  const challengeResponse = parseAuthChallengeResponse(challengeRaw);
  const challenge = challengeResponse.params.challengeMessage;

  console.log(`  Received challenge, signing with EIP-712...`);

  // --- Step 3: Sign challenge and send auth_verify ---

  // The EIP-712 signer uses the MAIN wallet to sign the challenge.
  // This proves to the Clearnode that you own the wallet address.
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
    challenge,
  );

  const verifyRaw = await sendAndWait(ws, verifyMsg, "auth_verify");
  const verifyResponse = parseAuthVerifyResponse(verifyRaw);

  if (!verifyResponse.params.success) {
    throw new Error("Authentication failed: auth_verify returned success=false");
  }

  console.log(`  Authenticated! Session key: ${sessionAccount.address}`);

  // Return a signer that uses the session key for all subsequent messages
  return createECDSAMessageSigner(sessionPrivateKey);
}
