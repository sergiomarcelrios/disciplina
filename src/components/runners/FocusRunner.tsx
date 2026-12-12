"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { colors } from "@/lib/design/colors";
import {
  practiceTotalSeconds,
  type BreathingPractice,
  type FocusPractice,
  type ScriptPractice,
} from "@/lib/constants/focus";

/*
 * FocusRunner (task 7.4). Full-viewport practice player.
 *
 * Two modes, branched on `practice.type`:
 *   - breathing: loops `practice.pattern` for `practice.cycles`. A
 *     breath circle scales between 0.7 (exhale) and 1.4 (inhale);
 *     `hold` phases freeze the previous scale. Phase duration drives
 *     the CSS transition so the scale change visually matches the
 *     countdown.
 *   - script: plays a timed text sequence. The "active section" is
 *     the latest section with `at <= elapsed`. We use `key={at}` on
 *     the section div so React remounts it and the fade animation
 *     re-runs per section.
 *
 * Both modes share pause/resume (freezes the tick), end-early
 * (surfaces the completion screen before the timer runs out), and an
 * end-of-practice POST that writes a FocusSession row.
 *
 * Round-trip: `returnTo` query param comes in as either null (reached
 * /focus/[id]/run directly) or "habit:<id>" (launched from
 * HabitSessionModal's arrive-first button). On exit the route handler
 * reads this value and navigates appropriately — see the page at
 * src/app/(full-page)/focus/[practiceId]/run/page.tsx.
 *
 * Fire-and-forget POST on completion: the session row matters for
 * context + analytics, but the user shouldn't wait on a DB write to
 * land back on Today. If the POST fails we log + continue; the only
 * visible artifact is a missing "Focus this week" count until the
 * next successful completion.
 */

interface FocusRunnerProps {
  practice: FocusPractice;
  returnTo: string | null;
}

type FocusRunnerPhaseLabel = "Inhale" | "Exhale" | "Hold" | "";

export function FocusRunner({ practice, returnTo }: FocusRunnerProps) {
  const router = useRouter();
  const isBreathing = practice.type === "breathing";
  const totalSeconds = practiceTotalSeconds(practice);

  const startedAtRef = useRef<Date>(new Date());
  const sessionLoggedRef = useRef(false);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [endedEarly, setEndedEarly] = useState(false);

  // ── Tick (1s while unpaused, not complete) ──────────────────────
  const complete = endedEarly || elapsed >= totalSeconds;
  useEffect(() => {
    if (paused || complete) return;
    const id = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [paused, complete]);

  // ── Derive breathing state from `elapsed` ───────────────────────
  // Every per-render value we need (cycle, current phase, seconds
  // left in phase, circle scale) is a pure function of `elapsed` —
  // computed inline rather than mirrored in state that an effect
  // would have to advance. Kills the setState-in-effect pattern.
  const breathingDerived = isBreathing
    ? deriveBreathingState(practice as BreathingPractice, Math.min(elapsed, totalSeconds))
    : null;

  // ── Post FocusSession once the practice completes ──────────────
  // Ref guard prevents a double-fire if complete's inputs oscillate
  // (e.g. strict mode re-run, or a timer tick that pushes elapsed
  // past totalSeconds after endedEarly already flipped true).
  useEffect(() => {
    if (!complete || sessionLoggedRef.current) return;
    sessionLoggedRef.current = true;
    const startedAt = startedAtRef.current;
    const completedAt = new Date();
    const durationSeconds = Math.max(
      1,
      Math.round((completedAt.getTime() - startedAt.getTime()) / 1000),
    );
    const linkedHabitId = parseLinkedHabitId(returnTo);
    fetch("/api/focus-sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        practiceId: practice.id,
        startedAt: startedAt.toISOString(),
        completedAt: completedAt.toISOString(),
        durationSeconds,
        ...(linkedHabitId ? { linkedHabitId } : {}),
      }),
    }).catch((err) => {
      console.warn("[focus-runner] log session failed", err);
    });
  }, [complete, practice.id, returnTo]);

  const onExit = () => {
    const linkedHabitId = parseLinkedHabitId(returnTo);
    if (linkedHabitId) {
      router.push(`/today?openHabit=${encodeURIComponent(linkedHabitId)}`);
    } else {
      router.push("/focus");
    }
  };

  const phaseLabel: FocusRunnerPhaseLabel = breathingDerived
    ? breathingDerived.currentPhase.phase === "inhale"
      ? "Inhale"
      : breathingDerived.currentPhase.phase === "exhale"
        ? "Exhale"
        : "Hold"
    : "";

  return (
    <div
      className="fade-in"
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: 40,
        position: "relative",
        background: colors.bg,
        color: colors.text,
      }}
    >
      <Header practiceName={practice.name} onExit={onExit} />

      {complete ? (
        <CompleteView isBreathing={isBreathing} onExit={onExit} />
      ) : isBreathing && breathingDerived ? (
        <BreathingView
          practice={practice as BreathingPractice}
          phaseLabel={phaseLabel}
          currentPhase={breathingDerived.currentPhase}
          breathScale={breathingDerived.scale}
          phaseSecondsLeft={breathingDerived.phaseSecondsLeft}
          cycle={breathingDerived.cycle}
          elapsed={elapsed}
        />
      ) : (
        <ScriptView practice={practice as ScriptPractice} elapsed={elapsed} />
      )}

      {!complete && (
        <Controls
          paused={paused}
          onTogglePaused={() => setPaused((p) => !p)}
          onEndEarly={() => setEndedEarly(true)}
        />
      )}
    </div>
  );
}

