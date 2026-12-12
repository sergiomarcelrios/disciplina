"use client";

import type { ReactNode } from "react";
import { colors } from "@/lib/design/colors";

/*
 * Section header with a mono-label title, optional italic subtitle, and an
 * optional right-aligned action button. When `emphasized` is set, the
 * action button uses accent border + text (for primary section CTAs).
 */
export function SectionHeader({
  title,
  subtitle,
  action,
  onAction,
  emphasized,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  onAction?: () => void;
  emphasized?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "baseline",
        marginBottom: 20,
        flexWrap: "wrap",
        gap: 8,
      }}
    >
      <div>
        <div className="mono-label" style={{ color: colors.accent, marginBottom: 4 }}>
          {title}
        </div>
        {subtitle && (
          <div
            className="serif"
            style={{ fontStyle: "italic", fontSize: 14, color: colors.textMuted }}
          >
            {subtitle}
          </div>
        )}
      </div>
      {onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mono-label"
          style={{
            background: "transparent",
            border: `1px solid ${emphasized ? colors.accent : colors.rule}`,
            color: emphasized ? colors.accent : colors.text,
            padding: "10px 18px",
            cursor: "pointer",
          }}
        >
          {action}
        </button>
      )}
    </div>
  );
}
