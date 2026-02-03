# Prediction Market on Yellow Network -- Hands-On Lesson Plan

## Overview

10 incremental lessons building a binary prediction market (yes/no outcomes, trusted judge resolution) on Yellow Network. Each lesson introduces one concept and produces runnable code.

## Architecture

- **Each market** = an App Session with 3 participants: bettor A, bettor B, and judge
- **Governance**: weights `[1, 1, 2]`, quorum `2`
  - Judge alone resolves (weight 2 >= quorum 2)
  - Both bettors can cooperatively exit (1+1 = 2 >= quorum)
  - Single bettor cannot act unilaterally
- **Bets** = initial allocations locked into app session at creation
- **Resolution** = judge submits `submit_app_state` redistributing funds to winner
- **Settlement** = `close_app_session` returns funds to unified balances

## Project Structure (Final)

```
yellow-quickstart/
  package.json
  tsconfig.json
  .env.example / .env
  src/
    config.ts                    -- network constants, viem clients
    helpers/
      auth.ts                    -- reusable 3-step auth flow
      rpc.ts                     -- promise-based send/receive helpers
    market/
      types.ts                   -- MarketDefinition, MarketState interfaces
      engine.ts                  -- resolution allocation logic
    scripts/
      01-connect.ts              -- WS connection + get_config
      02-auth.ts                 -- full auth handshake
      03-faucet.ts               -- request test tokens
      04-channel.ts              -- create channel + deposit on-chain
      05-balance.ts              -- check unified balance
      06-create-market.ts        -- create app session (the market)
      07-verify-market.ts        -- read back market state
      08-resolve-market.ts       -- judge resolves outcome
      09-close-market.ts         -- settle funds
      10-session-keys.ts         -- delegated signing
    web/                         -- final lesson: React UI
      index.html, main.tsx, App.tsx
      hooks/useYellow.ts, hooks/useMarket.ts
```

---

## Lesson 1: Project Setup & First Connection

**Yellow Network Concept**: Clearnode, WebSocket transport, Nitro RPC JSON-array protocol

**What you learn**: The Clearnode is the off-chain server you connect to via WebSocket. All communication uses Nitro RPC -- a compact JSON-array format that's ~30% smaller than traditional JSON-RPC. Your first interaction is `get_config` to discover what the Clearnode supports.

**What you build**:
- Initialize project with `npm init`
- Install `@erc7824/nitrolite`, `viem`, `dotenv`, `tsx`, `typescript`
- Create `tsconfig.json` (ES2022, ESNext modules, bundler resolution)
- Create `.env.example` with `PRIVATE_KEY_A`, `PRIVATE_KEY_B`, `JUDGE_PRIVATE_KEY`, `ALCHEMY_RPC_URL`
- Create `src/config.ts` with network constants:
  - Custody contract: `0x019B65A265EB3363822f2752141b3dF16131b262`
  - Adjudicator: `0x7c7ccbc98469190849BCC6c926307794fDfB11F2`
  - Clearnode WS: `wss://clearnet-sandbox.yellow.com/ws`
  - Test token (ytest.USD): `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`
- Create `src/scripts/01-connect.ts` that opens a raw WebSocket, sends `get_config`, and prints the response

**Key code pattern**:
```typescript
import { createGetConfigMessageV2, parseGetConfigResponse } from "@erc7824/nitrolite";

const ws = new WebSocket(CLEARNODE_WS);
ws.addEventListener("open", () => {
  ws.send(createGetConfigMessageV2());
});
ws.addEventListener("message", (event) => {
  const config = parseGetConfigResponse(String(event.data));
  console.log("Broker:", config.params.brokerAddress);
  console.log("Networks:", config.params.networks);
  ws.close();
});
```

**Run**: `npx tsx src/scripts/01-connect.ts`

**Files**: `package.json`, `tsconfig.json`, `.env.example`, `src/config.ts`, `src/scripts/01-connect.ts`

---

## Lesson 2: Authentication

**Yellow Network Concept**: 3-step auth flow (auth_request -> auth_challenge -> auth_verify), EIP-712 typed data signatures, session keys, MessageSigner

**What you learn**: Before doing anything meaningful, you must authenticate with the Clearnode. This is a 3-step handshake: (1) register a locally-generated session key, (2) receive a challenge UUID, (3) sign the challenge with your main wallet using EIP-712. After auth, you get a `MessageSigner` -- a function that signs all subsequent RPC messages with your session key instead of your main wallet.

