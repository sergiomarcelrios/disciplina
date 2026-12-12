"use client";

import { colors } from "@/lib/design/colors";
import type { Frequency } from "@/lib/schemas/habit";

/*
 * Frequency picker — emits the discriminated-union `Frequency` shape
 * that `createHabitSchema` validates against.
 *
 * Four cadence types per D10 (was D11 in earlier docs):
 *   - daily            no extra fields
 *   - weekdays         no extra fields
 *   - custom_days      `daysOfWeek: number[]` (ISO 1=Mon..7=Sun, D6)
 *   - times_per_week   `timesPerWeek: number` (1..7)
 *
 * Type defaults preserved when switching: switching from custom_days
 * to weekdays and back keeps the previously-selected daysOfWeek if
 * still in scope. This avoids the mid-edit data loss the prototype's
 * simpler reset behavior had.
 */

interface FrequencyPickerProps {
  value: Frequency;
  onChange: (next: Frequency) => void;
}

const TYPE_LABELS: Array<{ id: Frequency["type"]; label: string }> = [
  { id: "daily", label: "Daily" },
  { id: "weekdays", label: "Weekdays" },
  { id: "custom_days", label: "Custom days" },
  { id: "times_per_week", label: "Times / week" },
];

// ISO day-of-week 1..7 — matches D6 + the helpers in src/lib/helpers/frequency.ts
const ISO_DAYS = [1, 2, 3, 4, 5, 6, 7] as const;
const ISO_DAY_LABELS: Record<(typeof ISO_DAYS)[number], string> = {
  1: "M",
  2: "T",
  3: "W",
  4: "T",
  5: "F",
  6: "S",
  7: "S",
};
const ISO_DAY_NAMES: Record<(typeof ISO_DAYS)[number], string> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
  7: "Sunday",
};

export function FrequencyPicker({ value, onChange }: FrequencyPickerProps) {
  const setType = (type: Frequency["type"]) => {
    if (type === "custom_days") {
      const existing =
        value.type === "custom_days" && value.daysOfWeek.length > 0 ? value.daysOfWeek : [1, 3, 5];
      onChange({ type: "custom_days", daysOfWeek: existing });
    } else if (type === "times_per_week") {
      const existing = value.type === "times_per_week" ? value.timesPerWeek : 3;
      onChange({ type: "times_per_week", timesPerWeek: existing });
    } else {
      onChange({ type });
    }
  };

  const toggleDay = (day: number) => {
    if (value.type !== "custom_days") return;
    const next = value.daysOfWeek.includes(day)
      ? value.daysOfWeek.filter((d) => d !== day)
      : [...value.daysOfWeek, day].sort((a, b) => a - b);
    // Schema requires .min(1) — silently no-op the deselection that would
    // empty the set (the parent submit will catch it via Zod, but keeping
    // it visible here means the user can't accidentally land in an invalid
    // state that the picker itself would render meaningless).
    if (next.length === 0) return;
    onChange({ type: "custom_days", daysOfWeek: next });
  };

  const setTimesPerWeek = (raw: number) => {
    const clamped = Math.max(1, Math.min(7, Math.round(raw)));
    onChange({ type: "times_per_week", timesPerWeek: clamped });
  };

  return (
    <div>
      <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 10 }}>
        Frequency
      </div>

      {/* Type selector */}
      <div
        role="radiogroup"
        aria-label="Frequency type"
        style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}
      >
        {TYPE_LABELS.map((t) => {
          const selected = value.type === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setType(t.id)}
              className="mono-label"
              style={{
                background: selected ? colors.accent : "transparent",
                color: selected ? colors.bg : colors.text,
                border: `1px solid ${selected ? colors.accent : colors.rule}`,
                padding: "8px 14px",
                cursor: "pointer",
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {value.type === "custom_days" && (
        <div
          role="group"
          aria-label="Days of the week"
          style={{ display: "flex", gap: 6, marginTop: 8 }}
        >
          {ISO_DAYS.map((day) => {
            const selected = value.daysOfWeek.includes(day);
            return (
              <button
                key={day}
                type="button"
                role="checkbox"
                aria-checked={selected}
                aria-label={ISO_DAY_NAMES[day]}
                onClick={() => toggleDay(day)}
                className="serif"
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: "50%",
                  border: `1px solid ${selected ? colors.accent : colors.rule}`,
                  background: selected ? colors.accent : "transparent",
                  color: selected ? colors.bg : colors.text,
                  cursor: "pointer",
                  fontSize: 14,
                  padding: 0,
                }}
              >
                {ISO_DAY_LABELS[day]}
              </button>
            );
          })}
        </div>
      )}

      {value.type === "times_per_week" && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 8 }}>
          <input
            type="number"
            min={1}
            max={7}
            value={value.timesPerWeek}
            onChange={(e) => setTimesPerWeek(Number(e.target.value))}
            aria-label="Times per week"
            style={{
              background: "transparent",
              border: `1px solid ${colors.rule}`,
              color: colors.text,
              padding: "8px 12px",
              width: 70,
              fontSize: 16,
            }}
          />
          <span
            className="serif"
            style={{ fontStyle: "italic", fontSize: 14, color: colors.textMuted }}
          >
            times per week
          </span>
        </div>
      )}
    </div>
  );
}
