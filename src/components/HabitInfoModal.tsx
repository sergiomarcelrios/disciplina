"use client";

import { useId } from "react";

import { ModalBtn, ModalShell } from "@/components/primitives";
import { colors } from "@/lib/design/colors";
import type { HabitDto } from "@/lib/schemas/api-today";

/*
 * Read-only modal showing a habit's why / howToStart / keepGoing —
 * the static "context" the coach reminds the user of. Surfaced from
 * HabitRow's "How" affordance.
 *
 * Sectioned with mono-label captions + serif italic blockquotes so
 * the prose carries the editorial register. Empty fields are hidden
 * silently — no "no notes yet" placeholder, since the field absence
 * is the absence of guidance, not a UX gap to apologize for.
 */

interface HabitInfoModalProps {
  habit: HabitDto;
  onClose: () => void;
}

export function HabitInfoModal({ habit, onClose }: HabitInfoModalProps) {
  const titleId = useId();
  const sections = [
    { label: "Why this habit", text: habit.why },
    { label: "How to start", text: habit.howToStart },
    { label: "Keep it alive", text: habit.keepGoing },
  ].filter((s) => s.text && s.text.trim().length > 0);

  return (
    <ModalShell onClose={onClose} labelledBy={titleId}>
      <div className="fade-in">
        <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
          About
        </div>
        <h2
          id={titleId}
          className="serif"
          style={{
            fontSize: 28,
            fontWeight: 300,
            margin: 0,
            letterSpacing: "-0.01em",
            lineHeight: 1.2,
          }}
        >
          {habit.name}
        </h2>

        {sections.length === 0 ? (
          <div
            className="serif"
            style={{
              marginTop: 24,
              fontSize: 14,
              fontStyle: "italic",
              color: colors.textFaint,
            }}
          >
            Nothing written yet. Edit the habit to add context the coach can lean on.
          </div>
        ) : (
          sections.map(({ label, text }) => (
            <div
              key={label}
              style={{
                marginTop: 24,
                paddingTop: 18,
                borderTop: `1px solid ${colors.rule}`,
              }}
            >
              <div className="mono-label" style={{ color: colors.accentMuted, marginBottom: 10 }}>
                {label}
              </div>
              <blockquote
                style={{
                  margin: 0,
                  padding: 0,
                  borderLeft: `1px solid ${colors.accent}`,
                  paddingLeft: 18,
                }}
              >
                <div
                  className="serif"
                  style={{
                    fontSize: 15,
                    color: colors.text,
                    fontStyle: "italic",
                    lineHeight: 1.6,
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {text}
                </div>
              </blockquote>
            </div>
          ))
        )}

        <div
          style={{
            marginTop: 28,
            paddingTop: 20,
            borderTop: `1px solid ${colors.rule}`,
            display: "flex",
            justifyContent: "flex-end",
          }}
        >
          <ModalBtn onClick={onClose} subdued>
            Close
          </ModalBtn>
        </div>
      </div>
    </ModalShell>
  );
}
