"use client";

import { useId, useState } from "react";

import {
  FooterBtns,
  LabeledInput,
  LabeledTextarea,
  ModalBtn,
  ModalShell,
} from "@/components/primitives";
import { colors } from "@/lib/design/colors";
import { useSaveRoutine } from "@/hooks/useRoutines";
import { useBecoming } from "@/hooks/useBecoming";
import type { RoutineStep, RoutineType } from "@/lib/schemas/routine";
import type { RoutineRow } from "@/hooks/useRoutines";

/*
 * RoutineModal (task 9.1). Manual step authoring — time, duration,
 * action, why, optional linked habit.
 *
 * Starting with a manual form (rather than a Claude-generated design
 * flow like SupplementModal / ProtocolModal) keeps this phase's scope
 * bounded; an AI designer is a natural future addition.
 */

type Draft = Required<Pick<RoutineStep, "time" | "duration" | "action">> & {
  why: string;
  habitId: string | null;
};

const DEFAULT_MORNING: Draft = {
  time: "06:00",
  duration: 5,
  action: "",
  why: "",
  habitId: null,
};

const DEFAULT_EVENING: Draft = {
  time: "21:00",
  duration: 5,
  action: "",
  why: "",
  habitId: null,
};

function draftFromStep(s: RoutineStep): Draft {
  return {
    time: s.time,
    duration: s.duration,
    action: s.action,
    why: s.why ?? "",
    habitId: s.habitId ?? null,
  };
}

interface Props {
  type: RoutineType;
  existing?: RoutineRow | null;
  onClose: () => void;
  onSaved?: () => void;
}

export function RoutineModal({ type, existing, onClose, onSaved }: Props) {
  const titleId = useId();
  const [steps, setSteps] = useState<Draft[]>(() =>
    existing && existing.steps.length > 0
      ? existing.steps.map(draftFromStep)
      : [type === "morning" ? DEFAULT_MORNING : DEFAULT_EVENING],
  );
  const save$ = useSaveRoutine();
  const becomingQ = useBecoming();
  const habits = becomingQ.data?.data.habits ?? [];

  const title = type === "morning" ? "Morning routine" : "Evening routine";
  const canSave = steps.length > 0 && steps.every((s) => s.action.trim().length > 0);

  function update(idx: number, patch: Partial<Draft>) {
    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  }

  function add() {
    setSteps((prev) => [
      ...prev,
      type === "morning" ? { ...DEFAULT_MORNING } : { ...DEFAULT_EVENING },
    ]);
  }

  function remove(idx: number) {
    setSteps((prev) => prev.filter((_, i) => i !== idx));
  }

  async function save() {
    if (!canSave) return;
    const payload = {
      type,
      optimizeFor: existing?.optimizeFor ?? [],
      steps: steps.map((s) => ({
        time: s.time,
        duration: Number(s.duration) || 1,
        action: s.action.trim(),
        why: s.why.trim(),
        habitId: s.habitId,
      })),
    };
    try {
      await save$.mutateAsync(payload);
      onSaved?.();
      onClose();
    } catch {
      // save$.isError renders the banner below
    }
  }

  return (
    <ModalShell onClose={onClose} labelledBy={titleId} wide>
      <div className="fade-in">
        <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
          {title}
        </div>
        <h2
          id={titleId}
          className="serif"
          style={{ fontSize: 26, fontWeight: 300, margin: 0, letterSpacing: "-0.01em" }}
        >
          A shape for the {type === "morning" ? "day ahead" : "day's end"}.
        </h2>
        <p
          className="serif"
          style={{
            fontStyle: "italic",
            fontSize: 14,
            color: colors.textMuted,
            marginTop: 8,
            lineHeight: 1.5,
          }}
        >
          Compose the steps manually. Link a step to a habit so it auto-logs when you pass through
          it in the runner.
        </p>

        <div style={{ marginTop: 24, display: "flex", flexDirection: "column", gap: 18 }}>
          {steps.map((s, i) => (
            <div
              key={i}
              style={{
                padding: 14,
                border: `1px solid ${colors.rule}`,
                background: colors.surface,
              }}
            >
              <div
                style={{
                  display: "flex",
                  gap: 16,
                  flexWrap: "wrap",
                  alignItems: "flex-end",
                }}
              >
                <LabeledInput
                  label="Time"
                  value={s.time}
                  onChange={(v) => update(i, { time: v })}
                  type="time"
                  width={120}
                />
                <LabeledInput
                  label="Minutes"
                  value={s.duration}
                  onChange={(v) => {
                    const n = Number(v);
                    if (Number.isFinite(n) && n >= 0) update(i, { duration: Math.max(1, n) });
                  }}
                  type="number"
                  width={100}
                />
                <div style={{ flex: 1, minWidth: 200 }}>
                  <LabeledInput
                    label="Action"
                    value={s.action}
                    onChange={(v) => update(i, { action: v })}
                    placeholder="e.g. Outdoor light"
                  />
                </div>
              </div>
              <div style={{ marginTop: 12 }}>
                <LabeledTextarea
                  label="Why (optional)"
                  value={s.why}
                  onChange={(v) => update(i, { why: v })}
                  rows={2}
                />
              </div>
              {habits.length > 0 ? (
                <div style={{ marginTop: 12 }}>
                  <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 8 }}>
                    Link a habit (optional — auto-logs on continue)
                  </div>
                  <select
                    value={s.habitId ?? ""}
                    onChange={(e) => update(i, { habitId: e.target.value || null })}
                    aria-label="Linked habit"
                    style={{
                      background: "transparent",
                      border: `1px solid ${colors.rule}`,
                      color: colors.text,
                      padding: "8px 10px",
                      fontSize: 14,
                      minWidth: 240,
                    }}
                  >
                    <option value="">— no habit linked —</option>
                    {habits.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div style={{ marginTop: 12, display: "flex", justifyContent: "flex-end" }}>
                {steps.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => remove(i)}
                    className="mono-label"
                    style={{
                      background: "transparent",
                      border: "none",
                      color: colors.textFaint,
                      cursor: "pointer",
                      padding: 0,
                      textDecoration: "underline",
                    }}
                  >
                    Remove step
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        <div style={{ marginTop: 16, textAlign: "right" }}>
          <ModalBtn onClick={add}>+ Add step</ModalBtn>
        </div>

        {save$.isError ? (
          <p
            role="alert"
            className="serif"
            style={{
              color: colors.danger,
              fontStyle: "italic",
              fontSize: 14,
              marginTop: 16,
            }}
          >
            Couldn&rsquo;t save that routine. Try again in a moment.
          </p>
        ) : null}

        <FooterBtns
          onCancel={onClose}
          onSubmit={save}
          submitLabel={save$.isPending ? "Saving…" : "Save routine →"}
          submitDisabled={!canSave || save$.isPending}
        />
      </div>
    </ModalShell>
  );
}
