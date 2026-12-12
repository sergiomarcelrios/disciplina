"use client";

import { useState } from "react";

import { colors } from "@/lib/design/colors";

/*
 * Read-only profile surface (task 5.15). Used at the top of the
 * Reflection view (Phase 6) so self-concept lives in the reflection
 * pane rather than the action pane.
 *
 * Three states:
 *   - No profile / skipped: subtle CTA to shape one (calls onRedo).
 *   - Migrated user (legacy): renders empty narrative cleanly without
 *     the redo CTA; they're "completed" but have no content.
 *   - Committed: renders name, narrative, tone, horizon, coachingNote,
 *     and offers an Edit affordance + a Redo onboarding affordance
 *     (the latter is a destructive-ish two-step confirm).
 *
 * Pure component: parent (Reflection in P6) wires onEdit + onRedo to
 * the appropriate mutations. Shipping without baked-in API calls
 * keeps the Phase 6 wire-up free to choose its own pattern.
 */

export interface ProfileSummary {
  name: string | null;
  narrative: string | null;
  /** "gentle" | "balanced" | "direct" — null when never set. */
  coachingTone: string | null;
  coachingNote: string | null;
  /** "week" | "month" | "year" | "decade" | "unclear" — null when never set. */
  commitmentHorizon: string | null;
  completedAt: Date | null;
  skipped: boolean;
}

interface ProfileSectionProps {
  profile: ProfileSummary | null;
  onEdit: () => void;
  /** Called when the user confirms "redo onboarding". */
  onRedo: () => void;
}

export function ProfileSection({ profile, onEdit, onRedo }: ProfileSectionProps) {
  const [confirmRedo, setConfirmRedo] = useState(false);

  // committed = profile exists, completed, and not skipped. Skipped
  // users + unprofiled users both get the "shape one" CTA.
  const committed = !!profile?.completedAt && !profile.skipped;

  if (!committed) {
    return (
      <section
        style={{
          marginBottom: 48,
          paddingBottom: 40,
          borderBottom: `1px solid ${colors.rule}`,
        }}
      >
        <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 4 }}>
          Who you are
        </div>
        <div
          className="serif"
          style={{
            fontStyle: "italic",
            fontSize: 14,
            color: colors.textMuted,
            marginBottom: 18,
            lineHeight: 1.5,
          }}
        >
          The profile was never shaped. A short conversation would give the coach, the essay, and
          the patterns real context to work with.
        </div>
        <button
          onClick={onRedo}
          type="button"
          className="mono-label"
          style={{
            background: "transparent",
            border: `1px solid ${colors.accent}`,
            color: colors.accent,
            padding: "12px 22px",
            cursor: "pointer",
          }}
        >
          Shape a profile →
        </button>
      </section>
    );
  }

  return (
    <section
      style={{
        marginBottom: 48,
        paddingBottom: 40,
        borderBottom: `1px solid ${colors.rule}`,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          marginBottom: 24,
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <div>
          <div className="mono-label" style={{ color: colors.accent, marginBottom: 4 }}>
            Who you are
          </div>
          <div
            className="serif"
            style={{
              fontStyle: "italic",
              fontSize: 14,
              color: colors.textMuted,
            }}
          >
            the profile you shaped
          </div>
        </div>
        <button
          onClick={onEdit}
          type="button"
          className="mono-label"
          style={{
            background: "transparent",
            border: `1px solid ${colors.rule}`,
            color: colors.text,
            padding: "10px 18px",
            cursor: "pointer",
          }}
        >
          Edit →
        </button>
      </div>

      {profile?.name && (
        <div
          className="serif"
          style={{ fontSize: 22, color: colors.text, fontWeight: 400, marginBottom: 14 }}
        >
          {profile.name}
        </div>
      )}

      {profile?.narrative && (
        <blockquote
          style={{
            margin: 0,
            padding: 0,
            borderLeft: `1px solid ${colors.accent}`,
            paddingLeft: 20,
            marginBottom: 20,
          }}
        >
          <div
            className="serif"
            style={{
              fontSize: 17,
              color: colors.text,
              fontStyle: "italic",
              lineHeight: 1.6,
              fontWeight: 300,
            }}
          >
            {profile.narrative}
          </div>
        </blockquote>
      )}

      <div
        style={{
          display: "flex",
          gap: 32,
          flexWrap: "wrap",
          marginTop: 20,
          paddingTop: 16,
          borderTop: `1px solid ${colors.rule}`,
        }}
      >
        {profile?.coachingTone && (
          <div>
            <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 6 }}>
              Tone
            </div>
            <div
              className="serif"
              style={{ fontSize: 15, color: colors.text, fontStyle: "italic" }}
            >
              {profile.coachingTone}
            </div>
          </div>
        )}
        {profile?.commitmentHorizon && profile.commitmentHorizon !== "unclear" && (
          <div>
            <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 6 }}>
              Horizon
            </div>
            <div
              className="serif"
              style={{ fontSize: 15, color: colors.text, fontStyle: "italic" }}
            >
              the {profile.commitmentHorizon}
            </div>
          </div>
        )}
      </div>

      {profile?.coachingNote && (
        <div
          style={{
            marginTop: 20,
            paddingTop: 16,
            borderTop: `1px solid ${colors.rule}`,
          }}
        >
          <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 6 }}>
            Note to the coach
          </div>
          <div
            className="serif"
            style={{
              fontSize: 14,
              color: colors.textMuted,
              fontStyle: "italic",
              lineHeight: 1.5,
            }}
          >
            {profile.coachingNote}
          </div>
        </div>
      )}

      <div style={{ marginTop: 24 }}>
        {confirmRedo ? (
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <span className="mono-label" style={{ color: colors.danger }}>
              Start the conversation over?
            </span>
            <button
              onClick={onRedo}
              type="button"
              className="mono-label"
              style={{
                background: colors.danger,
                border: `1px solid ${colors.danger}`,
                color: colors.bg,
                padding: "6px 12px",
                cursor: "pointer",
              }}
            >
              Yes, redo
            </button>
            <button
              onClick={() => setConfirmRedo(false)}
              type="button"
              className="mono-label"
              style={{
                background: "transparent",
                border: "none",
                color: colors.textMuted,
                padding: "6px 8px",
                cursor: "pointer",
              }}
            >
              cancel
            </button>
            <span
              className="serif"
              style={{
                fontSize: 12,
                fontStyle: "italic",
                color: colors.textFaint,
                width: "100%",
                lineHeight: 1.5,
                marginTop: 6,
              }}
            >
              Your existing identities and habits will stay. Only the profile is reshaped.
            </span>
          </div>
        ) : (
          <button
            onClick={() => setConfirmRedo(true)}
            type="button"
            className="mono-label"
            style={{
              background: "none",
              border: "none",
              color: colors.textFaint,
              cursor: "pointer",
              padding: 0,
              textDecoration: "underline",
              textDecorationColor: colors.ruleLight,
              textUnderlineOffset: 4,
            }}
          >
            Redo onboarding
          </button>
        )}
      </div>
    </section>
  );
}