// ── Sub-components ───────────────────────────────────────────────────

function Header({ practiceName, onExit }: { practiceName: string; onExit: () => void }) {
  return (
    <div
      style={{
        position: "absolute",
        top: 24,
        left: 24,
        right: 24,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
      }}
    >
      <div>
        <div className="mono-label" style={{ color: colors.accent }}>
          Focus
        </div>
        <div
          className="serif"
          style={{
            fontSize: 18,
            color: colors.text,
            fontStyle: "italic",
            marginTop: 4,
          }}
        >
          {practiceName}
        </div>
      </div>
      <button
        onClick={onExit}
        type="button"
        className="mono-label"
        style={{
          background: "none",
          border: `1px solid ${colors.rule}`,
          color: colors.textMuted,
          padding: "8px 14px",
          cursor: "pointer",
        }}
      >
        End
      </button>
    </div>
  );
}

function CompleteView({ isBreathing, onExit }: { isBreathing: boolean; onExit: () => void }) {
  return (
    <div style={{ textAlign: "center", maxWidth: 520 }}>
      <div className="mono-label" style={{ color: colors.accentMuted, marginBottom: 16 }}>
        Complete
      </div>
      <div
        className="serif"
        style={{
          fontSize: 32,
          fontWeight: 300,
          fontStyle: "italic",
          color: colors.text,
          marginBottom: 28,
          letterSpacing: "-0.01em",
          lineHeight: 1.3,
        }}
      >
        {isBreathing ? "The breath is settled." : "Rest done. Return slowly."}
      </div>
      <button
        onClick={onExit}
        type="button"
        className="mono-label"
        style={{
          background: "transparent",
          border: `1px solid ${colors.accent}`,
          color: colors.accent,
          padding: "12px 24px",
          cursor: "pointer",
        }}
      >
        Return →
      </button>
    </div>
  );
}

interface BreathingViewProps {
  practice: BreathingPractice;
  phaseLabel: FocusRunnerPhaseLabel;
  currentPhase: BreathingPractice["pattern"][number];
  breathScale: number;
  phaseSecondsLeft: number;
  cycle: number;
  elapsed: number;
}

function BreathingView({
  practice,
  phaseLabel,
  currentPhase,
  breathScale,
  phaseSecondsLeft,
  cycle,
  elapsed,
}: BreathingViewProps) {
  const transition = `transform ${currentPhase.seconds}s cubic-bezier(0.4, 0, 0.2, 1)`;
  return (
    <>
      <div
        style={{
          position: "relative",
          width: 260,
          height: 260,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 48,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: "50%",
            background: colors.accent,
            opacity: 0.08,
            transform: `scale(${breathScale})`,
            transition,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 40,
            borderRadius: "50%",
            border: `1px solid ${colors.accent}`,
            opacity: 0.4,
            transform: `scale(${breathScale})`,
            transition,
          }}
        />
        <div
          className="serif"
          style={{
            fontSize: 42,
            fontWeight: 300,
            color: colors.text,
            fontStyle: "italic",
            letterSpacing: "-0.02em",
            position: "relative",
            zIndex: 1,
          }}
        >
          {phaseLabel}
        </div>
      </div>
      <div
        className="serif"
        style={{
          fontSize: 18,
          fontStyle: "italic",
          color: colors.textMuted,
          textAlign: "center",
          maxWidth: 480,
          lineHeight: 1.5,
          marginBottom: 40,
          minHeight: 54,
        }}
      >
        {currentPhase.label ?? ""}
      </div>
      <div style={{ display: "flex", gap: 32, marginBottom: 28 }}>
        <Stat value={`${phaseSecondsLeft}`} label="phase" />
        <Divider />
        <Stat
          value={
            <>
              {cycle}{" "}
              <span style={{ color: colors.textFaint, fontSize: 18 }}>/ {practice.cycles}</span>
            </>
          }
          label="cycle"
        />
        <Divider />
        <Stat value={fmtElapsed(elapsed)} label="elapsed" />
      </div>
    </>
  );
}

