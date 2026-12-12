import type { ReactNode } from "react";
import { colors } from "@/lib/design/colors";

/*
 * Labeled prose block used in HabitInfoModal, ProfileSection, and habit
 * session modals to present "why", "how to start", "keep going" fields.
 *
 * Returns null when `text` is falsy — lets callers pass raw habit/profile
 * fields without conditional wrappers upstream.
 *
 * Server-compatible — pure presentation.
 */
export function InfoBlock({
  label,
  text,
  italic,
}: {
  label: string;
  text?: ReactNode | null;
  italic?: boolean;
}) {
  if (!text) return null;
  return (
    <div style={{ marginTop: 28 }}>
      <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 8 }}>
        {label}
      </div>
      <div
        className="serif"
        style={{
          fontSize: 16,
          color: colors.text,
          lineHeight: 1.6,
          fontStyle: italic ? "italic" : "normal",
        }}
      >
        {text}
      </div>
    </div>
  );
}
