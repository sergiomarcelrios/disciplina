"use client";

import type { ReactNode } from "react";
import { colors } from "@/lib/design/colors";

/*
 * Modal button with three variants:
 *   - default: transparent background, rule border, text color
 *   - primary: accent background, bg-color text (for the dominant action)
 *   - subdued: transparent, no border, muted text (for cancel/close)
 *
 * Mutually exclusive — pass at most one of `primary` / `subdued`.
 */
export function ModalBtn({
  children,
  onClick,
  disabled,
  primary,
  subdued,
  type = "button",
}: {
  children?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  primary?: boolean;
  subdued?: boolean;
  type?: "button" | "submit" | "reset";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="mono-label"
      style={{
        background: primary && !disabled ? colors.accent : "transparent",
        color: disabled
          ? colors.textFaint
          : primary
            ? colors.bg
            : subdued
              ? colors.textMuted
              : colors.text,
        border: primary
          ? `1px solid ${disabled ? colors.rule : colors.accent}`
          : `1px solid ${subdued ? "transparent" : colors.rule}`,
        padding: "12px 20px",
        cursor: disabled ? "not-allowed" : "pointer",
        transition: "all 0.15s",
      }}
    >
      {children}
    </button>
  );
}
