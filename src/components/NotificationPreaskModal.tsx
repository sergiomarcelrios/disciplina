"use client";

import { useId, useState } from "react";

import { ModalBtn, ModalShell } from "@/components/primitives";
import { colors } from "@/lib/design/colors";
import { usePushSubscribe } from "@/hooks/usePushSubscribe";

/*
 * NotificationPreaskModal (task 8.5).
 *
 * Appears before we trigger `Notification.requestPermission()` — the
 * native browser prompt is a one-shot resource we don't want to burn
 * on a user who doesn't yet know what they're opting into. The modal
 * sells the value ("quiet nudges at the times you set") and the user
 * clicks "Enable" only when they're ready.
 *
 * "Enable" runs the three-step flow via usePushSubscribe:
 *   permission → pushManager.subscribe → POST /api/push/subscribe.
 * On success we call `onEnabled` so the parent can close + refresh
 * any state that depended on the subscription landing.
 *
 * "Not now" calls `onDefer` — no browser prompt was fired, so the
 * modal can reappear later when the user flips the toggle on.
 */

interface NotificationPreaskModalProps {
  onEnabled: () => void;
  onDefer: () => void;
}

export function NotificationPreaskModal({ onEnabled, onDefer }: NotificationPreaskModalProps) {
  const titleId = useId();
  const { state, error, subscribe, permission } = usePushSubscribe();
  const [settled, setSettled] = useState(false);

  const busy = state !== "idle" && state !== "error";

  async function handleEnable() {
    const ok = await subscribe();
    setSettled(true);
    if (ok) onEnabled();
  }

  // A permission-denied result doesn't close the modal automatically —
  // the user might want to read the copy and act (check browser settings).
  // "Not now" always closes.
  const deniedByBrowser = settled && permission === "denied";

  return (
    <ModalShell onClose={onDefer} labelledBy={titleId}>
      <div className="fade-in">
        <div className="mono-label" style={{ color: colors.accent, marginBottom: 10 }}>
          Reminders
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
          A quiet nudge at the time you set.
        </h2>
        <p
          className="serif"
          style={{
            fontSize: 15,
            color: colors.textMuted,
            lineHeight: 1.6,
            marginTop: 16,
            fontStyle: "italic",
          }}
        >
          Notifications only fire at the times you schedule. No marketing, no noise — just the habit
          you committed to, at the minute you meant it. You can mute or narrow them any time.
        </p>

        {error && (
          <p
            className="serif"
            style={{
              fontStyle: "italic",
              fontSize: 14,
              color: colors.danger,
              marginTop: 16,
              lineHeight: 1.5,
            }}
          >
            {error}
          </p>
        )}

        {deniedByBrowser && (
          <p
            className="serif"
            style={{
              fontStyle: "italic",
              fontSize: 13,
              color: colors.textFaint,
              marginTop: 8,
              lineHeight: 1.5,
            }}
          >
            Browser permission is blocked. Open your browser&rsquo;s notification settings for this
            site to enable it.
          </p>
        )}

        <div
          style={{
            display: "flex",
            gap: 12,
            justifyContent: "flex-end",
            marginTop: 28,
            paddingTop: 20,
            borderTop: `1px solid ${colors.rule}`,
          }}
        >
          <ModalBtn onClick={onDefer} subdued>
            Not now
          </ModalBtn>
          <ModalBtn onClick={handleEnable} primary disabled={busy || deniedByBrowser}>
            {busy ? "Enabling…" : "Enable reminders"}
          </ModalBtn>
        </div>
      </div>
    </ModalShell>
  );
}
