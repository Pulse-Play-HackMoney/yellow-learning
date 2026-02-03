// Network constants for Yellow Network Sandbox (Sepolia testnet)

// The Clearnode WebSocket endpoint -- this is the off-chain server we talk to
export const CLEARNODE_WS = "wss://clearnet-sandbox.yellow.com/ws";

// On-chain contract addresses (Sepolia)
export const CUSTODY_ADDRESS = "0x019B65A265EB3363822f2752141b3dF16131b262" as const;
export const ADJUDICATOR_ADDRESS = "0x7c7ccbc98469190849BCC6c926307794fDfB11F2" as const;

// Test token (ytest.usd) used in the sandbox environment
export const TOKEN_ADDRESS = "0xDB9F293e3898c9E5536A3be1b0C56c89d2b32DEb" as const;
