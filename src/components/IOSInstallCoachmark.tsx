"use client";

import { useEffect, useState } from "react";

import { colors } from "@/lib/design/colors";

/*
 * IOSInstallCoachmark (task 8.10).
 *
 * On iOS Safari, web push requires the user to first "Add to Home
 * Screen." This component detects iOS Safari + not-yet-installed and
 * shows a one-time overlay explaining the step. Dismissal stored in
 * localStorage — the overlay never reappears on the same browser.
 *
 * Detection:
 *   - iOS: userAgent contains "iPhone"/"iPad"/"iPod".
 *   - Not installed: `matchMedia("(display-mode: standalone)").matches
 *     === false` AND (navigator as iOS).standalone is falsy (Safari's
 *     non-standard flag is the iOS-truth source).
 *
 * Render-guarded by a mounted flag so SSR doesn't emit anything (the
 * detection needs window).
 */

const STORAGE_KEY = "disciplina:ios-coachmark-dismissed-v1";

export function IOSInstallCoachmark() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const ua = window.navigator.userAgent || "";
    const isIOS = /iPhone|iPad|iPod/.test(ua);
    if (!isIOS) return;

    // Already installed as a PWA.
    const standalone = window.matchMedia("(display-mode: standalone)").matches;
    // Safari-specific: navigator.standalone is true when launched from
    // the home screen. TypeScript doesn't know about it.
    const iosStandalone = Boolean(
      (window.navigator as Navigator & { standalone?: boolean }).standalone,
    );
    if (standalone || iosStandalone) return;

    if (window.localStorage.getItem(STORAGE_KEY) === "1") return;
    // Synchronizing with the external system (userAgent + matchMedia
    // + localStorage); the rule's cascade concern doesn't apply here
    // because the setter only fires once per mount after async checks.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVisible(true);
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // Private mode — best-effort. Next visit re-shows; acceptable.
    }
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-labelledby="ios-coachmark-title"
      style={{
        position: "fixed",
        left: 0,
        right: 0,
        bottom: 0,
        padding: 20,
        background: colors.surface,
        borderTop: `1px solid ${colors.ruleLight}`,
        zIndex: 100,
      }}
    >
      <div
        id="ios-coachmark-title"
        className="mono-label"
        style={{ color: colors.accent, marginBottom: 8 }}
      >
        Install to receive reminders
      </div>
      <p
        className="serif"
        style={{
          fontStyle: "italic",
          fontSize: 14,
          color: colors.textMuted,
          lineHeight: 1.6,
          margin: 0,
        }}
      >
        Notifications on iOS require Add to Home Screen first. Tap the share icon below, then choose{" "}
        <strong style={{ color: colors.text }}>Add to Home Screen</strong>. Open the installed app
        to finish enabling.
      </p>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
        <button
          onClick={dismiss}
          type="button"
          className="mono-label"
          style={{
            background: "transparent",
            border: `1px solid ${colors.rule}`,
            color: colors.text,
            padding: "8px 16px",
            cursor: "pointer",
          }}
        >
          Got it
        </button>
      </div>
    </div>
  );
}
