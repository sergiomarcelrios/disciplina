"use client";

import { colors } from "@/lib/design/colors";

/*
 * Reflection "Focus this week" subsection (task 7.9).
 *
 * Renders nothing when the user hasn't done any focus sessions — the
 * reflection surface stays quiet rather than showing "0 focus sessions
 * this week", which would read as a scold.
 *
 * When there's at least one session, renders a compact count + per-
 * category breakdown. Counts only come from the reflection payload
 * (server-side truth) so there's no client-side recomputation drift.
 */

interface FocusThisWeekProps {
  breakdown: {
    total: number;
    breathing: number;
    rest: number;
    prep: number;
  };
}

export function FocusThisWeekSection({ breakdown }: FocusThisWeekProps) {
  if (breakdown.total === 0) return null;

  const pieces: string[] = [];
  if (breakdown.breathing) {
    pieces.push(`${breakdown.breathing} breathing`);
  }
  if (breakdown.rest) pieces.push(`${breakdown.rest} rest`);
  if (breakdown.prep) pieces.push(`${breakdown.prep} prep`);

  return (
    <section
      style={{
        marginBottom: 48,
        paddingBottom: 40,
        borderBottom: `1px solid ${colors.rule}`,
      }}
    >
      <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 4 }}>
        Focus this week
      </div>
      <div
        className="serif"
        style={{
          fontStyle: "italic",
          fontSize: 14,
          color: colors.textMuted,
          marginBottom: 16,
        }}
      >
        breath, rest, and arrival — trailing seven days
      </div>
      <div
        className="serif"
        style={{
          fontSize: 22,
          color: colors.text,
          fontStyle: "italic",
          lineHeight: 1.4,
        }}
      >
        {breakdown.total}{" "}
        <span style={{ color: colors.textFaint, fontSize: 16 }}>
          session{breakdown.total === 1 ? "" : "s"}
          {pieces.length > 0 ? ` · ${pieces.join(", ")}` : ""}
        </span>
      </div>
    </section>
  );
}