**What you build**:
- `src/helpers/rpc.ts` -- promise-based `sendAndWait(ws, message)` that correlates requests/responses by ID
- `src/helpers/auth.ts` -- reusable `authenticate(ws, walletClient)` function that:
  - Generates a session key via `generatePrivateKey()`
  - Sends `createAuthRequestMessage()` with address, session_key, allowances, expiration
  - Parses `auth_challenge` response
  - Signs challenge with EIP-712 via `createEIP712AuthMessageSigner()`
  - Sends `createAuthVerifyMessage()` with signed challenge
  - Returns the `MessageSigner` (created from `createECDSAMessageSigner(sessionKeyPrivateKey)`)
- `src/scripts/02-auth.ts` -- authenticates and prints success

**Run**: `npx tsx src/scripts/02-auth.ts`

**Files**: `src/helpers/auth.ts`, `src/helpers/rpc.ts`, `src/scripts/02-auth.ts`

---

## Lesson 3: Getting Test Tokens

**Yellow Network Concept**: Faucet, ytest.USD test token, the Sandbox environment

**What you learn**: The Yellow Network Sandbox provides test tokens (`ytest.USD`) via a faucet endpoint. These tokens populate your off-chain Unified Balance in the clearing layer. You'll need to fund all three wallets (bettor A, bettor B, judge) for the prediction market.

**What you build**:
- `src/scripts/03-faucet.ts` that:
  - POSTs to `https://clearnet-sandbox.yellow.com/faucet/requestTokens` with each wallet address
  - Checks on-chain token balance using viem's `readContract` with ERC-20 `balanceOf`

**Run**: `npx tsx src/scripts/03-faucet.ts`

**Files**: `src/scripts/03-faucet.ts`

---

## Lesson 4: Opening a Channel & Depositing

**Yellow Network Concept**: Channels (the on-chain to off-chain bridge), NitroliteClient, token approval, unified balance, "lock once, transact unlimited times, settle once"

**What you learn**: A channel is the bridge between on-chain funds and off-chain operations. You approve the custody contract to spend your tokens, deposit them on-chain, then create a channel via RPC. The Clearnode co-signs the channel. Once active, your funds appear as "unified balance" -- an aggregated off-chain balance you can use instantly across app sessions.

**What you build**:
- `src/scripts/04-channel.ts` that:
  - Instantiates `NitroliteClient` with `WalletStateSigner`, custody/adjudicator addresses
  - Calls `nitro.approveTokens()` to approve the custody contract
  - Calls `nitro.deposit()` to deposit tokens on-chain
  - Authenticates via WS (reusing lesson 2 helper)
  - Sends `createCreateChannelMessage()` to request a channel
  - Parses response to get channelId and server signature
  - Calls `nitro.createChannel()` to finalize on-chain
- `src/scripts/05-balance.ts` that queries and prints unified balance via `createGetLedgerBalancesMessage()`

**Important note**: Use `allocate_amount` for faucet-sourced funds, NOT `resize_amount` (which is for direct L1 custody deposits).

**Run**: `npx tsx src/scripts/04-channel.ts` then `npx tsx src/scripts/05-balance.ts`

**Files**: `src/scripts/04-channel.ts`, `src/scripts/05-balance.ts`

---

## Lesson 5: Creating a Prediction Market

**Yellow Network Concept**: App Sessions, RPCAppDefinition (participants, weights, quorum), RPCAppSessionAllocation, deterministic appSessionId, NitroRPC v0.4 protocol

**What you learn**: An App Session is a multi-party off-chain channel with custom governance. For a prediction market, you create a session with 3 participants: two bettors and a judge. The judge gets weight 2, each bettor gets weight 1, and quorum is 2. This means the judge alone can resolve outcomes, but both bettors together can also cooperatively close. Initial allocations lock each bettor's bet amount from their unified balance.

**What you build**:
- `src/market/types.ts`:
  ```typescript
  export interface MarketDefinition {
    question: string;            // "Will ETH hit $5k by June 2025?"
    outcomes: [string, string];  // ["Yes", "No"]
    resolutionDeadline: number;  // Unix timestamp
    judge: `0x${string}`;
    bettorA: `0x${string}`;
    bettorB: `0x${string}`;
    betAmount: string;           // e.g. "1000000" for 1 USD
  }

  export interface MarketState {
    appSessionId: `0x${string}`;
    version: number;
    status: "open" | "resolved" | "closed";
    outcome?: 0 | 1;
  }
  ```
- `src/scripts/06-create-market.ts` that:
  - Builds `RPCAppDefinition` with participants, weights `[1, 1, 2]`, quorum `2`, challenge `3600`
  - Sets allocations: bettorA and bettorB each lock `betAmount`, judge locks `0`
  - Encodes market question as `session_data` (JSON stringified)
  - Sends `createAppSessionMessage()`, parses response to get `appSessionId`
  - Saves market state to local JSON file for later scripts

**Key insight**: `appSessionId = keccak256(JSON.stringify(definition))` -- it's deterministic from the definition.

