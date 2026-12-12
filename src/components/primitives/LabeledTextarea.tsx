"use client";

import { colors } from "@/lib/design/colors";

/*
 * Multi-line textarea with a mono-label caption. Serif italic, matches the
 * prototype's contemplative-entry feel (review prompts, onboarding answers).
 */
export function LabeledTextarea({
  label,
  value,
  onChange,
  rows = 3,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
}) {
  return (
    <div style={{ marginTop: 16 }}>
      <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 8 }}>
        {label}
      </div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        placeholder={placeholder}
        aria-label={label}
        className="serif"
        style={{
          width: "100%",
          background: "transparent",
          border: `1px solid ${colors.rule}`,
          color: colors.text,
          padding: 12,
          fontSize: 14,
          fontStyle: "italic",
          resize: "vertical",
          lineHeight: 1.5,
        }}
      />
    </div>
  );
}
