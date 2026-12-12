"use client";

import { useId, useMemo, useState } from "react";

import { FrequencyPicker } from "@/components/forms/FrequencyPicker";
import { IdentityMultiSelect } from "@/components/forms/IdentityMultiSelect";
import { LabeledInput, LabeledTextarea, ModalBtn, ModalShell } from "@/components/primitives";
import {
  useCreateHabit,
  useDeleteHabit,
  usePauseHabit,
  useResumeHabit,
  useUpdateHabit,
} from "@/hooks/useHabitMutations";
import { colors } from "@/lib/design/colors";
import { fmtTime } from "@/lib/helpers/dates";
import type { HabitDto } from "@/lib/schemas/api-today";
import type { CreateHabitInput, Frequency } from "@/lib/schemas/habit";

/*
 * Habit lifecycle modal — create or edit, plus pause/resume + delete.
 * Composes Phase 4.9's FrequencyPicker + IdentityMultiSelect with the
 * Phase 4.8 mutation hooks. Single component handles both flows:
 *
 *   - `habit` undefined  → create mode (footer hides pause/delete).
 *   - `habit` provided   → edit mode (full footer).
 *
 * Mid-edit data lives entirely in this modal's local state; the
 * mutation hooks invalidate the today query on success so the parent
 * sees the canonical server-side shape on next render.
 *
 * Per-day schedule overrides surface only when a default time is set
 * — overriding individual days when there's no fallback default makes
 * no sense and would leave the schedule incomplete.
 */

interface IdentityOption {
  id: string;
  name: string;
}

interface EditHabitModalProps {
  habit?: HabitDto;
  identities: readonly IdentityOption[];
  onClose: () => void;
  /** Called after a successful save (create or update). Use this to close the modal. */
  onSaved?: (habit: HabitDto) => void;
  /** Called after a successful delete. Use this to close the modal + clear state. */
  onDeleted?: () => void;
}

const ISO_DAY_NAMES: Record<number, string> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
  7: "Sunday",
};

/**
 * Days the habit is scheduled for, derived from its frequency. Used to
 * scope the per-day override list — overriding a day the habit doesn't
 * occur on would be confusing.
 */
function scheduledDays(frequency: Frequency): number[] {
  switch (frequency.type) {
    case "daily":
      return [1, 2, 3, 4, 5, 6, 7];
    case "weekdays":
      return [1, 2, 3, 4, 5];
    case "custom_days":
      return [...frequency.daysOfWeek].sort((a, b) => a - b);
    case "times_per_week":
      // The habit can occur any day of the week; show all 7 so the user
      // can express preferences without committing to specific days.
      return [1, 2, 3, 4, 5, 6, 7];
  }
}

