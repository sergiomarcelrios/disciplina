"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { RunnerBtn } from "@/components/primitives";
import { colors } from "@/lib/design/colors";
import type { RoutineRow } from "@/hooks/useRoutines";
import type { RoutineStep } from "@/lib/schemas/routine";

/*
 * RoutineRunner (task 9.1). Full-page client component that walks the
 * user through a routine step by step. Mirrors FocusRunner's shape:
 *   - Full-bleed dark layout owned by the runner (layout is opted out
 *     at the route group level).
 *   - Per-step countdown + Next/Back/Pause controls.
 *   - Steps with `habitId` auto-log via POST /api/habits/[id]/toggle
 *     on Continue; each habit logs at most once per runner session.
 *
 * On Complete we route back to `/today`. If the user exits mid-routine
 * we do the same but without the "Complete" screen.
 */

interface Props {
  routine: RoutineRow;
}

export function RoutineRunner({ routine }: Props) {
  const router = useRouter();
  const [stepIdx, setStepIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [complete, setComplete] = useState(false);
  const [loggedHabits, setLoggedHabits] = useState<Set<string>>(() => new Set());
  const [secondsLeft, setSecondsLeft] = useState(() => initialSeconds(routine.steps[0]));

  const totalSteps = routine.steps.length;
  const step: RoutineStep | undefined = routine.steps[stepIdx];
  const stepDurationSec = (step?.duration ?? 1) * 60;

  useEffect(() => {
    // Synchronising with an external input (stepIdx changed → new
    // step's duration). React 19 flags this pattern generically, but
    // it's the documented shape for resetting a timer on prop change.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSecondsLeft(initialSeconds(routine.steps[stepIdx]));
  }, [stepIdx, routine.steps]);

  useEffect(() => {
    if (paused || complete || secondsLeft <= 0) return;
    // Tick — countdown by one each second. The updater form reads the
    // previous value rather than a closed-over one, so this isn't a
    // cascading setState even though it re-runs on every second.
    const t = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [secondsLeft, paused, complete]);

  function logHabit(habitId: string): void {
    setLoggedHabits((prev) => {
      if (prev.has(habitId)) return prev;
      // Fire-and-forget: best-effort POST, failure doesn't halt the
      // runner. Invariant: we only enter the happy-path once per
      // habit per runner session because the guard above is inside
      // the setState updater — a second call returns the same Set
      // without touching fetch.
      void fetch(`/api/habits/${habitId}/toggle`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ completed: true }),
      }).catch(() => {});
      return new Set([...prev, habitId]);
    });
  }

  function next() {
    if (step?.habitId) logHabit(step.habitId);
    if (stepIdx + 1 >= totalSteps) setComplete(true);
    else setStepIdx((i) => i + 1);
  }

  function prev() {
    if (stepIdx > 0) setStepIdx((i) => i - 1);
  }

  function exit() {
    router.push("/today");
  }

  if (complete) {
    return (
      <div
        style={{
          background: colors.bg,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
        }}
      >
        <div className="fade-in" style={{ maxWidth: 520, textAlign: "center" }}>
          <div className="mono-label" style={{ color: colors.accent, marginBottom: 20 }}>
            Complete
          </div>
          <h1
            className="serif"
            style={{
              fontSize: 52,
              fontWeight: 300,
              margin: 0,
              letterSpacing: "-0.02em",
              color: colors.text,
            }}
          >
            The shape is set.
          </h1>
          <p
            className="serif"
            style={{
              fontStyle: "italic",
              fontSize: 18,
              color: colors.textMuted,
              marginTop: 24,
              lineHeight: 1.5,
            }}
          >
            You walked through it. Proceed into the day mindful of what you built.
          </p>
          {loggedHabits.size > 0 ? (
            <div className="mono-label" style={{ color: colors.accentMuted, marginTop: 16 }}>
              {loggedHabits.size} {loggedHabits.size === 1 ? "habit" : "habits"} logged along the
              way
            </div>
          ) : null}
          <button
            type="button"
            onClick={exit}
            className="mono-label"
            style={{
              marginTop: 40,
              background: colors.accent,
              color: colors.bg,
              border: "none",
              padding: "14px 32px",
              cursor: "pointer",
            }}
          >
            Return
          </button>
        </div>
      </div>
    );
  }

  if (!step) {
    return null;
  }

  const timeDone = secondsLeft <= 0;
  const mm = Math.floor(Math.max(0, secondsLeft) / 60);
  const ss = Math.max(0, secondsLeft) % 60;
  const progressPct =
    stepDurationSec > 0
      ? Math.max(0, Math.min(100, ((stepDurationSec - secondsLeft) / stepDurationSec) * 100))
      : 0;

  return (
    <div
      style={{
        background: colors.bg,
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        padding: 32,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 48,
        }}
      >
        <div className="mono-label" style={{ color: colors.textMuted }}>
          {stepIdx + 1} of {totalSteps}
        </div>
        <button
          type="button"
          onClick={exit}
          className="mono-label"
          style={{
            background: "none",
            border: "none",
            color: colors.textMuted,
            cursor: "pointer",
            padding: 0,
          }}
        >
          Exit
        </button>
      </div>

      <div
        style={{
          width: "100%",
          maxWidth: 600,
          margin: "0 auto 48px",
          height: 1,
          background: colors.rule,
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            height: "100%",
            width: `${progressPct}%`,
            background: colors.accent,
            transition: "width 1s linear",
          }}
        />
      </div>

      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          maxWidth: 600,
          margin: "0 auto",
          width: "100%",
          textAlign: "center",
        }}
      >
        <div className="mono-label" style={{ color: colors.accentMuted, marginBottom: 20 }}>
          {step.time} · {step.duration} min
        </div>
        <h1
          className="serif"
          style={{
            fontSize: 48,
            fontWeight: 300,
            margin: 0,
            letterSpacing: "-0.02em",
            lineHeight: 1.1,
            color: colors.text,
          }}
        >
          {step.action}
        </h1>
        {step.why ? (
          <p
            className="serif"
            style={{
              fontStyle: "italic",
              fontSize: 18,
              color: colors.textMuted,
              marginTop: 28,
              lineHeight: 1.5,
              maxWidth: 500,
            }}
          >
            {step.why}
          </p>
        ) : null}
        {step.habitId ? (
          <div
            className="mono-label"
            style={{
              color: loggedHabits.has(step.habitId) ? colors.accent : colors.accentMuted,
              marginTop: 20,
              padding: "6px 12px",
              border: `1px solid ${
                loggedHabits.has(step.habitId) ? colors.accent : colors.ruleLight
              }`,
            }}
          >
            {loggedHabits.has(step.habitId) ? "✓ logged" : "will log habit on continue"}
          </div>
        ) : null}
        <div
          className="serif"
          style={{
            fontSize: 72,
            fontWeight: 300,
            color: timeDone ? colors.accent : colors.text,
            marginTop: 48,
            letterSpacing: "-0.02em",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {mm}:{String(ss).padStart(2, "0")}
        </div>
        {timeDone ? (
          <div
            className="serif"
            style={{
              fontStyle: "italic",
              fontSize: 15,
              color: colors.accent,
              marginTop: 8,
            }}
          >
            step complete — continue when ready
          </div>
        ) : null}
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "center",
          gap: 12,
          marginTop: 48,
          flexWrap: "wrap",
        }}
      >
        <RunnerBtn onClick={prev} disabled={stepIdx === 0}>
          ← Back
        </RunnerBtn>
        <RunnerBtn onClick={() => setPaused((p) => !p)}>{paused ? "Resume" : "Pause"}</RunnerBtn>
        <RunnerBtn onClick={next} primary>
          {stepIdx + 1 >= totalSteps ? "Complete →" : "Next →"}
        </RunnerBtn>
      </div>
    </div>
  );
}

function initialSeconds(step: RoutineStep | undefined): number {
  return (step?.duration ?? 1) * 60;
}
