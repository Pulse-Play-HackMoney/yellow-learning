/**
 * Demo: Close state channel & withdraw unified balance to on-chain wallet
 *
 * This script demonstrates two operations:
 *   1. List Bettor A's open channels, then close the channel via RPC
 *      (the Clearnode co-signs the close) and finalize it on-chain.
 *   2. Withdraw all ytest.usd from Bettor A's unified balance to
 *      their on-chain Sepolia wallet via the custody contract.
 *
 * Prerequisites:
 *   - Bettor A has Sepolia ETH for gas
 *   - Bettor A has an open state channel
 *   - PRIVATE_KEY_A and ALCHEMY_RPC_URL set in .env
 *
 * Usage:
 *   npx tsx src/scripts/demo-close-and-withdraw.ts
 */

import "dotenv/config";
import WebSocket from "ws";
import {
  createPublicClient,
  createWalletClient,
  http,
  formatUnits,
  type PublicClient,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  NitroliteClient,
  WalletStateSigner,
  createGetChannelsMessage,
  parseGetChannelsResponse,
  createCloseChannelMessage,
  parseCloseChannelResponse,
  createGetLedgerBalancesMessage,
  parseGetLedgerBalancesResponse,
  RPCChannelStatus,
  type MessageSigner,
} from "@erc7824/nitrolite";
import {
  CLEARNODE_WS,
  CUSTODY_ADDRESS,
  ADJUDICATOR_ADDRESS,
  TOKEN_ADDRESS,
} from "../config.js";
import { authenticate } from "../helpers/auth.js";
import { sendAndWait } from "../helpers/rpc.js";

// ── Env ─────────────────────────────────────────────────────────────────

const privateKeyA = process.env.PRIVATE_KEY_A as `0x${string}`;
const alchemyUrl = process.env.ALCHEMY_RPC_URL;

if (!privateKeyA || !alchemyUrl) {
  console.error("Missing PRIVATE_KEY_A or ALCHEMY_RPC_URL in .env");
  process.exit(1);
}

const account = privateKeyToAccount(privateKeyA);

// ── viem clients ────────────────────────────────────────────────────────

const publicClient: PublicClient = createPublicClient({
  chain: sepolia,
  transport: http(alchemyUrl),
});

const walletClient = createWalletClient({
  account,
  chain: sepolia,
  transport: http(alchemyUrl),
});

// ── NitroliteClient for on-chain operations ─────────────────────────────

const nitro = new NitroliteClient({
  publicClient,
  walletClient,
  stateSigner: new WalletStateSigner(walletClient),
  addresses: {
    custody: CUSTODY_ADDRESS,
    adjudicator: ADJUDICATOR_ADDRESS,
  },
  chainId: sepolia.id,
  challengeDuration: 3600n,
});

// ── Helpers ─────────────────────────────────────────────────────────────

function fmt(amount: string | bigint): string {
  return formatUnits(BigInt(amount.toString()), 6);
}

async function getUnifiedBalance(
  ws: WebSocket,
  signer: MessageSigner,
): Promise<string> {
  const msg = await createGetLedgerBalancesMessage(signer);
  const raw = await sendAndWait(ws, msg, "get_ledger_balances");
  const response = parseGetLedgerBalancesResponse(raw);
  const entry = response.params.ledgerBalances.find(
    (b) => b.asset === "ytest.usd",
  );
  return entry ? entry.amount : "0";
}

// ── Main ────────────────────────────────────────────────────────────────

