"use client";

import { colors } from "@/lib/design/colors";
import { useWeeklyEssayStream } from "@/hooks/useWeeklyEssayStream";

/*
 * "A letter on this week" surface (task 6.9).
 *
 * Reads a per-week essay from the reflection payload (latest version
 * wins) and offers a streaming regenerate. During streaming we render
 * the live `essay` string from the hook; after `done` lands, the
 * reflection query refetches and the persisted copy — now at a bumped
 * `version` — replaces the live string.
 *
 * State surfaces:
 *   - No essay, idle       → "Ask Claude →" CTA + prologue copy
 *   - Streaming            → "reading the week…" hint + live prose
 *   - Essay present, idle  → persisted prose + "Write a new one" button
 *   - Error                → red italic hint beneath the CTA
 *
 * Versioning is transparent to this surface — it renders whichever
 * version it receives. The archive (Session D) exposes history.
 */

export interface WeeklyEssayRow {
  weekKey: string;
  version: number;
  text: string;
  /** ISO string. */
  createdAt: string;
}

interface WeeklyEssaySectionProps {
  /** The week this essay covers — passed to the server as-is. */
  weekKey: string;
  /** Human label (e.g. "Week of April 13") — prototype voice. */
  weekLabel: string;
  /** Latest persisted row for this weekKey, or null when no version exists yet. */
  existing: WeeklyEssayRow | null;
}

export function WeeklyEssaySection({ weekKey, weekLabel, existing }: WeeklyEssaySectionProps) {
  const { essay, status, error, generate } = useWeeklyEssayStream(weekKey);
  const streaming = status === "streaming";
  // Prefer the live essay whenever we have one — even after `done`, so
  // there's no blank frame between stream completion and the reflection
  // query refetching with the freshly-persisted row. Once `existing`
  // updates to the new version, the component re-renders with the
  // persisted text anyway (identical content, authoritative version).
  const visibleText = essay || existing?.text || "";
  const versionLabel =
    !streaming && existing && essay.length === 0 ? `— Claude · version ${existing.version}` : null;

  const primaryLabel = streaming
    ? "reading the week…"
    : existing
      ? "Write a new one"
      : "Ask Claude →";

  return (
    <section style={{ marginBottom: 40 }}>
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
            A letter on this week
          </div>
          <div
            className="serif"
            style={{ fontStyle: "italic", fontSize: 14, color: colors.textMuted }}
          >
            {weekLabel} · from the coach
          </div>
        </div>
        <button
          onClick={generate}
          disabled={streaming}
          type="button"
          className="mono-label"
          style={{
            background: "transparent",
            border: `1px solid ${existing ? colors.rule : colors.accent}`,
            color: existing ? colors.text : colors.accent,
            padding: "10px 18px",
            cursor: streaming ? "wait" : "pointer",
          }}
        >
          {primaryLabel}
        </button>
      </div>

      {!existing && !streaming && !visibleText && !error && (
        <div
          className="serif"
          style={{
            fontStyle: "italic",
            fontSize: 15,
            color: colors.textFaint,
            padding: "12px 0",
            lineHeight: 1.5,
          }}
        >
          300–500 words. Claude reads your habits, your consistency, your reviews, and your weekly
          answers together, then writes a literary reflection that names what the data alone cannot.
        </div>
      )}

      {visibleText && (
        <div
          aria-busy={streaming}
          style={{
            marginTop: 8,
            padding: "24px 0",
            borderLeft: `1px solid ${colors.accent}`,
            paddingLeft: 24,
          }}
        >
          <div
            className="serif"
            style={{
              fontSize: 17,
              lineHeight: 1.75,
              color: colors.text,
              whiteSpace: "pre-wrap",
              fontWeight: 300,
            }}
          >
            {visibleText}
          </div>
          {versionLabel && (
            <div className="mono-label" style={{ color: colors.textFaint, marginTop: 24 }}>
              {versionLabel}
            </div>
          )}
        </div>
      )}

      {error && (
        <div
          className="serif"
          role="alert"
          style={{
            fontStyle: "italic",
            fontSize: 14,
            color: colors.danger,
            padding: "12px 0",
          }}
        >
          {error}
        </div>
      )}
    </section>
  );
}
