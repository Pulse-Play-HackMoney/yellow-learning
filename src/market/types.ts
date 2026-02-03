/**
 * Type definitions for our prediction market.
 *
 * A market is a bet between two parties (bettorA, bettorB) with a trusted
 * judge who decides the outcome. Each market maps to one App Session on
 * Yellow Network.
 */

export interface MarketDefinition {
  /** The question being bet on, e.g. "Will ETH hit $5k by June 2025?" */
  question: string;
  /** The two possible outcomes, e.g. ["Yes", "No"] */
  outcomes: [string, string];
  /** Unix timestamp after which the judge can resolve */
  resolutionDeadline: number;
  /** Address of the judge who resolves the market */
  judge: `0x${string}`;
  /** Address of bettor A (bets on outcome 0) */
  bettorA: `0x${string}`;
  /** Address of bettor B (bets on outcome 1) */
  bettorB: `0x${string}`;
  /** Amount each bettor locks, as a string (e.g. "1000000" for 1 USD) */
  betAmount: string;
}

export interface MarketState {
  /** The app session ID on Yellow Network */
  appSessionId: `0x${string}`;
  /** Current state version (increments with each update) */
  version: number;
  /** Current market status */
  status: "open" | "resolved" | "closed";
  /** Which outcome won (0 or 1), set after resolution */
  outcome?: 0 | 1;
  /** The market definition for reference */
  definition: MarketDefinition;
}
