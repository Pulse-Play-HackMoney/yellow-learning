/**
 * WagmiExample.tsx - Educational component demonstrating MetaMask + Yellow Network auth
 *
 * This component shows the 4-phase authentication flow:
 * 1. Connect Wallet - MetaMask popup via wagmi
 * 2. Generate Session Key - Ephemeral key created client-side (no wallet popup)
 * 3. Authenticate - EIP-712 signing (ONE MetaMask popup)
 * 4. Use Session Key - All subsequent calls use session key (NO wallet popups)
 *
 * Key insight: MetaMask only signs ONCE. After that, the session key handles everything.
 */

import React, { useState, useCallback } from "react";
import { useAccount, useConnect, useDisconnect, useWalletClient, useSwitchChain } from "wagmi";
import { sepolia } from "wagmi/chains";
import { injected } from "wagmi/connectors";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  createAuthRequestMessage,
  createAuthVerifyMessageFromChallenge,
  createEIP712AuthMessageSigner,
  createECDSAMessageSigner,
  createGetLedgerBalancesMessage,
  type MessageSigner,
  parseGetLedgerBalancesResponse,
} from "@erc7824/nitrolite";
import { sendAndWaitBrowser } from "./hooks/useYellow";

const CLEARNODE_WS = "wss://clearnet-sandbox.yellow.com/ws";
const APP_NAME = "wagmi-example";

// ─── Styling (matches App.tsx dark terminal theme) ───────────────────────────

const FONT_MONO = `"JetBrains Mono", "Fira Code", "SF Mono", monospace`;
const FONT_DISPLAY = `"Space Mono", ${FONT_MONO}`;

const palette = {
  bg: "#0a0a0c",
  surface: "#111114",
  surfaceRaised: "#18181c",
  border: "#2a2a30",
  borderFocus: "#3aff7f",
  text: "#c8c8d0",
  textDim: "#6a6a78",
  textBright: "#eeeef2",
  accent: "#3aff7f",
  accentDim: "rgba(58, 255, 127, 0.08)",
  accentGlow: "rgba(58, 255, 127, 0.25)",
  warning: "#ffb83a",
  warningDim: "rgba(255, 184, 58, 0.08)",
  info: "#3a9fff",
  infoDim: "rgba(58, 159, 255, 0.08)",
};

const styles: Record<string, React.CSSProperties> = {
  root: {
    background: palette.bg,
    color: palette.text,
    fontFamily: FONT_MONO,
    fontSize: 13,
    minHeight: "100vh",
    lineHeight: 1.6,
  },
  container: {
    maxWidth: 900,
    margin: "0 auto",
    padding: "32px",
  },
  header: {
    marginBottom: 32,
    paddingBottom: 20,
    borderBottom: `1px solid ${palette.border}`,
  },
  title: {
    fontFamily: FONT_DISPLAY,
    fontSize: 22,
    fontWeight: 700,
    color: palette.accent,
    marginBottom: 8,
  },
  subtitle: {
    color: palette.textDim,
    fontSize: 13,
  },
  phaseGrid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 20,
  },
  phase: {
    background: palette.surface,
    border: `1px solid ${palette.border}`,
    padding: 20,
  },
  phaseHeader: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    marginBottom: 16,
  },
  phaseNumber: {
    width: 28,
    height: 28,
    borderRadius: "50%",
    background: palette.accentDim,
    border: `1px solid ${palette.accent}`,
    color: palette.accent,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 12,
    fontWeight: 700,
  },
  phaseNumberComplete: {
    background: palette.accent,
    color: palette.bg,
  },
  phaseTitle: {
    fontFamily: FONT_DISPLAY,
    fontSize: 12,
    fontWeight: 700,
    textTransform: "uppercase" as const,
    letterSpacing: "1.5px",
    color: palette.textBright,
  },
  phaseDesc: {
    fontSize: 12,
    color: palette.textDim,
    marginBottom: 16,
    lineHeight: 1.6,
  },
  highlight: {
    color: palette.warning,
    fontWeight: 600,
  },
  noPopup: {
    color: palette.accent,
    fontWeight: 600,
  },
  btn: {
    background: palette.accent,
    color: palette.bg,
    border: "none",
    fontFamily: FONT_DISPLAY,
    fontSize: 11,
    fontWeight: 700,
    textTransform: "uppercase" as const,
    letterSpacing: "1px",
    padding: "10px 20px",
    cursor: "pointer",
    width: "100%",
  },
  btnDisabled: {
    opacity: 0.35,
    cursor: "not-allowed",
  },
  btnOutline: {
    background: "transparent",
    color: palette.text,
    border: `1px solid ${palette.border}`,
    fontFamily: FONT_MONO,
    fontSize: 11,
    padding: "8px 16px",
    cursor: "pointer",
    width: "100%",
  },
  infoBox: {
    background: palette.infoDim,
    border: `1px solid ${palette.info}`,
    padding: "12px 14px",
    fontSize: 11,
    color: palette.info,
    marginTop: 12,
  },
  successBox: {
    background: palette.accentDim,
    border: `1px solid ${palette.accent}`,
    padding: "12px 14px",
    fontSize: 11,
    color: palette.accent,
    marginTop: 12,
  },
  codeBlock: {
    background: palette.bg,
    border: `1px solid ${palette.border}`,
    padding: "10px 12px",
    fontSize: 11,
    fontFamily: FONT_MONO,
    color: palette.textDim,
    wordBreak: "break-all" as const,
    marginTop: 12,
  },
  label: {
    fontSize: 10,
    textTransform: "uppercase" as const,
    letterSpacing: "1px",
    color: palette.textDim,
    marginBottom: 4,
  },
  balanceResult: {
    background: palette.surfaceRaised,
    border: `1px solid ${palette.border}`,
    padding: "14px",
    marginTop: 12,
  },
  balanceItem: {
    display: "flex",
    justifyContent: "space-between",
    padding: "6px 0",
    borderBottom: `1px solid ${palette.border}`,
  },
};

