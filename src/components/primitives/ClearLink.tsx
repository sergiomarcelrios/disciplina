"use client";

import { colors } from "@/lib/design/colors";

/*
 * Quiet affordance for "remove this", "clear stack", "disconnect witness".
 * Visually: underlined mono-label in textFaint over ruleLight underline.
 * The restraint is deliberate — destructive affordances don't shout here.
 */
export function ClearLink({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <div style={{ marginTop: 20 }}>
      <button
        type="button"
        onClick={onClick}
        className="mono-label"
        style={{
          background: "none",
          border: "none",
          color: colors.textFaint,
          cursor: "pointer",
          padding: 0,
          textDecoration: "underline",
          textDecorationColor: colors.ruleLight,
          textUnderlineOffset: 4,
        }}
      >
        {label}
      </button>
    </div>
  );
}
