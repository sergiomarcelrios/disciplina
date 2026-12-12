"use client";

import { useState } from "react";

import { frictionLabel } from "@/lib/constants/friction";
import { colors } from "@/lib/design/colors";
import { isHabitDone } from "@/lib/helpers/completion";
import { describeFrequency } from "@/lib/helpers/frequency";
import { fmtDuration, fmtTime } from "@/lib/helpers/dates";
import type { HabitDto, LogDto } from "@/lib/schemas/api-today";
import { useSetQuantity } from "@/hooks/useSetQuantity";
import { useToggleHabit } from "@/hooks/useToggleHabit";

/*
 * One habit's row on the Today view. Ports the original prototype:1816+
 * with three deliberate divergences from the prototype:
 *
 *   1. Toggle + quantity mutations are wired in here via TanStack Query
 *      hooks; the prototype called local store methods.
 *   2. The Skip / Plan / How / Ask coach affordances each render only when
 *      their `on*` callback is provided. The prototype always rendered them
 *      and relied on the parent passing handlers; making the props optional
 *      lets us avoid dead clicks for affordances whose modals haven't
 *      shipped yet (Plan/How/Coach land in Phase 4+).
 *   3. The friction reason label is resolved via `frictionLabel(id)` rather
 *      than `FRICTION_OPTIONS.find(...)?.label.toLowerCase()`. The helper
 *      handles unknown ids defensively; the row lowercases at render time.
 *
 * The `overdue` prop is computed by the parent (TodayView, Phase 3.9) and
 * passed in — keeps this component free of clock state.
 */

type HabitRowProps = {
  habit: HabitDto;
  log: LogDto | null;
  overdue?: boolean;
  onSkip?: (habitId: string) => void;
  onPlan?: (habit: HabitDto) => void;
  onHow?: (habit: HabitDto) => void;
  onCoach?: (habit: HabitDto) => void;
  onSession?: (habit: HabitDto) => void;
};