const KEYFRAMES = `
@import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Space+Mono:wght@400;700&display=swap');
* { margin: 0; padding: 0; box-sizing: border-box; }
button:hover:not(:disabled) { filter: brightness(1.15); }
`;

// ─── Helper Functions ─────────────────────────────────────────────────────────

function truncAddr(addr: string): string {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function openWs(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(CLEARNODE_WS);
    ws.addEventListener("open", () => resolve(ws));
    ws.addEventListener("error", () => reject(new Error("WebSocket connection failed")));
  });
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function WagmiExample() {
  // Phase 1: Wallet connection via wagmi
  const { address, isConnected } = useAccount();
  const { connect } = useConnect();
  const { disconnect } = useDisconnect();
  const { data: walletClient, isLoading: isWalletClientLoading } = useWalletClient();
  const { switchChain } = useSwitchChain();
  const isWrongChain = isConnected && !isWalletClientLoading && !walletClient;

  // Phase 2: Session key state
  const [sessionKey, setSessionKey] = useState<{
    privateKey: `0x${string}`;
    address: `0x${string}`;
  } | null>(null);

  // Phase 3: Authentication state
  const [ws, setWs] = useState<WebSocket | null>(null);
  const [signer, setSigner] = useState<MessageSigner | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Phase 4: Balance fetch state
  const [balances, setBalances] = useState<Array<{ asset: string; amount: string }> | null>(null);
  const [isFetchingBalance, setIsFetchingBalance] = useState(false);

  // ─── Phase 1: Connect Wallet ────────────────────────────────────────────────

  const handleConnect = useCallback(() => {
    connect({ connector: injected() });
  }, [connect]);

  const handleDisconnect = useCallback(() => {
    disconnect();
    setSessionKey(null);
    setSigner(null);
    setBalances(null);
    ws?.close();
    setWs(null);
  }, [disconnect, ws]);

  // ─── Phase 2: Generate Session Key ──────────────────────────────────────────

  const handleGenerateSessionKey = useCallback(() => {
    const privateKey = generatePrivateKey();
    const account = privateKeyToAccount(privateKey);
    setSessionKey({
      privateKey,
      address: account.address,
    });
  }, []);

  // ─── Phase 3: Authenticate ──────────────────────────────────────────────────

  const handleAuthenticate = useCallback(async () => {
    console.log(walletClient, sessionKey, address);
    if (!walletClient || !sessionKey || !address) return;

    setIsAuthenticating(true);
    setAuthError(null);

    try {
      // Open WebSocket connection
      const socket = await openWs();
      setWs(socket);

      const expiresAt = BigInt(Math.floor(Date.now() / 1000) + 3600);
      const allowances = [{ asset: "ytest.usd", amount: "1000000000" }];
      const scope = "console";

      // Step 1: Send auth_request
      const authRequestMsg = await createAuthRequestMessage({
        address,
        session_key: sessionKey.address,
        application: APP_NAME,
        allowances,
        expires_at: expiresAt,
        scope,
      });

      const challengeRaw = await sendAndWaitBrowser(socket, authRequestMsg, "auth_challenge");
      const challengeParsed = JSON.parse(challengeRaw);
      const challenge = challengeParsed.res[2].challenge_message;

      // Step 2: Sign challenge with EIP-712 (THIS TRIGGERS METAMASK POPUP)
      const eip712Signer = createEIP712AuthMessageSigner(
        walletClient,
        { scope, session_key: sessionKey.address, expires_at: expiresAt, allowances },
        { name: APP_NAME },
      );

      const verifyMsg = await createAuthVerifyMessageFromChallenge(eip712Signer, challenge);
      const verifyRaw = await sendAndWaitBrowser(socket, verifyMsg, "auth_verify");
      const verifyParsed = JSON.parse(verifyRaw);

      if (!verifyParsed.res[2].success) {
        throw new Error("Authentication failed");
      }

      // Step 3: Create session signer for future use (NO MORE METAMASK POPUPS!)
      const sessionSigner = createECDSAMessageSigner(sessionKey.privateKey);
      console.log("sessionSigner", sessionSigner);
      setSigner(() => sessionSigner);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setIsAuthenticating(false);
    }
  }, [walletClient, sessionKey, address]);

  // ─── Phase 4: Fetch Balance (uses session key - no popup!) ──────────────────

  const handleFetchBalance = useCallback(async () => {
    if (!signer || !ws) return;

    setIsFetchingBalance(true);
console.log("signer", signer);
    try {
      const balanceMsg = await createGetLedgerBalancesMessage(signer);
      const balanceRaw = await sendAndWaitBrowser(ws, balanceMsg, "get_ledger_balances");
      const balanceParsed = parseGetLedgerBalancesResponse(balanceRaw);

      const balanceList = balanceParsed.params.ledgerBalances || [];
      setBalances(balanceList);
    } catch (err) {
      console.error("Balance fetch error:", err);
    } finally {
      setIsFetchingBalance(false);
    }
  }, [signer, ws]);

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div style={styles.root}>
      <style>{KEYFRAMES}</style>

      <div style={styles.container}>
        {/* Header */}
        <header style={styles.header}>
          <h1 style={styles.title}>Wagmi + MetaMask Authentication</h1>
          <p style={styles.subtitle}>
            Learn how Yellow Network uses session keys to minimize wallet popups
          </p>
        </header>

        {/* Phase Grid */}
        <div style={styles.phaseGrid}>
          {/* ─── Phase 1: Connect Wallet ──────────────────────────────────── */}
          <div style={styles.phase}>
            <div style={styles.phaseHeader}>
              <div
                style={{
                  ...styles.phaseNumber,
                  ...(isConnected ? styles.phaseNumberComplete : {}),
                }}
              >
                1
              </div>
              <span style={styles.phaseTitle}>Connect Wallet</span>
            </div>
            <p style={styles.phaseDesc}>
              Use wagmi's <code>useConnect()</code> hook to trigger MetaMask.
              This is a <span style={styles.highlight}>standard wallet popup</span>.
            </p>

            {isConnected ? (
              <>
                <div style={styles.successBox}>
                  Connected: {truncAddr(address!)}
                </div>
                <button
                  style={{ ...styles.btnOutline, marginTop: 12 }}
                  onClick={handleDisconnect}
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button style={styles.btn} onClick={handleConnect}>
                Connect MetaMask
              </button>
            )}
          </div>

          {/* ─── Phase 2: Generate Session Key ────────────────────────────── */}
          <div style={styles.phase}>
            <div style={styles.phaseHeader}>
              <div
                style={{
                  ...styles.phaseNumber,
                  ...(sessionKey ? styles.phaseNumberComplete : {}),
                }}
              >
                2
              </div>
              <span style={styles.phaseTitle}>Generate Session Key</span>
            </div>
            <p style={styles.phaseDesc}>
              Create an ephemeral key that lives only in browser memory.
              <span style={styles.noPopup}> No wallet popup</span> - this is pure client-side crypto.
            </p>

            {!isConnected ? (
              <button style={{ ...styles.btn, ...styles.btnDisabled }} disabled>
                Connect wallet first
              </button>
            ) : sessionKey ? (
              <>
                <div style={styles.successBox}>Session key generated</div>
                <div style={styles.codeBlock}>
                  <div style={styles.label}>Session Address</div>
                  {sessionKey.address}
                </div>
              </>
            ) : (
              <>
                <button style={styles.btn} onClick={handleGenerateSessionKey}>
                  Generate Session Key
                </button>
                <div style={styles.infoBox}>
                  This key is generated using viem's <code>generatePrivateKey()</code>.
                  It never touches MetaMask.
                </div>
              </>
            )}
          </div>

          {/* ─── Phase 3: Authenticate ────────────────────────────────────── */}
          <div style={styles.phase}>
            <div style={styles.phaseHeader}>
              <div
                style={{
                  ...styles.phaseNumber,
                  ...(signer ? styles.phaseNumberComplete : {}),
                }}
              >
                3
              </div>
              <span style={styles.phaseTitle}>Authenticate</span>
            </div>
            <p style={styles.phaseDesc}>
              Sign the EIP-712 challenge with MetaMask. This is the{" "}
              <span style={styles.highlight}>ONLY wallet popup</span> after connecting.
              It authorizes your session key to act on your behalf.
            </p>

            {!sessionKey ? (
              <button style={{ ...styles.btn, ...styles.btnDisabled }} disabled>
                Generate session key first
              </button>
            ) : signer ? (
              <div style={styles.successBox}>
                Authenticated! Session key is now active.
                <br />
                All future RPC calls use the session key.
              </div>
            ) : isWrongChain ? (
              <>
                <button
                  style={styles.btn}
                  onClick={() => switchChain({ chainId: sepolia.id })}
                >
                  Switch to Sepolia
                </button>
                <div style={{ ...styles.infoBox, borderColor: palette.warning, color: palette.warning }}>
                  MetaMask is connected to the wrong network. Please switch to Sepolia to continue.
                </div>
              </>
            ) : (
              <>
                <button
                  style={{
                    ...styles.btn,
                    ...(isAuthenticating || isWalletClientLoading ? styles.btnDisabled : {}),
                  }}
                  onClick={handleAuthenticate}
                  disabled={isAuthenticating || isWalletClientLoading}
                >
                  {isWalletClientLoading
                    ? "Waiting for wallet..."
                    : isAuthenticating
                      ? "Signing..."
                      : "Sign EIP-712 Challenge"}
                </button>
                {authError && (
                  <div style={{ ...styles.infoBox, borderColor: "#ff4a6a", color: "#ff4a6a" }}>
                    {authError}
                  </div>
                )}
              </>
            )}
          </div>

          {/* ─── Phase 4: Use Session Key ─────────────────────────────────── */}
          <div style={styles.phase}>
            <div style={styles.phaseHeader}>
              <div
                style={{
                  ...styles.phaseNumber,
                  ...(balances ? styles.phaseNumberComplete : {}),
                }}
              >
                4
              </div>
              <span style={styles.phaseTitle}>Use Session Key</span>
            </div>
            <p style={styles.phaseDesc}>
              Fetch your balance using the session key.
              <span style={styles.noPopup}> No wallet popup!</span> The session key signs
              automatically in the background.
            </p>

            {!signer ? (
              <button style={{ ...styles.btn, ...styles.btnDisabled }} disabled>
                Authenticate first
              </button>
            ) : (
              <>
                <button
                  style={{
                    ...styles.btn,
                    ...(isFetchingBalance ? styles.btnDisabled : {}),
                  }}
                  onClick={handleFetchBalance}
                  disabled={isFetchingBalance}
                >
                  {isFetchingBalance ? "Fetching..." : "Fetch Balance"}
                </button>
                {balances && (
                  <div style={styles.balanceResult}>
                    <div style={styles.label}>Your Balances</div>
                    {balances.length === 0 ? (
                      <div style={{ color: palette.textDim, fontSize: 12, padding: "8px 0" }}>
                        No balances found
                      </div>
                    ) : (
                      balances.map((b, i) => (
                        <div key={i} style={styles.balanceItem}>
                          <span>{b.asset}</span>
                          <span style={{ color: palette.accent }}>
                            {(parseInt(b.amount) / 1_000_000).toFixed(2)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
                <div style={styles.infoBox}>
                  Notice: No MetaMask popup appeared! The session key signed
                  the RPC request automatically.
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer explanation */}
        <div
          style={{
            marginTop: 32,
            padding: 20,
            background: palette.surfaceRaised,
            border: `1px solid ${palette.border}`,
          }}
        >
          <div style={{ ...styles.label, marginBottom: 12 }}>How It Works</div>
          <div style={{ fontSize: 12, color: palette.textDim, lineHeight: 1.8 }}>
            <strong style={{ color: palette.textBright }}>Traditional Web3:</strong> Every action requires a wallet popup.
            <br />
            <strong style={{ color: palette.textBright }}>Yellow Network:</strong> One-time EIP-712 signature authorizes a session key.
            <br />
            <br />
            The session key is an ephemeral private key generated in your browser.
            When you sign the EIP-712 challenge, you're telling the Clearnode:
            "Trust this session key to act on my behalf for the next hour."
            <br />
            <br />
            All subsequent RPC calls use <code>createECDSAMessageSigner(sessionPrivateKey)</code> -
            no MetaMask interaction needed.
          </div>
        </div>
      </div>
    </div>
  );
}
