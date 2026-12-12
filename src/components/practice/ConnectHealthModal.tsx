"use client";

import { useId } from "react";

import { ModalBtn, ModalShell } from "@/components/primitives";
import { HEALTH_PROVIDERS } from "@/lib/constants/health";
import { colors } from "@/lib/design/colors";
import {
  useConnectHealth,
  useDisconnectHealth,
  useHealth,
  type HealthProviderView,
} from "@/hooks/useHealth";

/*
 * ConnectHealthModal (task 9.3).
 *
 * Three mock providers, each with a Connect / Disconnect button. The
 * server seeds 14 days of DailyMetric rows on connect (deterministic
 * PRNG keyed by dateKey + providerId) and strips this provider's
 * contributions on disconnect, deleting days that end up without any
 * source. The UI here is a thin viewer over that server state.
 *
 * The prototype interleaved the mock sync with artificial network
 * latency for a "syncing…" feel; we skip that — a local mutation that
 * completes in <100ms is fine. When Phase 11b/c swaps in real OAuth
 * adapters the button labels and pending states stay the same; only
 * the handler delegates to a real Oura/Whoop flow.
 */

interface Props {
  onClose: () => void;
}

export function ConnectHealthModal({ onClose }: Props) {
  const titleId = useId();
  const { data, isPending } = useHealth();
  const connect = useConnectHealth();
  const disconnect = useDisconnectHealth();

  const providers = data?.data.providers ?? [];
  const byId = new Map<string, HealthProviderView>();
  for (const p of providers) byId.set(p.providerId, p);

  const busy = connect.isPending || disconnect.isPending;

  return (
    <ModalShell onClose={onClose} labelledBy={titleId}>
      <div className="fade-in">
        <div className="mono-label" style={{ color: colors.accent, marginBottom: 10 }}>
          Health
        </div>
        <h2
          id={titleId}
          className="serif"
          style={{
            fontSize: 26,
            fontWeight: 300,
            fontStyle: "italic",
            margin: 0,
            letterSpacing: "-0.01em",
            lineHeight: 1.3,
          }}
        >
          Your body, in the background.
        </h2>
        <p
          className="serif"
          style={{
            fontSize: 15,
            color: colors.textMuted,
            lineHeight: 1.6,
            marginTop: 12,
            marginBottom: 24,
            fontStyle: "italic",
          }}
        >
          Sleep, heart-rate variability, recovery — shown on Today without ritual. Mocked for now;
          real Oura and Whoop sync arrives in a later phase.
        </p>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 12,
            borderTop: `1px solid ${colors.rule}`,
          }}
        >
          {HEALTH_PROVIDERS.map((provider) => {
            const row = byId.get(provider.id);
            const connected = row?.connected ?? false;
            return (
              <div
                key={provider.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "16px 4px",
                  borderBottom: `1px solid ${colors.rule}`,
                  gap: 16,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div
                    className="serif"
                    style={{ fontSize: 18, color: colors.text, marginBottom: 2 }}
                  >
                    {provider.name}
                  </div>
                  <div
                    className="serif"
                    style={{
                      fontSize: 13,
                      fontStyle: "italic",
                      color: colors.textFaint,
                    }}
                  >
                    {provider.blurb}
                  </div>
                </div>
                <div style={{ flexShrink: 0 }}>
                  {connected ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => disconnect.mutate({ providerId: provider.id })}
                      className="mono-label"
                      style={{
                        background: "transparent",
                        border: `1px solid ${colors.rule}`,
                        color: colors.textMuted,
                        padding: "8px 14px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      Disconnect
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy || isPending}
                      onClick={() => connect.mutate({ providerId: provider.id })}
                      className="mono-label"
                      style={{
                        background: "transparent",
                        border: `1px solid ${colors.accent}`,
                        color: colors.accent,
                        padding: "8px 14px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      Connect
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            marginTop: 24,
            paddingTop: 16,
            borderTop: `1px solid ${colors.rule}`,
          }}
        >
          <ModalBtn onClick={onClose} subdued>
            Close
          </ModalBtn>
        </div>
      </div>
    </ModalShell>
  );
}
