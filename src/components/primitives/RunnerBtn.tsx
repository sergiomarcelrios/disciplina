"use client";

import type { ReactNode } from "react";
import { colors } from "@/lib/design/colors";

/*
 * Button variant used inside full-viewport runners (FocusRunner,
 * RoutineRunner, onboarding). Slightly larger padding than ModalBtn.
 * Primary = accent-filled (the dominant next-step action); default =
 * transparent with rule border (secondary affordances).
 */
export function RunnerBtn({
  children,
  onClick,
  primary,
  disabled,
  type = "button",
}: {
  children?: ReactNode;
  onClick?: () => void;
  primary?: boolean;
  disabled?: boolean;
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
        color: disabled ? colors.textFaint : primary ? colors.bg : colors.text,
        border: primary ? `1px solid ${colors.accent}` : `1px solid ${colors.rule}`,
        padding: "14px 28px",
        cursor: disabled ? "not-allowed" : "pointer",
        transition: "all 0.15s",
      }}
    >
      {children}
    </button>
  );
}
