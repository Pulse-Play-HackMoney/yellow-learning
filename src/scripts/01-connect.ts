/**
 * Lesson 1: Connect to Yellow Network Clearnode
 *
 * This script opens a WebSocket to the Clearnode and sends a `get_config`
 * request. The response tells us the broker address and supported networks.
 *
 * No authentication needed -- get_config is a public endpoint.
 */

import WebSocket from "ws";
import { createGetConfigMessageV2, parseGetConfigResponse } from "@erc7824/nitrolite";
import { CLEARNODE_WS } from "../config.js";

console.log(`Connecting to Clearnode at ${CLEARNODE_WS}...\n`);

const ws = new WebSocket(CLEARNODE_WS);

ws.addEventListener("open", () => {
  console.log("WebSocket connected!\n");
  console.log("Sending get_config request...\n");

  // createGetConfigMessageV2() builds the Nitro RPC JSON-array message.
  // No signer needed -- this is an unauthenticated call.
  const message = createGetConfigMessageV2();
  ws.send(message);
});

ws.addEventListener("message", (event) => {
  const raw = String(event.data);

  // The Clearnode may send other messages (like "assets") before our response.
  // Check if this message is the get_config response we're waiting for.
  if (!raw.includes("get_config")) {
    return;
  }

  // Now parse the get_config response using the SDK's typed parser
  const config = parseGetConfigResponse(raw);

  console.log("\n=== Clearnode Configuration ===\n");
  console.log("Broker address:", config.params.brokerAddress);
  console.log("Supported networks:");

  for (const network of config.params.networks) {
    console.log(`  - ${network.name} (Chain ID: ${network.chainId})`);
    console.log(`    Custody:     ${network.custodyAddress}`);
    console.log(`    Adjudicator: ${network.adjudicatorAddress}`);
  }

  console.log("\nget_config successful! The Clearnode is reachable.");

  ws.close();
});

ws.addEventListener("error", (event) => {
  console.error("WebSocket error:", event);
  process.exit(1);
});

ws.addEventListener("close", () => {
  console.log("\nConnection closed.");
});
