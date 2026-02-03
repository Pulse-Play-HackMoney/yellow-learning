/**
 * Lesson 4: Opening a Channel & Depositing
 *
 * A channel is the bridge between on-chain funds and off-chain operations.
 * In production, you would:
 *   1. Approve the custody contract to spend your tokens
 *   2. Deposit tokens on-chain
 *   3. Create a channel via RPC (Clearnode co-signs)
 *   4. Finalize the channel on-chain
 *
 * With faucet tokens (sandbox), funds are already in your unified balance,
 * so we focus on the RPC channel creation flow.
 */

import "dotenv/config";
import WebSocket from "ws";
import {
  createPublicClient,
  createWalletClient,
  http,
  type PublicClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  NitroliteClient,
  WalletStateSigner,
  createCreateChannelMessage,
  parseCreateChannelResponse,
} from "@erc7824/nitrolite";
import {
  CLEARNODE_WS,
  CUSTODY_ADDRESS,
  ADJUDICATOR_ADDRESS,
  TOKEN_ADDRESS,
} from "../config.js";
import { authenticate } from "../helpers/auth.js";
import { sendAndWait } from "../helpers/rpc.js";

const privateKeyA = process.env.PRIVATE_KEY_A as `0x${string}`;
const alchemyUrl = process.env.ALCHEMY_RPC_URL;

if (!privateKeyA || !alchemyUrl) {
  console.error("Missing PRIVATE_KEY_A or ALCHEMY_RPC_URL in .env");
  process.exit(1);
}

const account = privateKeyToAccount(privateKeyA);

// --- viem clients ---
const publicClient: PublicClient = createPublicClient({
  chain: sepolia,
  transport: http(alchemyUrl),
});

const walletClient = createWalletClient({
  account,
  chain: sepolia,
  transport: http(alchemyUrl),
});

// --- NitroliteClient for on-chain operations ---
// In production, you'd use this to approve tokens, deposit, and finalize channels.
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

async function main() {
  console.log(`Wallet: ${account.address}\n`);

  // --- Production flow (explained, not executed without Sepolia ETH) ---
  console.log("=== NitroliteClient Setup ===");
  console.log("In production, you would first do on-chain operations:");
  console.log("  1. nitro.approveTokens(tokenAddress, amount)");
  console.log("  2. nitro.deposit(tokenAddress, amount)");
  console.log("These require Sepolia ETH for gas.\n");

  // Check if we have any ETH for gas (non-fatal if RPC fails)
  let ethBalance = 0n;
  try {
    ethBalance = await publicClient.getBalance({ address: account.address });
    console.log(`ETH balance: ${ethBalance} wei`);
    if (ethBalance === 0n) {
      console.log("(No Sepolia ETH -- skipping on-chain deposit, using faucet funds)\n");
    }
  } catch {
    console.log("(Could not check ETH balance -- RPC may be rate-limited)\n");
  }

  // --- Create channel via RPC ---
  console.log("=== Creating Channel via RPC ===\n");
  console.log(`Connecting to Clearnode...`);

  const ws = new WebSocket(CLEARNODE_WS);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", (e) => reject(e));
  });

  try {
    // Authenticate first
    const signer = await authenticate(ws, walletClient);

    // Request channel creation
    // The Clearnode will co-sign and return channel details
    console.log("\n  Requesting channel creation...");
    const createMsg = await createCreateChannelMessage(signer, {
      chain_id: sepolia.id,
      token: TOKEN_ADDRESS,
    });

    const responseRaw = await sendAndWait(ws, createMsg, "create_channel");
    const response = parseCreateChannelResponse(responseRaw);

    console.log("\n=== Channel Created ===\n");
    console.log("Channel ID:", response.params.channelId);
    console.log("Server signature:", response.params.serverSignature.slice(0, 20) + "...");
    console.log("State version:", response.params.state.version);
    console.log("Allocations:");
    for (const alloc of response.params.state.allocations) {
      console.log(`  ${alloc.destination}: ${alloc.amount} (${alloc.token})`);
    }

    if (response.params.channel) {
      console.log("\nChannel details:");
      console.log("  Participants:", response.params.channel.participants);
      console.log("  Adjudicator:", response.params.channel.adjudicator);
      console.log("  Challenge period:", response.params.channel.challenge, "seconds");
    }

    // --- On-chain finalization ---
    if (ethBalance > 0n) {
      console.log("\n=== Finalizing Channel On-Chain ===\n");
      try {
        const result = await nitro.createChannel({
          channel: {
            participants: response.params.channel.participants as [`0x${string}`, `0x${string}`],
            adjudicator: response.params.channel.adjudicator as `0x${string}`,
            challenge: BigInt(response.params.channel.challenge),
            nonce: BigInt(response.params.channel.nonce),
          },
          unsignedInitialState: {
            intent: response.params.state.intent,
            version: BigInt(response.params.state.version),
            data: response.params.state.stateData,
            allocations: response.params.state.allocations.map((a) => ({
              destination: a.destination,
              token: a.token,
              amount: BigInt(a.amount),
            })),
          },
          serverSignature: response.params.serverSignature,
        });

        console.log("Channel finalized on-chain!");
        console.log("Channel ID:", result.channelId);
        console.log("Tx hash:", result.txHash);

        await publicClient.waitForTransactionReceipt({ hash: result.txHash });
        console.log("Transaction confirmed!");
      } catch (err) {
        console.error("On-chain finalization failed:", err);
        console.log("(This is expected if you don't have enough Sepolia ETH for gas)");
      }
    } else {
      console.log("\n--- On-chain finalization skipped (no Sepolia ETH) ---");
      console.log("In production, you would call nitro.createChannel() here");
      console.log("to finalize the channel on the blockchain.");
      console.log("With faucet funds, the Clearnode handles things off-chain.");
    }
  } finally {
    ws.close();
  }
}

main().catch(console.error);
