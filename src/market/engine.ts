/**
 * Prediction market resolution logic.
 *
 * Given a market definition and an outcome, computes the final allocation:
 * the entire pot goes to the winner, 0 to the loser, 0 to the judge.
 */

import type { RPCAppSessionAllocation } from "@erc7824/nitrolite";
import type { MarketDefinition } from "./types.js";

/**
 * Compute the final allocations after the judge resolves the market.
 *
 * @param market - The market definition
 * @param outcome - 0 means bettorA wins, 1 means bettorB wins
 * @returns Allocations array with the full pot going to the winner
 */
export function computeResolutionAllocations(
  market: MarketDefinition,
  outcome: 0 | 1,
): RPCAppSessionAllocation[] {
  // Total pot = betAmount * 2 (both bettors contributed equally)
  const totalPot = (BigInt(market.betAmount) * 2n).toString();

  const winner = outcome === 0 ? market.bettorA : market.bettorB;
  const loser = outcome === 0 ? market.bettorB : market.bettorA;

  // The allocations represent the FINAL state, not deltas.
  // Winner gets the entire pot, loser and judge get 0.
  return [
    { participant: winner, asset: "ytest.usd", amount: totalPot },
    { participant: loser, asset: "ytest.usd", amount: "0" },
    { participant: market.judge, asset: "ytest.usd", amount: "0" },
  ];
}