export function HabitRow({
  habit,
  log,
  overdue,
  onSkip,
  onPlan,
  onHow,
  onCoach,
  onSession,
}: HabitRowProps) {
  // Two distinct states the UI needs to distinguish:
  //   `touched` — user engaged with the habit today (completed=true on the log).
  //     Governs input reveal, skip-hiding, and the "clear log" aria affordance.
  //     For quantitative, this can be true even when the target hasn't been met.
  //   `done` — authoritative "target reached" per `isHabitDone`. For boolean
  //     this equals `log.completed`; for quantitative it requires
  //     `quantity >= target`. Governs the filled-circle visual and the muted
  //     time color — the signals that say "this is finished for the day."
  // See `lib/helpers/completion.ts` for why the CHECK constraint forces the
  // split: `completed=true` is structurally required whenever a positive
  // quantity exists, so it can't also carry "target met" semantics alone.
  const touched = log?.completed === true;
  const done = isHabitDone(habit, log ?? { completed: false, quantity: null });
  const skipped = log != null && !log.completed;

  const toggle = useToggleHabit();
  const setQuantity = useSetQuantity();

  const initialQty = log?.quantity != null ? String(log.quantity) : "";
  const [qty, setQty] = useState(initialQty);
  // Server canonical quantity wins: when it changes (e.g. cache refresh from
  // a settled mutation), reset the input. We use the "store-from-previous-
  // render" pattern instead of useEffect+setState, per React 19 guidance —
  // a setState during render is detected, the render bails, and React
  // restarts with the new state. No layout thrash, no effect microtask.
  const [prevServerQty, setPrevServerQty] = useState<number | null | undefined>(log?.quantity);
  if (log?.quantity !== prevServerQty) {
    setPrevServerQty(log?.quantity);
    setQty(log?.quantity != null ? String(log.quantity) : "");
  }

  const freqText = describeFrequency(habit.frequency);
  const timeLabel = fmtTime(habit.scheduledTime);
  const durLabel = fmtDuration(habit.durationMinutes);
  const extraIdentities = habit.identities.filter((i) => !i.isPrimary);

  // Time color uses `touched`, not `done`: once the user has engaged with the
  // habit today, the time is no longer an outstanding ask — even if they
  // haven't hit their quantitative target. The danger cue exists to say
  // "you haven't started and you're late," which is a function of engagement,
  // not target achievement.
  const timeColor =
    overdue && !touched && !skipped
      ? colors.danger
      : touched || skipped
        ? colors.textFaint
        : colors.accentMuted;

  const skipReason = skipped ? frictionLabel(log?.frictionReason ?? null) : null;

  const handleQuantityCommit = () => {
    const trimmed = qty.trim();
    if (trimmed === "") return;
    const next = Number(trimmed);
    if (!Number.isFinite(next) || next < 0) return;
    if (log?.quantity === next) return;
    setQuantity.mutate({ habitId: habit.id, quantity: next });
  };

  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-start",
        padding: "20px 0",
        borderBottom: `1px solid ${colors.rule}`,
        gap: 16,
      }}
    >
      <button
        type="button"
        onClick={() => toggle.mutate({ habitId: habit.id })}
        aria-label={
          touched ? "Clear log" : habit.type === "quantitative" ? "Log quantity" : "Mark complete"
        }
        style={{
          width: 22,
          height: 22,
          borderRadius: "50%",
          border: `1.5px solid ${done ? colors.accent : colors.ruleLight}`,
          background: done ? colors.accent : "transparent",
          cursor: "pointer",
          flexShrink: 0,
          marginTop: 2,
          padding: 0,
          position: "relative",
          transition: "all 0.15s",
        }}
      >
        {done && (
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
            }}
          >
            <path
              d="M2 6L5 9L10 3"
              stroke={colors.bg}
              strokeWidth="1.8"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </button>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          {(timeLabel || durLabel) && (
            <div className="mono-label" style={{ color: timeColor, flexShrink: 0 }}>
              {timeLabel}
              {timeLabel && durLabel ? " · " : ""}
              {durLabel}
            </div>
          )}

          {onSession ? (
            <button
              type="button"
              onClick={() => onSession(habit)}
              aria-label={`Open session for ${habit.name}`}
              className="serif"
              style={{
                background: "none",
                border: "none",
                padding: 0,
                textAlign: "left",
                cursor: "pointer",
                fontSize: 17,
                color: skipped ? colors.textFaint : colors.text,
                fontWeight: 400,
                textDecoration: skipped ? "line-through" : "none",
                fontFamily: "inherit",
                letterSpacing: "inherit",
              }}
            >
              {habit.name}
            </button>
          ) : (
            <div
              className="serif"
              style={{
                fontSize: 17,
                color: skipped ? colors.textFaint : colors.text,
                fontWeight: 400,
                textDecoration: skipped ? "line-through" : "none",
              }}
            >
              {habit.name}
            </div>
          )}

          {habit.type === "quantitative" && habit.target != null && (
            <div className="mono-label" style={{ color: colors.textFaint }}>
              target · {habit.target}
              {habit.unit ? ` ${habit.unit}` : ""}
            </div>
          )}

          {freqText !== "daily" && (
            <div className="mono-label" style={{ color: colors.textFaint }}>
              {freqText}
            </div>
          )}

          {extraIdentities.map((i) => (
            <span
              key={i.id}
              className="mono-label"
              style={{
                color: colors.accentMuted,
                fontSize: 9,
                padding: "2px 8px",
                border: `1px solid ${colors.rule}`,
              }}
            >
              {i.name}
            </span>
          ))}
        </div>

        {touched && habit.type === "quantitative" && (
          <div
            style={{
              marginTop: 10,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <input
              type="number"
              min={0}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              onBlur={handleQuantityCommit}
              placeholder="—"
              aria-label={`${habit.name} quantity${habit.unit ? ` in ${habit.unit}` : ""}`}
              style={{
                background: "transparent",
                border: `1px solid ${colors.rule}`,
                color: colors.text,
                padding: "6px 10px",
                width: 80,
                fontSize: 14,
              }}
            />
            {habit.unit && (
              <span className="mono-label" style={{ color: colors.textFaint }}>
                {habit.unit}
              </span>
            )}
          </div>
        )}

        {skipped && skipReason && (
          <div
            className="serif"
            style={{
              fontStyle: "italic",
              fontSize: 13,
              color: colors.textFaint,
              marginTop: 6,
            }}
          >
            noted · {skipReason.toLowerCase()}
          </div>
        )}

        <div
          style={{
            marginTop: 10,
            display: "flex",
            gap: 20,
          }}
        >
          {!touched && !skipped && onSkip && (
            <button
              type="button"
              onClick={() => onSkip(habit.id)}
              className="mono-label"
              style={{
                background: "none",
                border: "none",
                color: colors.textFaint,
                cursor: "pointer",
                padding: 0,
              }}
            >
              Skip
            </button>
          )}
          {onPlan && (
            <button
              type="button"
              onClick={() => onPlan(habit)}
              className="mono-label"
              style={{
                background: "none",
                border: "none",
                color: colors.textFaint,
                cursor: "pointer",
                padding: 0,
              }}
            >
              Plan
            </button>
          )}
          {onHow && (
            <button
              type="button"
              onClick={() => onHow(habit)}
              className="mono-label"
              style={{
                background: "none",
                border: "none",
                color: colors.textFaint,
                cursor: "pointer",
                padding: 0,
              }}
            >
              How
            </button>
          )}
          {onCoach && (
            <button
              type="button"
              onClick={() => onCoach(habit)}
              className="mono-label"
              style={{
                background: "none",
                border: "none",
                color: colors.textFaint,
                cursor: "pointer",
                padding: 0,
              }}
            >
              Ask coach
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
