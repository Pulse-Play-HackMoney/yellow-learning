/**
 * Demo: Transfer funds between unified balances
 *
 * This script demonstrates a direct peer-to-peer transfer from one user's
 * unified balance to another's — no app session or on-chain transaction needed.
 *
 * Flow:
 *   1. Connect & authenticate both Bettor A and Bettor B
 *   2. Check both balances before the transfer
 *   3. Bettor A sends 1.00 ytest.usd to Bettor B
 *   4. Check both balances after the transfer
 *
 * Usage:
 *   npx tsx src/scripts/demo-transfer.ts
 */

import "dotenv/config";
import WebSocket from "ws";
import { createWalletClient, http, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  createGetLedgerBalancesMessage,
  parseGetLedgerBalancesResponse,
  createTransferMessage,
  parseTransferResponse,
  type MessageSigner,
} from "@erc7824/nitrolite";
import { CLEARNODE_WS } from "../config.js";
import { authenticate } from "../helpers/auth.js";
import { sendAndWait } from "../helpers/rpc.js";

// ── Config ──────────────────────────────────────────────────────────────

const TRANSFER_AMOUNT = "1000000"; // 1.00 ytest.usd (6 decimals)
const ASSET = "ytest.usd";

// ── Helpers ─────────────────────────────────────────────────────────────

/** Open a WebSocket and authenticate a wallet, returning the ws + signer. */
async function connectAndAuth(privateKey: string) {
  const account = privateKeyToAccount(privateKey as `0x${string}`);
  const walletClient = createWalletClient({
    account,
    chain: sepolia,
    transport: http(),
  });

  const ws = new WebSocket(CLEARNODE_WS);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", (e) => reject(e));
  });

  const signer = await authenticate(ws, walletClient);
  return { ws, signer, address: account.address };
}

/** Query and print a wallet's unified balance. */
async function printBalance(
  label: string,
  address: string,
  ws: WebSocket,
  signer: MessageSigner,
) {
  const msg = await createGetLedgerBalancesMessage(signer);
  const raw = await sendAndWait(ws, msg, "get_ledger_balances");
  const response = parseGetLedgerBalancesResponse(raw);

  const balances = response.params.ledgerBalances;
  const ytestBalance = balances.find((b) => b.asset === ASSET);
  const amount = ytestBalance ? ytestBalance.amount : "0";
  const formatted = (Number(amount) / 1_000_000).toFixed(2);

  console.log(`  ${label} (${address}): ${formatted} ${ASSET}`);
}

// ── Main ────────────────────────────────────────────────────────────────

async function main() {
  const keyA = process.env.PRIVATE_KEY_A;
  const keyB = process.env.PRIVATE_KEY_B;

  if (!keyA || !keyB) {
    console.error("Missing PRIVATE_KEY_A or PRIVATE_KEY_B in .env");
    process.exit(1);
  }

  console.log("═══════════════════════════════════════════════════════");
  console.log("  Yellow Network — Unified Balance Transfer Demo");
  console.log("═══════════════════════════════════════════════════════\n");

  // ── Step 1: Connect & authenticate both users ──

  console.log("[1/4] Connecting & authenticating Bettor A...");
  const userA = await connectAndAuth(keyA);
  console.log();

  console.log("[2/4] Connecting & authenticating Bettor B...");
  const userB = await connectAndAuth(keyB);
  console.log();

  // ── Step 2: Balances BEFORE transfer ──

  console.log("─── Balances BEFORE transfer ───");
  await printBalance("Bettor A", userA.address, userA.ws, userA.signer);
  await printBalance("Bettor B", userB.address, userB.ws, userB.signer);
  console.log();

  // ── Step 3: Bettor A transfers to Bettor B ──

  const formattedAmt = (Number(TRANSFER_AMOUNT) / 1_000_000).toFixed(2);
  console.log(
    `[3/4] Bettor A → Bettor B : ${formattedAmt} ${ASSET}`,
  );

  const transferMsg = await createTransferMessage(userA.signer, {
    destination: userB.address as Address,
    allocations: [{ asset: ASSET, amount: TRANSFER_AMOUNT }],
  });

  const transferRaw = await sendAndWait(userA.ws, transferMsg, "transfer");
  const transferResponse = parseTransferResponse(transferRaw);

  console.log("  Transfer successful!");
  console.log(
    `  Transactions: ${JSON.stringify(transferResponse.params.transactions, null, 2)}`,
  );
  console.log();

  // ── Step 4: Balances AFTER transfer ──

  // Small delay to let the Clearnode settle the ledger entries
  await new Promise((r) => setTimeout(r, 1000));

  console.log("─── Balances AFTER transfer ───");
  await printBalance("Bettor A", userA.address, userA.ws, userA.signer);
  await printBalance("Bettor B", userB.address, userB.ws, userB.signer);
  console.log();

  console.log("═══════════════════════════════════════════════════════");
  console.log("  Done! Funds moved instantly off-chain.");
  console.log("═══════════════════════════════════════════════════════");

  // Cleanup
  userA.ws.close();
  userB.ws.close();
}

main().catch((err) => {
  console.error("Transfer demo failed:", err);
  process.exit(1);
});
