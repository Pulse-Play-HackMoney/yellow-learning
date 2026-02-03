/**
 * Lesson 2: Authenticate with the Yellow Network Clearnode
 *
 * This script demonstrates the 3-step auth handshake:
 *   1. auth_request  -- send wallet address + session key
 *   2. auth_challenge -- receive a challenge to prove wallet ownership
 *   3. auth_verify   -- sign the challenge with EIP-712
 *
 * After auth, you have a MessageSigner that signs all future messages
 * with a lightweight session key instead of your main wallet.
 */

import "dotenv/config";
import WebSocket from "ws";
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { CLEARNODE_WS } from "../config.js";
import { authenticate } from "../helpers/auth.js";

// --- Load private key from .env ---
const privateKeyA = process.env.PRIVATE_KEY_A;
if (!privateKeyA) {
  console.error("Missing PRIVATE_KEY_A in .env file.");
  console.error("Copy .env.example to .env and fill in your private keys.");
  console.error(
    "\nTo generate a test key, run:\n" +
    '  node -e "console.log(\'0x\' + require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
  );
  process.exit(1);
}

// --- Create a viem WalletClient ---
// This represents the main wallet. EIP-712 signatures use this to prove ownership.
const account = privateKeyToAccount(privateKeyA as `0x${string}`);
const walletClient = createWalletClient({
  account,
  chain: sepolia,
  transport: http(),
});

console.log(`Wallet address: ${account.address}\n`);
console.log(`Connecting to Clearnode at ${CLEARNODE_WS}...\n`);

const ws = new WebSocket(CLEARNODE_WS);

ws.addEventListener("open", async () => {
  console.log("WebSocket connected!\n");

  try {
    // authenticate() handles the full 3-step flow and returns a MessageSigner
    const messageSigner = await authenticate(ws, walletClient);

    console.log("\n=== Authentication Complete ===");
    console.log("You now have a MessageSigner backed by a session key.");
    console.log("All future RPC calls will be signed with this session key,");
    console.log("not your main wallet.\n");

    // Quick demo: the messageSigner is a function we'd pass to other SDK calls.
    // We'll use it in the next lessons to send authenticated requests.
    console.log("MessageSigner type:", typeof messageSigner); // "function"
  } catch (err) {
    console.error("Authentication failed:", err);
  } finally {
    ws.close();
  }
});

ws.addEventListener("error", (event) => {
  console.error("WebSocket error:", event);
  process.exit(1);
});

ws.addEventListener("close", () => {
  console.log("Connection closed.");
});
