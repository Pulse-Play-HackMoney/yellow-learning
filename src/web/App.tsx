import React, { useState, useEffect } from "react";
import { useYellow } from "./hooks/useYellow";
import { useMarket } from "./hooks/useMarket";

// ─── CSS ────────────────────────────────────────────────────────────────

const FONT_MONO = `"JetBrains Mono", "Fira Code", "SF Mono", "Cascadia Code", monospace`;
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
  danger: "#ff4a6a",
  dangerDim: "rgba(255, 74, 106, 0.08)",
  warning: "#ffb83a",
  warningDim: "rgba(255, 184, 58, 0.08)",
};

const styles: Record<string, React.CSSProperties> = {
  // ── Root ───────────────────────────────────────
  root: {
    background: palette.bg,
    color: palette.text,
    fontFamily: FONT_MONO,
    fontSize: 13,
    minHeight: "100vh",
    lineHeight: 1.6,
    position: "relative",
    overflow: "hidden",
  },
  scanlines: {
    position: "fixed",
    inset: 0,
    pointerEvents: "none",
    zIndex: 999,
    background: `repeating-linear-gradient(
      0deg,
      transparent,
      transparent 2px,
      rgba(0,0,0,0.03) 2px,
      rgba(0,0,0,0.03) 4px
    )`,
  },
  container: {
    maxWidth: 1200,
    margin: "0 auto",
    padding: "24px 32px",
    position: "relative",
    zIndex: 1,
  },

  // ── Header ────────────────────────────────────
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 32,
    paddingBottom: 20,
    borderBottom: `1px solid ${palette.border}`,
  },
  logo: {
    fontFamily: FONT_DISPLAY,
    fontSize: 18,
    fontWeight: 700,
    color: palette.accent,
    letterSpacing: "-0.5px",
    textTransform: "uppercase" as const,
  },
  logoSub: {
    color: palette.textDim,
    fontWeight: 400,
    fontSize: 11,
    marginLeft: 12,
    textTransform: "none" as const,
    letterSpacing: "0.5px",
  },
  headerRight: {
    display: "flex",
    gap: 12,
    alignItems: "center",
  },

  // ── Wallet Bar ────────────────────────────────
  walletBar: {
    display: "flex",
    gap: 12,
    marginBottom: 28,
    flexWrap: "wrap" as const,
  },
  walletCard: {
    flex: "1 1 280px",
    background: palette.surface,
    border: `1px solid ${palette.border}`,
    padding: "14px 16px",
    display: "flex",
    alignItems: "center",
    gap: 12,
  },
  walletDot: {
    width: 8,
    height: 8,
    borderRadius: "50%",
    flexShrink: 0,
  },
  walletDotConnected: {
    background: palette.accent,
    boxShadow: `0 0 8px ${palette.accentGlow}, 0 0 2px ${palette.accent}`,
    animation: "pulse 2s ease-in-out infinite",
  },
  walletDotDisconnected: {
    background: palette.textDim,
    opacity: 0.4,
  },
  walletRole: {
    fontSize: 10,
    textTransform: "uppercase" as const,
    letterSpacing: "1.5px",
    color: palette.textDim,
    marginBottom: 2,
  },
  walletAddr: {
    fontSize: 12,
    color: palette.textBright,
    fontFamily: FONT_MONO,
  },

  // ── Main Layout ───────────────────────────────
  mainGrid: {
    display: "grid",
    gridTemplateColumns: "380px 1fr",
    gap: 24,
    alignItems: "start",
  },

  // ── Panel ─────────────────────────────────────
  panel: {
    background: palette.surface,
    border: `1px solid ${palette.border}`,
  },
  panelHeader: {
    padding: "14px 18px",
    borderBottom: `1px solid ${palette.border}`,
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  panelTitle: {
    fontFamily: FONT_DISPLAY,
    fontSize: 11,
    fontWeight: 700,
    textTransform: "uppercase" as const,
    letterSpacing: "2px",
    color: palette.textDim,
  },
  panelBody: {
    padding: "20px 18px",
  },

  // ── Form ──────────────────────────────────────
  formGroup: {
    marginBottom: 18,
  },
  label: {
    display: "block",
    fontSize: 10,
    textTransform: "uppercase" as const,
    letterSpacing: "1.5px",
    color: palette.textDim,
    marginBottom: 8,
  },
  input: {
    width: "100%",
    background: palette.bg,
    border: `1px solid ${palette.border}`,
    color: palette.textBright,
    fontFamily: FONT_MONO,
    fontSize: 13,
    padding: "10px 14px",
    outline: "none",
    transition: "border-color 0.15s",
    boxSizing: "border-box" as const,
  },

  // ── Buttons ───────────────────────────────────
  btnPrimary: {
    background: palette.accent,
    color: palette.bg,
    border: "none",
    fontFamily: FONT_DISPLAY,
    fontSize: 11,
    fontWeight: 700,
    textTransform: "uppercase" as const,
    letterSpacing: "1.5px",
    padding: "12px 24px",
    cursor: "pointer",
    width: "100%",
    transition: "all 0.15s",
  },
  btnOutline: {
    background: "transparent",
    color: palette.text,
    border: `1px solid ${palette.border}`,
    fontFamily: FONT_MONO,
    fontSize: 11,
    fontWeight: 500,
    padding: "8px 16px",
    cursor: "pointer",
    transition: "all 0.15s",
    letterSpacing: "0.5px",
  },
  btnYes: {
    background: palette.accentDim,
    color: palette.accent,
    border: `1px solid ${palette.accent}`,
    fontFamily: FONT_MONO,
    fontSize: 11,
    fontWeight: 700,
    padding: "6px 18px",
    cursor: "pointer",
    letterSpacing: "1px",
    textTransform: "uppercase" as const,
  },
  btnNo: {
    background: palette.dangerDim,
    color: palette.danger,
    border: `1px solid ${palette.danger}`,
    fontFamily: FONT_MONO,
    fontSize: 11,
    fontWeight: 700,
    padding: "6px 18px",
    cursor: "pointer",
    letterSpacing: "1px",
    textTransform: "uppercase" as const,
  },
  btnClose: {
    background: palette.warningDim,
    color: palette.warning,
    border: `1px solid ${palette.warning}`,
    fontFamily: FONT_MONO,
    fontSize: 10,
    fontWeight: 700,
    padding: "5px 14px",
    cursor: "pointer",
    letterSpacing: "1px",
    textTransform: "uppercase" as const,
  },
  btnDisabled: {
    opacity: 0.35,
    cursor: "not-allowed",
    pointerEvents: "none" as const,
  },

  // ── Market Card ───────────────────────────────
  marketCard: {
    background: palette.surfaceRaised,
    border: `1px solid ${palette.border}`,
    padding: "16px 18px",
    marginBottom: 12,
  },
  marketQuestion: {
    fontSize: 14,
    color: palette.textBright,
    fontWeight: 600,
    marginBottom: 10,
    lineHeight: 1.5,
  },
  marketMeta: {
    display: "flex",
    gap: 16,
    flexWrap: "wrap" as const,
    marginBottom: 14,
  },
  metaTag: {
    fontSize: 10,
    color: palette.textDim,
    letterSpacing: "0.5px",
  },
  metaValue: {
    color: palette.text,
  },
  marketActions: {
    display: "flex",
    gap: 8,
    alignItems: "center",
    paddingTop: 12,
    borderTop: `1px solid ${palette.border}`,
  },
  actionLabel: {
    fontSize: 10,
    color: palette.textDim,
    textTransform: "uppercase" as const,
    letterSpacing: "1px",
    marginRight: 4,
  },

  // ── Status ────────────────────────────────────
  statusBadge: {
    display: "inline-block",
    fontSize: 9,
    fontWeight: 700,
    textTransform: "uppercase" as const,
    letterSpacing: "1.5px",
    padding: "3px 8px",
    border: "1px solid",
  },
  statusOpen: {
    color: palette.accent,
    borderColor: palette.accent,
    background: palette.accentDim,
  },
  statusClosed: {
    color: palette.textDim,
    borderColor: palette.border,
    background: "transparent",
  },

  // ── Error ─────────────────────────────────────
  errorBar: {
    background: palette.dangerDim,
    border: `1px solid ${palette.danger}`,
    color: palette.danger,
    padding: "10px 16px",
    marginBottom: 20,
    fontSize: 12,
    fontFamily: FONT_MONO,
  },

  // ── Empty ─────────────────────────────────────
  empty: {
    padding: "40px 20px",
    textAlign: "center" as const,
    color: palette.textDim,
    fontSize: 12,
    letterSpacing: "0.5px",
  },
  emptyIcon: {
    fontSize: 28,
    marginBottom: 12,
    opacity: 0.3,
  },
};

