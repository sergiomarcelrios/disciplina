"use client";

import { colors } from "@/lib/design/colors";
import { describeFrequency } from "@/lib/helpers/frequency";
import type { SynthesizedHabit, SynthesizedIdentity } from "@/lib/prompts/onboarding-synthesis";

/*
 * Per-identity card inside OnboardingReview (task 5.12). Editable
 * identity name + a list of synthesized habits with name editing +
 * delete affordances. Adding a brand-new habit isn't supported here —
 * the user can do that via Becoming → EditHabitModal once committed.
 *
 * Origin (the rationale Claude cited from the transcript) is shown
 * read-only as a reference but not editable; it's an artifact of
 * the synthesis, not user-authored content.
 *
 * Keeping habit edit minimal (name + delete) by design: the prototype
 * does the same. The synthesized why/howToStart/keepGoing are
 * thoughtful; pre-commit edit invites tinkering at the worst moment
 * (right before the user has used the habit at all). Post-commit
 * edits via EditHabitModal fix anything that doesn't survive contact
 * with reality.
 */

interface IdentityEditorProps {
  identity: SynthesizedIdentity;
  onChange: (next: SynthesizedIdentity) => void;
  onRemove: () => void;
}

export function IdentityEditor({ identity, onChange, onRemove }: IdentityEditorProps) {
  const updateHabit = (i: number, next: SynthesizedHabit) => {
    onChange({
      ...identity,
      habits: identity.habits.map((h, j) => (j === i ? next : h)),
    });
  };
  const removeHabit = (i: number) => {
    onChange({
      ...identity,
      habits: identity.habits.filter((_, j) => j !== i),
    });
  };

  return (
    <div style={{ border: `1px solid ${colors.rule}`, padding: 22, marginBottom: 16 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <input
          value={identity.name}
          onChange={(e) => onChange({ ...identity, name: e.target.value })}
          placeholder="identity name…"
          aria-label="Identity name"
          className="serif"
          style={{
            flex: 1,
            background: "transparent",
            border: "none",
            borderBottom: `1px solid ${colors.ruleLight}`,
            color: colors.text,
            padding: "6px 0",
            fontSize: 20,
            fontStyle: "italic",
            fontWeight: 400,
            outline: "none",
          }}
        />
        <button
          onClick={onRemove}
          type="button"
          aria-label={`Remove identity ${identity.name}`}
          className="mono-label"
          style={{
            background: "none",
            border: "none",
            color: colors.textFaint,
            cursor: "pointer",
            padding: "6px 8px",
            fontSize: 16,
            lineHeight: 1,
          }}
        >
          ×
        </button>
      </div>

      {identity.origin && (
        <div
          className="serif"
          style={{
            fontStyle: "italic",
            fontSize: 12,
            color: colors.textFaint,
            marginTop: 8,
            lineHeight: 1.5,
          }}
        >
          {identity.origin}
        </div>
      )}

      <div style={{ marginTop: 20 }}>
        <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 10 }}>
          Practices
        </div>
        {identity.habits.map((habit, idx) => (
          <div
            key={idx}
            style={{
              padding: "10px 0",
              borderTop: idx === 0 ? "none" : `1px solid ${colors.rule}`,
            }}
          >
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                value={habit.name}
                onChange={(e) => updateHabit(idx, { ...habit, name: e.target.value })}
                placeholder="practice name…"
                aria-label={`Practice name ${idx + 1}`}
                className="serif"
                style={{
                  flex: 1,
                  background: "transparent",
                  border: "none",
                  color: colors.text,
                  padding: "4px 0",
                  fontSize: 15,
                  outline: "none",
                }}
              />
              <button
                onClick={() => removeHabit(idx)}
                type="button"
                aria-label={`Remove practice ${habit.name}`}
                className="mono-label"
                style={{
                  background: "none",
                  border: "none",
                  color: colors.textFaint,
                  cursor: "pointer",
                  padding: "2px 6px",
                  fontSize: 14,
                  lineHeight: 1,
                }}
              >
                ×
              </button>
            </div>
            {habit.why && (
              <div
                className="serif"
                style={{
                  fontStyle: "italic",
                  fontSize: 12,
                  color: colors.textMuted,
                  marginTop: 4,
                  lineHeight: 1.5,
                  paddingLeft: 2,
                }}
              >
                {habit.why}
              </div>
            )}
            <div
              className="mono-label"
              style={{
                color: colors.textFaint,
                marginTop: 4,
                fontSize: 9,
                paddingLeft: 2,
              }}
            >
              {describeFrequency(habit.frequency)}
            </div>
          </div>
        ))}
        {identity.habits.length === 0 && (
          <div
            className="serif"
            style={{
              fontStyle: "italic",
              fontSize: 12,
              color: colors.textFaint,
              padding: "8px 0",
            }}
          >
            No practices left in this identity. Remove it or add some via Becoming after commit.
          </div>
        )}
      </div>
    </div>
  );
}