async function main() {
  console.log("═══════════════════════════════════════════════════════════");
  console.log("  Close State Channel & Withdraw to On-Chain Wallet");
  console.log("═══════════════════════════════════════════════════════════\n");
  console.log(`Wallet: ${account.address}\n`);

  // Check ETH balance for gas
  const ethBalance = await publicClient.getBalance({ address: account.address });
  console.log(`Sepolia ETH: ${formatUnits(ethBalance, 18)} ETH`);
  if (ethBalance === 0n) {
    console.error("\nNo Sepolia ETH available for gas. Fund the wallet first.");
    process.exit(1);
  }
  console.log();

  // ── Connect & authenticate ──

  console.log("[1/5] Connecting to Clearnode & authenticating...");
  const ws = new WebSocket(CLEARNODE_WS);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", (e) => reject(e));
  });

  const signer = await authenticate(ws, walletClient);
  console.log();

  // ── List open channels ──

  console.log("[2/5] Listing open channels...");
  const getChMsg = await createGetChannelsMessage(
    signer,
    account.address,
    RPCChannelStatus.Open,
  );
  const getChRaw = await sendAndWait(ws, getChMsg, "get_channels");
  const getChResponse = parseGetChannelsResponse(getChRaw);
  const openChannels = getChResponse.params.channels;

  if (openChannels.length === 0) {
    console.log("  No open channels found. Nothing to close.");
    ws.close();
    return;
  }

  console.log(`  Found ${openChannels.length} open channel(s):\n`);
  for (const ch of openChannels) {
    console.log(`  Channel ID : ${ch.channelId}`);
    console.log(`  Token      : ${ch.token}`);
    console.log(`  Amount     : ${fmt(ch.amount)} ytest.usd`);
    console.log(`  Status     : ${ch.status}`);
    console.log();
  }

  // Use the first open channel
  const channel = openChannels[0];
  const channelId = channel.channelId;

  // ── Close channel via RPC ──

  console.log("[3/5] Closing channel via RPC (Clearnode co-signs)...");
  console.log(`  Channel: ${channelId}`);

  // fundDestination = Bettor A's own address (where on-chain tokens go)
  const closeMsg = await createCloseChannelMessage(
    signer,
    channelId,
    account.address,
  );
  const closeRaw = await sendAndWait(ws, closeMsg, "close_channel");
  const closeResponse = parseCloseChannelResponse(closeRaw);

  console.log("  Clearnode accepted close request.");
  console.log(`  Server signature: ${closeResponse.params.serverSignature.slice(0, 20)}...`);
  console.log(`  Final state version: ${closeResponse.params.state.version}`);
  console.log(`  Final allocations:`);
  for (const alloc of closeResponse.params.state.allocations) {
    console.log(`    ${alloc.destination}: ${fmt(alloc.amount)} (${alloc.token})`);
  }
  console.log();

  // ── Finalize close on-chain ──

  console.log("[4/5] Finalizing channel close on-chain...");

  try {
    const txHash = await nitro.closeChannel({
      finalState: {
        channelId: closeResponse.params.channelId as Hex,
        intent: closeResponse.params.state.intent,
        version: BigInt(closeResponse.params.state.version),
        data: closeResponse.params.state.stateData,
        allocations: closeResponse.params.state.allocations.map((a) => ({
          destination: a.destination,
          token: a.token,
          amount: BigInt(a.amount),
        })),
        serverSignature: closeResponse.params.serverSignature,
      },
    });

    console.log(`  Tx submitted: ${txHash}`);
    console.log("  Waiting for confirmation...");

    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    console.log(`  Confirmed in block ${receipt.blockNumber}!`);
    console.log(`  Gas used: ${receipt.gasUsed}`);
  } catch (err: any) {
    console.error("  On-chain close failed:", err.message || err);
    console.log("  The RPC close was accepted — funds returned to unified balance.");
    console.log("  On-chain finalization may not be needed if the channel was faucet-only.");
  }
  console.log();

  // ── Withdraw unified balance to on-chain wallet ──

  console.log("[5/5] Withdrawing unified balance to on-chain wallet...");

  // Check current unified balance
  const balance = await getUnifiedBalance(ws, signer);
  console.log(`  Unified balance: ${fmt(balance)} ytest.usd`);

  if (balance === "0") {
    console.log("  Nothing to withdraw.");
  } else {
    const withdrawAmount = BigInt(balance);
    console.log(`  Withdrawing ${fmt(balance)} ytest.usd to ${account.address}...`);

    try {
      const txHash = await nitro.withdrawal(TOKEN_ADDRESS, withdrawAmount);
      console.log(`  Tx submitted: ${txHash}`);
      console.log("  Waiting for confirmation...");

      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
      console.log(`  Confirmed in block ${receipt.blockNumber}!`);
      console.log(`  Gas used: ${receipt.gasUsed}`);

      // Verify on-chain token balance
      const onChainBalance = await nitro.getTokenBalance(TOKEN_ADDRESS);
      console.log(`\n  On-chain ytest.usd balance: ${fmt(onChainBalance)}`);
    } catch (err: any) {
      console.error("  Withdrawal failed:", err.message || err);
      console.log(
        "  Note: Withdrawal calls the custody contract's withdraw() function.",
      );
      console.log(
        "  This only works if funds were deposited on-chain (not faucet-only funds).",
      );
    }
  }

  console.log();
  console.log("═══════════════════════════════════════════════════════════");
  console.log("  Done.");
  console.log("═══════════════════════════════════════════════════════════");

  ws.close();
}

main().catch((err) => {
  console.error("Script failed:", err);
  process.exit(1);
});
