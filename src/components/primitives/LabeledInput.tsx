"use client";

import { colors } from "@/lib/design/colors";

/*
 * Single-line input with a mono-label caption above.
 *
 * Text inputs render serif italic (matches prototype prose-entry feel);
 * number/time/etc inputs render upright.
 */
export function LabeledInput({
  label,
  value,
  onChange,
  type = "text",
  width,
  placeholder,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  type?: string;
  width?: string | number;
  placeholder?: string;
}) {
  const isText = type === "text";
  return (
    <div>
      <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 8 }}>
        {label}
      </div>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className={isText ? "serif" : undefined}
        style={{
          background: "transparent",
          border: `1px solid ${colors.rule}`,
          color: colors.text,
          padding: "10px 14px",
          fontSize: 16,
          fontStyle: isText ? "italic" : "normal",
          width: width ?? "auto",
        }}
      />
    </div>
  );
}