**Run**: `npx tsx src/scripts/06-create-market.ts`

**Files**: `src/market/types.ts`, `src/scripts/06-create-market.ts`

---

## Lesson 6: Verifying Market State

**Yellow Network Concept**: get_app_sessions, get_app_definition, get_ledger_entries -- reading back state, understanding ledger accounts

**What you learn**: After creating an app session, you can query it from any participant's perspective. The Clearnode tracks three account types: unified (main balance), app session (locked funds), and channel escrow (on-chain operations). You can verify that funds were correctly locked and the governance rules match expectations.

**What you build**:
- `src/scripts/07-verify-market.ts` that:
  - Authenticates as each participant
  - Lists active app sessions via `createGetAppSessionsMessage()`
  - Fetches the app definition via `createGetAppDefinitionMessage()`
  - Checks ledger entries via `createGetLedgerEntriesMessage()`
  - Prints a formatted market summary: question, participants, locked amounts, status

**Run**: `npx tsx src/scripts/07-verify-market.ts`

**Files**: `src/scripts/07-verify-market.ts`

---

## Lesson 7: Judge Resolves the Market

**Yellow Network Concept**: submit_app_state, NitroRPC v0.4 intent system (OPERATE), version sequencing (must increment by exactly 1), allocations represent FINAL state not deltas

**What you learn**: The judge resolves the market by submitting a state update with intent `OPERATE` that redistributes all funds to the winner. Because the judge has weight 2 and quorum is 2, the judge's single signature is sufficient. The allocations array must show the FINAL distribution -- the entire pot goes to the winner, 0 to the loser. Version must be `previousVersion + 1`.

**What you build**:
- `src/market/engine.ts`:
  ```typescript
  export function computeResolutionAllocations(
    market: MarketDefinition,
    outcome: 0 | 1,  // 0 = "Yes" wins, 1 = "No" wins
  ): RPCAppSessionAllocation[] {
    const totalPot = (BigInt(market.betAmount) * 2n).toString();
    const winner = outcome === 0 ? market.bettorA : market.bettorB;
    const loser = outcome === 0 ? market.bettorB : market.bettorA;
    return [
      { participant: winner, asset: "usd", amount: totalPot },
      { participant: loser,  asset: "usd", amount: "0" },
      { participant: market.judge, asset: "usd", amount: "0" },
    ];
  }
  ```
- `src/scripts/08-resolve-market.ts` that authenticates as judge, computes resolution allocations, submits state update

**Run**: `npx tsx src/scripts/08-resolve-market.ts -- --outcome=0`

**Files**: `src/market/engine.ts`, `src/scripts/08-resolve-market.ts`

---

## Lesson 8: Closing & Settling

**Yellow Network Concept**: close_app_session, fund settlement back to unified balances, full lifecycle completion

**What you learn**: Closing the app session distributes funds according to the final allocations. The close allocations must match the last `submit_app_state` allocations. After closing, funds return to each participant's unified balance. You verify by checking that the winner's balance increased by the pot and the loser's decreased.

**What you build**:
- `src/scripts/09-close-market.ts` that:
  - Authenticates as judge
  - Sends `createCloseAppSessionMessage()` with final allocations
  - Verifies final unified balances for both bettors
  - Prints settlement summary

**Run**: `npx tsx src/scripts/09-close-market.ts`

**Files**: `src/scripts/09-close-market.ts`

---

## Lesson 9: Session Keys for Automation

**Yellow Network Concept**: Session key lifecycle, spending limits, expiration, revocation, SessionKeyStateSigner

**What you learn**: Session keys let you delegate signing authority with constraints. For a production prediction market, the judge would run an automated service with a session key that has spending limits and auto-expires. This lesson covers the full lifecycle: create, list, use for signing, and revoke.

**What you build**:
- `src/scripts/10-session-keys.ts` demonstrating:
  - Auth with explicit session key parameters (application name, allowances, expiration)
  - `createGetSessionKeysMessage()` to list active keys
  - Using `SessionKeyStateSigner` for `submit_app_state`
  - `createRevokeSessionKeyMessage()` to invalidate a key

**Run**: `npx tsx src/scripts/10-session-keys.ts`

**Files**: `src/scripts/10-session-keys.ts`

---

## Lesson 10: Web UI

**Yellow Network Concept**: Browser integration, bringing everything together in a React dApp

**What you learn**: How to integrate Yellow Network in a browser environment using React hooks and Vite.

**What you build**:
- Install `react`, `react-dom`, `vite`, `@vitejs/plugin-react`
- `src/web/hooks/useYellow.ts` -- manages WS connection, auth flow with browser wallet
- `src/web/hooks/useMarket.ts` -- create, resolve, close markets
- `src/web/App.tsx` with three views:
  - **Create Market**: form for question, bet amount, opponent, judge
  - **Active Markets**: list of open markets with status
  - **Judge Panel**: markets awaiting resolution, Yes/No buttons
