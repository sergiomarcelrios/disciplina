"use client";

import { useState } from "react";
import dynamic from "next/dynamic";

import { EmptyNote } from "@/components/primitives";
import { colors } from "@/lib/design/colors";
import { useDeleteRoutine, useRoutine } from "@/hooks/useRoutines";
import type { RoutineType } from "@/lib/schemas/routine";

// Claude routine-design tool-use + full form tree — defer until the
// user opens the modal (Phase 12b.5).
const RoutineModal = dynamic(() => import("./RoutineModal").then((m) => m.RoutineModal), {
  ssr: false,
});

/*
 * RoutineSection (task 9.1). One section per routine type. When a
 * routine exists, shows its steps as a glance card + Edit / Clear /
 * Begin actions. When none exists, invites the user to design one.
 */

interface Props {
  type: RoutineType;
}

export function RoutineSection({ type }: Props) {
  const [modalOpen, setModalOpen] = useState(false);
  const { data } = useRoutine(type);
  const del$ = useDeleteRoutine();
  const routine = data?.data.routine ?? null;

  const label = type === "morning" ? "Morning routine" : "Evening routine";
  const tagline = type === "morning" ? "begin the day with intention" : "end the day deliberately";

  const totalMin = routine?.steps.reduce((sum, s) => sum + (s.duration || 0), 0) ?? 0;

  return (
    <section
      style={{
        marginBottom: 56,
        paddingBottom: 40,
        borderBottom: `1px solid ${colors.rule}`,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          marginBottom: 12,
          gap: 16,
        }}
      >
        <div>
          <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 4 }}>
            {label}
          </div>
          <div
            className="serif"
            style={{ fontSize: 14, fontStyle: "italic", color: colors.textMuted }}
          >
            {routine
              ? `${routine.steps.length} step${routine.steps.length === 1 ? "" : "s"} · ${totalMin} min`
              : tagline}
          </div>
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          {routine ? (
            <a
              href={`/routines/${type}/run`}
              className="mono-label"
              style={{
                background: "transparent",
                border: `1px solid ${colors.accent}`,
                color: colors.accent,
                padding: "6px 12px",
                textDecoration: "none",
              }}
            >
              Begin →
            </a>
          ) : null}
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="mono-label"
            style={{
              background: "transparent",
              border: "none",
              color: routine ? colors.textMuted : colors.accent,
              cursor: "pointer",
              padding: 0,
            }}
          >
            {routine ? "Edit" : "Design →"}
          </button>
        </div>
      </div>

      {!routine ? (
        <EmptyNote text="A routine is a shape you keep — not performance, but repetition. Design one when you're ready; link steps to tracked habits to auto-log as you pass through." />
      ) : (
        <div
          style={{
            padding: 16,
            border: `1px solid ${colors.rule}`,
            background: colors.surface,
          }}
        >
          {routine.steps.map((s, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                gap: 16,
                padding: "10px 0",
                borderBottom: i === routine.steps.length - 1 ? "none" : `1px solid ${colors.rule}`,
              }}
            >
              <div style={{ flexShrink: 0, width: 80 }}>
                <div className="serif" style={{ fontSize: 15, color: colors.accent }}>
                  {s.time}
                </div>
                <div
                  className="mono-label"
                  style={{ color: colors.textFaint, marginTop: 4, fontSize: 9 }}
                >
                  {s.duration} min
                </div>
              </div>
              <div style={{ flex: 1 }}>
                <div className="serif" style={{ fontSize: 15, color: colors.text }}>
                  {s.action}
                  {s.habitId ? (
                    <span
                      className="mono-label"
                      style={{ color: colors.accentMuted, marginLeft: 10, fontSize: 9 }}
                    >
                      · auto-logs
                    </span>
                  ) : null}
                </div>
                {s.why ? (
                  <div
                    className="serif"
                    style={{
                      fontStyle: "italic",
                      fontSize: 13,
                      color: colors.textMuted,
                      marginTop: 2,
                      lineHeight: 1.5,
                    }}
                  >
                    {s.why}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
          <div style={{ marginTop: 14, textAlign: "right" }}>
            <button
              type="button"
              onClick={() => del$.mutate({ type })}
              disabled={del$.isPending}
              className="mono-label"
              style={{
                background: "transparent",
                border: "none",
                color: colors.textFaint,
                cursor: del$.isPending ? "wait" : "pointer",
                padding: 0,
                textDecoration: "underline",
              }}
            >
              Clear routine
            </button>
          </div>
        </div>
      )}

      {modalOpen ? (
        <RoutineModal
          type={type}
          existing={routine}
          onClose={() => setModalOpen(false)}
          onSaved={() => setModalOpen(false)}
        />
      ) : null}
    </section>
  );
}