// ─── Keyframes (injected once) ──────────────────────────────────────────

const KEYFRAMES = `
@import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Space+Mono:wght@400;700&display=swap');

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes slideIn {
  from { opacity: 0; transform: translateX(-8px); }
  to { opacity: 1; transform: translateX(0); }
}

* { margin: 0; padding: 0; box-sizing: border-box; }

html { -webkit-font-smoothing: antialiased; }

input:focus {
  border-color: ${palette.borderFocus} !important;
  box-shadow: 0 0 0 1px ${palette.accentGlow};
}

button:hover:not(:disabled) {
  filter: brightness(1.15);
}

::-webkit-scrollbar { width: 6px; }
::-webkit-scrollbar-track { background: ${palette.bg}; }
::-webkit-scrollbar-thumb { background: ${palette.border}; }
::-webkit-scrollbar-thumb:hover { background: ${palette.textDim}; }
`;

// ─── Helpers ────────────────────────────────────────────────────────────

function truncAddr(addr: string): string {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function truncId(id: string): string {
  return `${id.slice(0, 10)}...${id.slice(-6)}`;
}

// ─── Components ─────────────────────────────────────────────────────────

function WalletCard({
  role,
  label,
  address,
  connected,
  delay,
}: {
  role: string;
  label: string;
  address: string;
  connected: boolean;
  delay: number;
}) {
  return (
    <div
      style={{
        ...styles.walletCard,
        animation: `fadeIn 0.4s ease ${delay}ms both`,
      }}
    >
      <div
        style={{
          ...styles.walletDot,
          ...(connected ? styles.walletDotConnected : styles.walletDotDisconnected),
        }}
      />
      <div>
        <div style={styles.walletRole}>{label}</div>
        <div style={styles.walletAddr}>{truncAddr(address)}</div>
      </div>
      <div style={{ marginLeft: "auto", fontSize: 10, color: palette.textDim }}>
        {connected ? "live" : "offline"}
      </div>
    </div>
  );
}

// ─── App ────────────────────────────────────────────────────────────────

export default function App() {
  const {
    wallets,
    connections,
    isConnected,
    connecting,
    error: yellowError,
    connectAll,
    disconnect,
  } = useYellow();

  const {
    markets,
    loading,
    error: marketError,
    createMarket,
    refreshMarkets,
    resolveMarket,
    closeMarket,
  } = useMarket(connections);

  const [question, setQuestion] = useState("Will ETH hit $5,000 by June 2025?");
  const [betAmount, setBetAmount] = useState("1");
  const [resolvedIds, setResolvedIds] = useState<Set<string>>(new Set());
  const [resolvedOutcomes, setResolvedOutcomes] = useState<Record<string, 0 | 1>>({});

  // Auto-refresh markets when connected
  useEffect(() => {
    if (isConnected) {
      refreshMarkets();
    }
  }, [isConnected]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    const amountMicro = (parseFloat(betAmount) * 1_000_000).toString();
    await createMarket(question.trim(), amountMicro);
    setQuestion("");
    setBetAmount("1");
  };

  const handleResolve = async (id: `0x${string}`, outcome: 0 | 1, version: number) => {
    await resolveMarket(id, outcome, version);
    setResolvedIds((prev) => new Set(prev).add(id));
    setResolvedOutcomes((prev) => ({ ...prev, [id]: outcome }));
  };

  const handleClose = async (id: `0x${string}`) => {
    const outcome = resolvedOutcomes[id] ?? 0;
    await closeMarket(id, outcome);
    setResolvedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const error = yellowError || marketError;

  return (
    <div style={styles.root}>
      <style>{KEYFRAMES}</style>
      <div style={styles.scanlines} />

      <div style={styles.container}>
        {/* ── Header ─────────────────────────── */}
        <header style={styles.header}>
          <div>
            <span style={styles.logo}>
              Yellow
              <span style={{ color: palette.textBright }}> Markets</span>
            </span>
            <span style={styles.logoSub}>Prediction Market on Yellow Network</span>
          </div>
          <div style={styles.headerRight}>
            {isConnected ? (
              <>
                <button style={styles.btnOutline} onClick={refreshMarkets}>
                  Refresh
                </button>
                <button
                  style={{ ...styles.btnOutline, borderColor: palette.danger, color: palette.danger }}
                  onClick={disconnect}
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button
                style={{
                  ...styles.btnPrimary,
                  width: "auto",
                  ...(connecting ? styles.btnDisabled : {}),
                }}
                onClick={connectAll}
                disabled={connecting}
              >
                {connecting ? "Connecting..." : "Connect All Wallets"}
              </button>
            )}
          </div>
        </header>

        {/* ── Error Bar ──────────────────────── */}
        {error && <div style={styles.errorBar}>{error}</div>}

        {/* ── Wallet Bar ─────────────────────── */}
        <div style={styles.walletBar}>
          <WalletCard
            role="bettorA"
            label="Bettor A"
            address={wallets.bettorA.address}
            connected={!!connections.bettorA}
            delay={0}
          />
          <WalletCard
            role="bettorB"
            label="Bettor B"
            address={wallets.bettorB.address}
            connected={!!connections.bettorB}
            delay={80}
          />
          <WalletCard
            role="judge"
            label="Judge"
            address={wallets.judge.address}
            connected={!!connections.judge}
            delay={160}
          />
        </div>

        {/* ── Main Grid ──────────────────────── */}
        <div style={styles.mainGrid}>
          {/* ── Left: Create Market ──────────── */}
          <div style={{ ...styles.panel, animation: "fadeIn 0.5s ease 200ms both" }}>
            <div style={styles.panelHeader}>
              <span style={styles.panelTitle}>New Market</span>
            </div>
            <div style={styles.panelBody}>
              <form onSubmit={handleCreate}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Question</label>
                  <input
                    style={styles.input}
                    type="text"
                    placeholder="Will ETH hit $5,000?"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    disabled={!isConnected}
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Bet Amount (USD)</label>
                  <input
                    style={styles.input}
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={betAmount}
                    onChange={(e) => setBetAmount(e.target.value)}
                    disabled={!isConnected}
                  />
                </div>
                <div style={{ ...styles.formGroup, marginBottom: 0 }}>
                  <button
                    type="submit"
                    style={{
                      ...styles.btnPrimary,
                      ...(!isConnected || loading ? styles.btnDisabled : {}),
                    }}
                    disabled={!isConnected || loading}
                  >
                    {loading ? "Creating..." : "Create Market"}
                  </button>
                </div>
              </form>

              <div
                style={{
                  marginTop: 20,
                  padding: "12px 14px",
                  background: palette.bg,
                  border: `1px solid ${palette.border}`,
                  fontSize: 11,
                  color: palette.textDim,
                  lineHeight: 1.7,
                }}
              >
                <div style={{ marginBottom: 6, color: palette.text, fontWeight: 600 }}>
                  How it works
                </div>
                <div>
                  Each bettor locks the bet amount.
                  <br />
                  The judge resolves: winner takes all.
                  <br />
                  Weights: [1, 1, 2] &middot; Quorum: 2
                </div>
              </div>
            </div>
          </div>

          {/* ── Right: Active Markets ────────── */}
          <div style={{ ...styles.panel, animation: "fadeIn 0.5s ease 300ms both" }}>
            <div style={styles.panelHeader}>
              <span style={styles.panelTitle}>Active Markets</span>
              <span style={{ fontSize: 11, color: palette.textDim }}>
                {markets.length} open
              </span>
            </div>
            <div style={styles.panelBody}>
              {!isConnected ? (
                <div style={styles.empty}>
                  <div style={styles.emptyIcon}>&#9678;</div>
                  Connect wallets to view markets
                </div>
              ) : markets.length === 0 ? (
                <div style={styles.empty}>
                  <div style={styles.emptyIcon}>&#9673;</div>
                  No active markets
                </div>
              ) : (
                markets.map((market, i) => {
                  const isResolved = resolvedIds.has(market.appSessionId);

                  return (
                    <div
                      key={market.appSessionId}
                      style={{
                        ...styles.marketCard,
                        animation: `slideIn 0.3s ease ${i * 60}ms both`,
                      }}
                    >
                      <div style={styles.marketQuestion}>{market.question}</div>
                      <div style={styles.marketMeta}>
                        <span style={styles.metaTag}>
                          ID{" "}
                          <span style={styles.metaValue}>
                            {/* {truncId(market.appSessionId)} */}
                            {market.appSessionId}
                          </span>
                        </span>
                        <span style={styles.metaTag}>
                          v<span style={styles.metaValue}>{market.version}</span>
                        </span>
                        <span
                          style={{
                            ...styles.statusBadge,
                            ...(isResolved
                              ? { color: palette.warning, borderColor: palette.warning, background: palette.warningDim }
                              : market.status === "open"
                              ? styles.statusOpen
                              : styles.statusClosed),
                          }}
                        >
                          {isResolved ? "resolved" : market.status}
                        </span>
                      </div>

                      <div style={styles.marketActions}>
                        {isResolved ? (
                          <>
                            <span style={styles.actionLabel}>Settled &rarr;</span>
                            <button
                              style={{
                                ...styles.btnClose,
                                ...(loading ? styles.btnDisabled : {}),
                              }}
                              onClick={() => handleClose(market.appSessionId)}
                              disabled={loading}
                            >
                              Close &amp; Settle
                            </button>
                          </>
                        ) : (
                          <>
                            <span style={styles.actionLabel}>Judge</span>
                            <button
                              style={{
                                ...styles.btnYes,
                                ...(loading ? styles.btnDisabled : {}),
                              }}
                              onClick={() =>
                                handleResolve(market.appSessionId, 0, market.version)
                              }
                              disabled={loading}
                            >
                              Yes
                            </button>
                            <button
                              style={{
                                ...styles.btnNo,
                                ...(loading ? styles.btnDisabled : {}),
                              }}
                              onClick={() =>
                                handleResolve(market.appSessionId, 1, market.version)
                              }
                              disabled={loading}
                            >
                              No
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* ── Footer ─────────────────────────── */}
        <div
          style={{
            marginTop: 32,
            paddingTop: 16,
            borderTop: `1px solid ${palette.border}`,
            display: "flex",
            justifyContent: "space-between",
            fontSize: 10,
            color: palette.textDim,
            letterSpacing: "0.5px",
          }}
        >
          <span>Yellow Network &middot; Sepolia Testnet &middot; NitroRPC/0.4</span>
          <span>
            Token: ytest.usd &middot; Clearnode: clearnet-sandbox.yellow.com
          </span>
        </div>
      </div>
    </div>
  );
}