- `vite.config.ts`, `src/web/index.html`, `src/web/main.tsx`

**Run**: `npx vite`

**Files**: `vite.config.ts`, `src/web/*`

---

## Multi-Wallet Setup

`.env` requires three private keys since the prediction market involves three parties:

```
PRIVATE_KEY_A=0x...       # Bettor A
PRIVATE_KEY_B=0x...       # Bettor B
JUDGE_PRIVATE_KEY=0x...   # Judge/Oracle
ALCHEMY_RPC_URL=https://eth-sepolia.g.alchemy.com/v2/YOUR_KEY
```

Run the faucet script for all three addresses before starting lesson 4.

## Lesson Summary Table

| # | Script | Yellow Network Concept | What Gets Built |
|---|--------|----------------------|-----------------|
| 1 | `01-connect.ts` | Clearnode, WebSocket, JSON-array protocol | Raw WS connection |
| 2 | `02-auth.ts` | Auth flow, EIP-712, session keys | Reusable auth helper |
| 3 | `03-faucet.ts` | Test tokens, sandbox | Faucet request |
| 4 | `04-channel.ts` | Channels, deposits, unified balance | On-chain channel |
| 5 | `06-create-market.ts` | App Sessions, governance | Market creation |
| 6 | `07-verify-market.ts` | Querying state | Market verification |
| 7 | `08-resolve-market.ts` | State updates, intents | Judge resolution |
| 8 | `09-close-market.ts` | Session closure, settlement | Fund settlement |
| 9 | `10-session-keys.ts` | Delegated signing | Automation |
| 10 | Web UI | Browser integration | React dApp |

---

## Yellow documentation

[Yellow SDK](https://github.com/stevenzeiler/yellow-ts)

### Learn

- **Introduction**
  - [What Yellow Solves](https://docs.yellow.org/docs/learn/introduction/what-yellow-solves)
  - [Architecture at a Glance](https://docs.yellow.org/docs/learn/introduction/architecture-at-a-glance)
- **Getting Started**
  - [Quickstart](https://docs.yellow.org/docs/learn/getting-started/quickstart)
  - [Prerequisites](https://docs.yellow.org/docs/learn/getting-started/prerequisites)
  - [Key Terms](https://docs.yellow.org/docs/learn/getting-started/key-terms)
- **Core Concepts**
  - [State Channels vs L1/L2](https://docs.yellow.org/docs/learn/core-concepts/state-channels-vs-l1-l2)
  - [App Sessions](https://docs.yellow.org/docs/learn/core-concepts/app-sessions)
  - [Session Keys](https://docs.yellow.org/docs/learn/core-concepts/session-keys)
  - [Challenge-Response](https://docs.yellow.org/docs/learn/core-concepts/challenge-response)
  - [Message Envelope](https://docs.yellow.org/docs/learn/core-concepts/message-envelope)
- **Advanced**
  - [Managing Session Keys](https://docs.yellow.org/docs/learn/advanced/managing-session-keys)

### Guides

- [Multi-Party App Sessions](https://docs.yellow.org/docs/guides/multi-party-app-sessions)

### Protocol

- [Introduction](https://docs.yellow.org/docs/protocol/introduction)
- [Terminology](https://docs.yellow.org/docs/protocol/terminology)
- [Architecture](https://docs.yellow.org/docs/protocol/architecture)
- **On-Chain**
  - [Overview](https://docs.yellow.org/docs/protocol/on-chain/overview)
  - [Data Structures](https://docs.yellow.org/docs/protocol/on-chain/data-structures)
  - [Channel Lifecycle](https://docs.yellow.org/docs/protocol/on-chain/channel-lifecycle)
  - [Signature Formats](https://docs.yellow.org/docs/protocol/on-chain/signature-formats)
  - [Security](https://docs.yellow.org/docs/protocol/on-chain/security)
- **Off-Chain**
  - [Overview](https://docs.yellow.org/docs/protocol/off-chain/overview)
  - [Message Format](https://docs.yellow.org/docs/protocol/off-chain/message-format)
  - [Authentication](https://docs.yellow.org/docs/protocol/off-chain/authentication)
  - [Transfers](https://docs.yellow.org/docs/protocol/off-chain/transfers)
  - [App Sessions](https://docs.yellow.org/docs/protocol/off-chain/app-sessions)
  - [Queries](https://docs.yellow.org/docs/protocol/off-chain/queries)
- [Communication Flows](https://docs.yellow.org/docs/protocol/communication-flows)
- [Glossary](https://docs.yellow.org/docs/protocol/glossary)