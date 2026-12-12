"use client";

import { useId } from "react";

import { ModalShell } from "@/components/primitives";
import { FRICTION_OPTIONS } from "@/lib/constants/friction";
import { colors } from "@/lib/design/colors";
import type { HabitDto } from "@/lib/schemas/api-today";
import { useSkipHabit } from "@/hooks/useSkipHabit";

/*
 * Skip-reason picker. Owns the `useSkipHabit` mutation so callers (TodayView,
 * future Becoming surfaces) only need to mount/unmount the modal — they
 * don't reimplement optimistic-update wiring per consumer.
 *
 * Closes immediately on selection: the optimistic update has already
 * applied to the `['today']` cache by the time onClose runs, so the row
 * behind the modal already reflects the skip. If the request fails, the
 * mutation hook rolls the cache back; we accept the brief flicker rather
 * than block the UI behind a network call.
 *
 * Editorial copy ("No judgment. Noting the friction…") is verbatim from
 * the prototype per port-conventions §"Voice".
 */
export function FrictionModal({ habit, onClose }: { habit: HabitDto; onClose: () => void }) {
  const headingId = useId();
  const skip = useSkipHabit();

  const handlePick = (reason: (typeof FRICTION_OPTIONS)[number]["id"]) => {
    skip.mutate({ habitId: habit.id, reason });
    onClose();
  };

  return (
    <ModalShell onClose={onClose} labelledBy={headingId}>
      <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 12 }}>
        Skipped
      </div>
      <h2 id={headingId} className="serif" style={{ fontSize: 24, fontWeight: 400, margin: 0 }}>
        {habit.name}
      </h2>
      <p
        className="serif"
        style={{
          fontStyle: "italic",
          fontSize: 14,
          color: colors.textMuted,
          marginTop: 8,
        }}
      >
        No judgment. Noting the friction helps you see the pattern.
      </p>
      <div
        style={{
          marginTop: 24,
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 8,
        }}
      >
        {FRICTION_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => handlePick(opt.id)}
            className="serif"
            style={{
              background: "transparent",
              border: `1px solid ${colors.rule}`,
              color: colors.text,
              padding: "14px 18px",
              cursor: "pointer",
              textAlign: "left",
              fontSize: 15,
              fontStyle: "italic",
              transition: "all 0.15s",
            }}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </ModalShell>
  );
}
