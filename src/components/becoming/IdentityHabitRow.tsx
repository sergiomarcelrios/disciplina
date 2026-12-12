"use client";

import { usePauseHabit, useResumeHabit } from "@/hooks/useHabitMutations";
import { colors } from "@/lib/design/colors";
import { consistency } from "@/lib/helpers/consistency";
import { describeFrequency } from "@/lib/helpers/frequency";
import type { HabitForStats, LogLookup } from "@/lib/helpers/types";
import type { HabitDto } from "@/lib/schemas/api-today";

/*
 * Per-habit row in IdentitiesView. Distinct from `HabitRow` (Today): no
 * tap-to-complete affordance — Becoming is a *configuration* view, not a
 * logging view. Shows name + frequency + paused/extra-identity badges,
 * the `why` quote, Edit/Pause/Resume actions, and the 30d consistency
 * pill on the right.
 *
 * Pause/Resume go through the existing mutation hooks (which already
 * invalidate both `["today"]` and `["becoming"]`); Edit hands off to the
 * parent so the EditHabitModal mount stays at the IdentitiesView level
 * and a single modal serves all rows.
 */

const CONSISTENCY_DAYS = 30;
const STRONG_PCT_THRESHOLD = 70;

interface IdentityHabitRowProps {
  habit: HabitDto;
  /** Identity this row is rendered under — used to compute "also: X" badges. */
  identityId: string;
  /** Map of (habitId, dateKey) → log shape for `consistency`. */
  lookup: LogLookup;
  /** Current wall clock — passed in (not derived) so tests can fake it. */
  now: Date;
  tz: string;
  onEdit: (habit: HabitDto) => void;
}

function toStatsHabit(habit: HabitDto): HabitForStats {
  return {
    id: habit.id,
    type: habit.type,
    target: habit.target,
    frequency: habit.frequency,
    pausedAt: habit.pausedAt ? new Date(habit.pausedAt) : null,
  };
}

export function IdentityHabitRow({
  habit,
  identityId,
  lookup,
  now,
  tz,
  onEdit,
}: IdentityHabitRowProps) {
  const pause = usePauseHabit();
  const resume = useResumeHabit();

  const c30 = consistency(toStatsHabit(habit), lookup, CONSISTENCY_DAYS, tz, now);
  const paused = habit.pausedAt != null;
  const freqText = describeFrequency(habit.frequency);
  const extraIdentities = habit.identities.filter((i) => i.id !== identityId).map((i) => i.name);

  return (
    <div
      style={{
        padding: "16px 0",
        borderBottom: `1px solid ${colors.rule}`,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "flex-start",
        gap: 16,
        opacity: paused ? 0.5 : 1,
      }}
    >
      <div style={{ flex: 1 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
          <div className="serif" style={{ fontSize: 16, color: colors.text }}>
            {habit.name}
          </div>
          {paused && (
            <span className="mono-label" style={{ color: colors.accentMuted, fontSize: 9 }}>
              paused
            </span>
          )}
          {freqText !== "daily" && (
            <span className="mono-label" style={{ color: colors.textFaint }}>
              {freqText}
            </span>
          )}
          {extraIdentities.map((name) => (
            <span
              key={name}
              className="mono-label"
              style={{
                color: colors.accentMuted,
                fontSize: 9,
                padding: "2px 8px",
                border: `1px solid ${colors.rule}`,
              }}
            >
              also: {name}
            </span>
          ))}
        </div>
        {habit.why && (
          <div
            className="serif"
            style={{
              fontStyle: "italic",
              fontSize: 13,
              color: colors.textMuted,
              marginTop: 4,
              lineHeight: 1.5,
            }}
          >
            {habit.why}
          </div>
        )}
        <div style={{ marginTop: 10, display: "flex", gap: 16 }}>
          <button
            onClick={() => onEdit(habit)}
            className="mono-label"
            style={{
              background: "none",
              border: "none",
              color: colors.textFaint,
              cursor: "pointer",
              padding: 0,
            }}
          >
            Edit
          </button>
          {!paused && (
            <button
              onClick={() => pause.mutate({ habitId: habit.id })}
              disabled={pause.isPending}
              className="mono-label"
              style={{
                background: "none",
                border: "none",
                color: colors.textFaint,
                cursor: pause.isPending ? "wait" : "pointer",
                padding: 0,
              }}
            >
              Pause
            </button>
          )}
          {paused && (
            <button
              onClick={() => resume.mutate({ habitId: habit.id })}
              disabled={resume.isPending}
              className="mono-label"
              style={{
                background: "none",
                border: "none",
                color: colors.accent,
                cursor: resume.isPending ? "wait" : "pointer",
                padding: 0,
              }}
            >
              Resume
            </button>
          )}
        </div>
      </div>
      <div style={{ flexShrink: 0, textAlign: "right" }}>
        <div
          className="serif"
          style={{
            fontSize: 18,
            color: c30.pct >= STRONG_PCT_THRESHOLD ? colors.accent : colors.text,
          }}
        >
          {c30.pct}%
        </div>
        <div className="mono-label" style={{ color: colors.textFaint, fontSize: 9 }}>
          30d
        </div>
      </div>
    </div>
  );
}
