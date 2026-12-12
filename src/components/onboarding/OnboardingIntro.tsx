"use client";

import { colors } from "@/lib/design/colors";

/*
 * Step 1 of the onboarding flow (task 5.10). Hero copy + the two
 * actions: "Begin →" advances to the conversation, "Skip for now"
 * marks the profile as skipped so the middleware (5.14) lets the
 * user past the gate without an interview.
 *
 * Pure presentation — the parent (OnboardingFlow) wires the actions
 * to state changes + the skip mutation.
 */
interface OnboardingIntroProps {
  onBegin: () => void;
  onSkip: () => void;
  /** Disable buttons while a skip mutation is in flight. */
  busy?: boolean;
}

export function OnboardingIntro({ onBegin, onSkip, busy }: OnboardingIntroProps) {
  return (
    <div className="fade-in" style={{ paddingTop: 48 }}>
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 20 }}>
        Beginning
      </div>
      <h1
        className="serif"
        style={{
          fontSize: 40,
          fontWeight: 300,
          margin: 0,
          letterSpacing: "-0.02em",
          lineHeight: 1.15,
          color: colors.text,
        }}
      >
        Before we begin,
        <br />
        <span style={{ fontStyle: "italic" }}>there are things worth asking.</span>
      </h1>
      <p
        className="serif"
        style={{
          fontSize: 17,
          color: colors.textMuted,
          marginTop: 28,
          lineHeight: 1.65,
          fontStyle: "italic",
        }}
      >
        Disciplina works better when it knows you — not a username or a photo, but the shape of what
        you&rsquo;re building and why. A short conversation. You can answer by voice or by typing,
        whichever feels right.
      </p>
      <p
        className="serif"
        style={{
          fontSize: 15,
          color: colors.textFaint,
          marginTop: 18,
          lineHeight: 1.6,
          fontStyle: "italic",
        }}
      >
        Five or six questions. Ten minutes.
      </p>
      <div
        style={{
          marginTop: 44,
          display: "flex",
          gap: 16,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <button
          onClick={onBegin}
          disabled={busy}
          type="button"
          className="mono-label"
          style={{
            background: colors.accent,
            border: `1px solid ${colors.accent}`,
            color: colors.bg,
            padding: "14px 28px",
            cursor: busy ? "wait" : "pointer",
          }}
        >
          Begin →
        </button>
        <button
          onClick={onSkip}
          disabled={busy}
          type="button"
          className="mono-label"
          style={{
            background: "none",
            border: "none",
            color: colors.textFaint,
            cursor: busy ? "wait" : "pointer",
            padding: "14px 8px",
            textDecoration: "underline",
            textDecorationColor: colors.ruleLight,
            textUnderlineOffset: 3,
          }}
        >
          Skip for now
        </button>
      </div>
    </div>
  );
}