function ScriptView({ practice, elapsed }: { practice: ScriptPractice; elapsed: number }) {
  const activeSection = [...practice.sections].reverse().find((s) => s.at <= elapsed);
  return (
    <>
      <div
        key={activeSection?.at}
        className="serif fade-in"
        style={{
          fontSize: 28,
          fontWeight: 300,
          color: colors.text,
          fontStyle: "italic",
          textAlign: "center",
          maxWidth: 640,
          lineHeight: 1.5,
          letterSpacing: "-0.01em",
          minHeight: 200,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {activeSection?.text ?? ""}
      </div>
      <div
        style={{
          marginTop: 40,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 12,
        }}
      >
        <div
          style={{
            width: 320,
            height: 1,
            background: colors.rule,
            position: "relative",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              background: colors.accent,
              width: `${Math.min(100, (elapsed / practice.totalSeconds) * 100)}%`,
              transition: "width 0.3s linear",
            }}
          />
        </div>
        <div className="mono-label" style={{ color: colors.textFaint }}>
          {fmtElapsed(elapsed)} · {fmtElapsed(practice.totalSeconds)}
        </div>
      </div>
    </>
  );
}

function Controls({
  paused,
  onTogglePaused,
  onEndEarly,
}: {
  paused: boolean;
  onTogglePaused: () => void;
  onEndEarly: () => void;
}) {
  return (
    <div style={{ position: "absolute", bottom: 40, display: "flex", gap: 12 }}>
      <button
        onClick={onTogglePaused}
        type="button"
        className="mono-label"
        style={{
          background: "transparent",
          border: `1px solid ${colors.rule}`,
          color: colors.text,
          padding: "10px 20px",
          cursor: "pointer",
        }}
      >
        {paused ? "Resume" : "Pause"}
      </button>
      <button
        onClick={onEndEarly}
        type="button"
        className="mono-label"
        style={{
          background: "transparent",
          border: `1px solid ${colors.rule}`,
          color: colors.textMuted,
          padding: "10px 20px",
          cursor: "pointer",
        }}
      >
        End early
      </button>
    </div>
  );
}

function Stat({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div style={{ textAlign: "center" }}>
      <div className="serif" style={{ fontSize: 26, fontWeight: 300, color: colors.text }}>
        {value}
      </div>
      <div className="mono-label" style={{ color: colors.textFaint, marginTop: 2 }}>
        {label}
      </div>
    </div>
  );
}

function Divider() {
  return <div style={{ width: 1, background: colors.rule }} />;
}

// ── Helpers ──────────────────────────────────────────────────────────

function fmtElapsed(s: number): string {
  return `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;
}

function parseLinkedHabitId(returnTo: string | null): string | null {
  if (!returnTo) return null;
  const match = returnTo.match(/^habit:(.+)$/);
  return match ? match[1] : null;
}

interface BreathingDerived {
  cycle: number;
  phaseIdx: number;
  currentPhase: BreathingPractice["pattern"][number];
  phaseSecondsLeft: number;
  /** Breath circle scale: 1.4 after inhale, 0.7 after exhale, holds keep prior. */
  scale: number;
}

/**
 * Pure derivation: given elapsed seconds, return the current cycle /
 * phase / remaining seconds / breath-circle scale. Replaces the old
 * advancement effect that setState'd on every phase tick — everything
 * below is a deterministic function of `elapsed`.
 *
 * Hold phases inherit the scale from the most recent non-hold phase
 * in the same pattern. If the very first phase is a hold (unusual),
 * scale defaults to 1 (neutral circle).
 */
function deriveBreathingState(practice: BreathingPractice, elapsed: number): BreathingDerived {
  const perCycle = practice.pattern.reduce((sum, p) => sum + p.seconds, 0);
  const cycleIdx = Math.min(Math.floor(elapsed / perCycle), practice.cycles - 1);
  const withinCycle = elapsed - cycleIdx * perCycle;

  let remaining = withinCycle;
  let phaseIdx = 0;
  for (let i = 0; i < practice.pattern.length; i++) {
    const step = practice.pattern[i];
    if (remaining < step.seconds) {
      phaseIdx = i;
      break;
    }
    remaining -= step.seconds;
    phaseIdx = Math.min(i + 1, practice.pattern.length - 1);
  }
  const currentPhase = practice.pattern[phaseIdx];
  const phaseSecondsLeft = Math.max(0, currentPhase.seconds - remaining);

  let scale = 1;
  for (let i = phaseIdx; i >= 0; i--) {
    const p = practice.pattern[i].phase;
    if (p === "inhale") {
      scale = 1.4;
      break;
    }
    if (p === "exhale") {
      scale = 0.7;
      break;
    }
  }

  return {
    cycle: cycleIdx + 1,
    phaseIdx,
    currentPhase,
    phaseSecondsLeft,
    scale,
  };
}