export function EditHabitModal({
  habit,
  identities,
  onClose,
  onSaved,
  onDeleted,
}: EditHabitModalProps) {
  const titleId = useId();

  const [name, setName] = useState(habit?.name ?? "");
  const [type, setType] = useState<"boolean" | "quantitative">(habit?.type ?? "boolean");
  const [unit, setUnit] = useState(habit?.unit ?? "");
  const [target, setTarget] = useState(habit?.target?.toString() ?? "");
  const [frequency, setFrequency] = useState<Frequency>(habit?.frequency ?? { type: "daily" });
  const [identityIds, setIdentityIds] = useState<string[]>(
    habit?.identities.map((i) => i.id) ?? [],
  );
  const [why, setWhy] = useState(habit?.why ?? "");
  const [howToStart, setHowToStart] = useState(habit?.howToStart ?? "");
  const [keepGoing, setKeepGoing] = useState(habit?.keepGoing ?? "");
  const [scheduledTime, setScheduledTime] = useState(habit?.scheduledTime ?? "");
  const [durationMinutes, setDurationMinutes] = useState(habit?.durationMinutes?.toString() ?? "");

  const initialPerDay = (habit?.scheduledTimeByDay ?? {}) as Record<string, string>;
  const [scheduledTimeByDay, setScheduledTimeByDay] =
    useState<Record<string, string>>(initialPerDay);
  const [showPerDay, setShowPerDay] = useState(Object.keys(initialPerDay).length > 0);

  const create = useCreateHabit();
  const update = useUpdateHabit();
  const remove = useDeleteHabit();
  const pause = usePauseHabit();
  const resume = useResumeHabit();

  const isPending =
    create.isPending || update.isPending || remove.isPending || pause.isPending || resume.isPending;

  const canSave = useMemo(() => {
    if (!name.trim()) return false;
    if (identityIds.length === 0) return false;
    if (type === "quantitative") {
      if (!unit.trim()) return false;
      if (!target.trim() || Number(target) <= 0) return false;
    }
    return true;
  }, [name, identityIds.length, type, unit, target]);

  function buildPayload(): CreateHabitInput {
    const dur = durationMinutes ? Number(durationMinutes) : null;
    const cleanPerDay: Record<string, string> = {};
    if (showPerDay) {
      for (const [k, v] of Object.entries(scheduledTimeByDay)) {
        if (v && typeof v === "string") cleanPerDay[k] = v;
      }
    }
    const hasPerDay = Object.keys(cleanPerDay).length > 0;
    return {
      name: name.trim(),
      identityIds,
      type,
      unit: type === "quantitative" ? unit.trim() || null : null,
      target: type === "quantitative" && target ? Number(target) : null,
      frequency,
      why: why.trim(),
      howToStart: howToStart.trim(),
      keepGoing: keepGoing.trim(),
      durationMinutes: dur && dur > 0 ? dur : null,
      scheduledTime: scheduledTime || null,
      scheduledTimeByDay: hasPerDay
        ? (cleanPerDay as Record<"1" | "2" | "3" | "4" | "5" | "6" | "7", string>)
        : null,
    };
  }

  async function handleSave() {
    if (!canSave) return;
    const payload = buildPayload();
    const result = habit
      ? await update.mutateAsync({ habitId: habit.id, patch: payload })
      : await create.mutateAsync(payload);
    onSaved?.(result.data.habit);
    onClose();
  }

  async function handleDelete() {
    if (!habit) return;
    await remove.mutateAsync({ habitId: habit.id });
    onDeleted?.();
    onClose();
  }

  async function handlePauseResume() {
    if (!habit) return;
    if (habit.pausedAt) {
      const result = await resume.mutateAsync({ habitId: habit.id });
      onSaved?.(result.data.habit);
    } else {
      const result = await pause.mutateAsync({ habitId: habit.id });
      onSaved?.(result.data.habit);
    }
    onClose();
  }

  return (
    <ModalShell onClose={onClose} wide labelledBy={titleId}>
      <div className="fade-in">
        <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
          {habit ? "Edit habit" : "New habit"}
        </div>
        <input
          id={titleId}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Habit name"
          aria-label="Habit name"
          className="serif"
          style={{
            width: "100%",
            background: "transparent",
            border: "none",
            borderBottom: `1px solid ${colors.rule}`,
            color: colors.text,
            fontSize: 24,
            fontWeight: 400,
            padding: "8px 0",
          }}
        />

        <div style={{ marginTop: 28 }}>
          <IdentityMultiSelect
            identities={identities}
            value={identityIds}
            onChange={setIdentityIds}
          />
        </div>

        <div style={{ marginTop: 28 }}>
          <FrequencyPicker value={frequency} onChange={setFrequency} />
        </div>

        {/* Logging type — boolean vs quantitative */}
        <div style={{ marginTop: 28 }}>
          <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 10 }}>
            Logging
          </div>
          <div
            role="radiogroup"
            aria-label="Logging type"
            style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}
          >
            {(["boolean", "quantitative"] as const).map((t) => {
              const selected = type === t;
              return (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setType(t)}
                  className="mono-label"
                  style={{
                    background: selected ? colors.accent : "transparent",
                    color: selected ? colors.bg : colors.text,
                    border: `1px solid ${selected ? colors.accent : colors.rule}`,
                    padding: "8px 14px",
                    cursor: "pointer",
                  }}
                >
                  {t === "boolean" ? "Done / not done" : "With quantity"}
                </button>
              );
            })}
          </div>
          {type === "quantitative" && (
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 8 }}>
              <LabeledInput
                label="Target"
                value={target}
                onChange={setTarget}
                type="number"
                width={100}
              />
              <LabeledInput
                label="Unit"
                value={unit}
                onChange={setUnit}
                width={120}
                placeholder="pages, min…"
              />
            </div>
          )}
        </div>

        {/* Schedule — default time + duration + optional per-day overrides */}
        <div style={{ marginTop: 28 }}>
          <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 10 }}>
            Schedule
          </div>
          <div
            style={{
              display: "flex",
              gap: 16,
              flexWrap: "wrap",
              alignItems: "flex-end",
            }}
          >
            <div>
              <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 8 }}>
                Default time
              </div>
              <input
                type="time"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                aria-label="Default scheduled time"
                style={{
                  background: "transparent",
                  border: `1px solid ${colors.rule}`,
                  color: colors.text,
                  padding: "10px 14px",
                  fontSize: 16,
                  colorScheme: "dark",
                }}
              />
            </div>
            <div>
              <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 8 }}>
                Duration (min)
              </div>
              <input
                type="number"
                min={1}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                placeholder="20"
                aria-label="Duration in minutes"
                style={{
                  background: "transparent",
                  border: `1px solid ${colors.rule}`,
                  color: colors.text,
                  padding: "10px 14px",
                  fontSize: 16,
                  width: 100,
                }}
              />
            </div>
            {(scheduledTime || durationMinutes || showPerDay) && (
              <button
                type="button"
                onClick={() => {
                  setScheduledTime("");
                  setDurationMinutes("");
                  setScheduledTimeByDay({});
                  setShowPerDay(false);
                }}
                className="mono-label"
                style={{
                  background: "none",
                  border: "none",
                  color: colors.textFaint,
                  cursor: "pointer",
                  padding: "12px 4px",
                  textDecoration: "underline",
                  textUnderlineOffset: 3,
                }}
              >
                clear
              </button>
            )}
          </div>

          {/* Per-day override — only when a default is set, only for the
              days the habit is actually scheduled for. */}
          {scheduledTime && (
            <div style={{ marginTop: 18 }}>
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 10,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={showPerDay}
                  onChange={(e) => setShowPerDay(e.target.checked)}
                  style={{ width: 14, height: 14, cursor: "pointer" }}
                />
                <span
                  className="mono-label"
                  style={{
                    color: showPerDay ? colors.accent : colors.textMuted,
                  }}
                >
                  Different on specific days
                </span>
              </label>

              {showPerDay && (
                <div
                  style={{
                    marginTop: 14,
                    padding: "14px 16px",
                    border: `1px solid ${colors.rule}`,
                  }}
                >
                  <div
                    className="serif"
                    style={{
                      fontSize: 12,
                      fontStyle: "italic",
                      color: colors.textFaint,
                      marginBottom: 12,
                      lineHeight: 1.5,
                    }}
                  >
                    Leave blank to fall back to {fmtTime(scheduledTime)}.
                  </div>
                  {scheduledDays(frequency).map((dow) => {
                    const dayKey = String(dow);
                    const value = scheduledTimeByDay[dayKey] ?? "";
                    return (
                      <div
                        key={dow}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                          padding: "6px 0",
                        }}
                      >
                        <div className="mono-label" style={{ color: colors.text, width: 80 }}>
                          {ISO_DAY_NAMES[dow]}
                        </div>
                        <input
                          type="time"
                          value={value}
                          aria-label={`${ISO_DAY_NAMES[dow]} time`}
                          onChange={(e) => {
                            const next = { ...scheduledTimeByDay };
                            if (e.target.value) next[dayKey] = e.target.value;
                            else delete next[dayKey];
                            setScheduledTimeByDay(next);
                          }}
                          style={{
                            background: "transparent",
                            border: `1px solid ${colors.rule}`,
                            color: colors.text,
                            padding: "6px 10px",
                            fontSize: 14,
                            colorScheme: "dark",
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div
            className="serif"
            style={{
              fontStyle: "italic",
              fontSize: 12,
              color: colors.textFaint,
              marginTop: 14,
              lineHeight: 1.5,
            }}
          >
            All optional. A scheduled time lets the app fire a reminder when you&rsquo;re due.
          </div>
        </div>

        {/* Context + coaching — collapsed by default since most users
            won't fill these on creation. */}
        <details style={{ marginTop: 28 }}>
          <summary className="mono-label" style={{ color: colors.accentMuted, cursor: "pointer" }}>
            Context &amp; coaching →
          </summary>
          <div style={{ marginTop: 16 }}>
            <LabeledTextarea label="Why this habit" value={why} onChange={setWhy} rows={2} />
            <LabeledTextarea
              label="How to start"
              value={howToStart}
              onChange={setHowToStart}
              rows={3}
            />
            <LabeledTextarea
              label="Keep it alive"
              value={keepGoing}
              onChange={setKeepGoing}
              rows={2}
            />
          </div>
        </details>

        {/* Footer — pause/delete only in edit mode */}
        <div
          style={{
            marginTop: 32,
            paddingTop: 24,
            borderTop: `1px solid ${colors.rule}`,
            display: "flex",
            gap: 12,
            flexWrap: "wrap",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {habit && (
              <ModalBtn onClick={handlePauseResume} subdued disabled={isPending}>
                {habit.pausedAt ? "Resume" : "Pause"}
              </ModalBtn>
            )}
            {habit && (
              <ModalBtn onClick={handleDelete} subdued disabled={isPending}>
                Delete
              </ModalBtn>
            )}
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            <ModalBtn onClick={onClose} subdued disabled={isPending}>
              Cancel
            </ModalBtn>
            <ModalBtn onClick={handleSave} primary disabled={!canSave || isPending}>
              {habit ? "Save →" : "Create →"}
            </ModalBtn>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
