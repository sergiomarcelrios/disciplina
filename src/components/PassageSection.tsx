"use client";

import { colors } from "@/lib/design/colors";
import { pickWisdom, type WisdomSituation } from "@/lib/constants/wisdom";
import { useRequestPassage } from "@/hooks/useRequestPassage";

/*
 * Reflection surface: "A passage for today" (tasks 6.5 + 6.6).
 *
 * Two-mode component:
 *   - Default: renders a passage from WISDOM_LIBRARY based on the
 *     situation tag the parent derives. Stable across renders within
 *     a UTC day (pickWisdom uses a daily index), so the quote doesn't
 *     flicker and SSR hydrates cleanly.
 *   - After the user clicks "Ask for a passage shaped to this moment":
 *     streams from POST /api/claude/passage (Haiku, D15) and renders
 *     the AI passage in place of the default. The default stays
 *     available via the reset link after the stream lands.
 *
 * `disabled` is driven by `activeHabitCount` — we require at least one
 * active habit before asking Claude for a passage (the prompt needs
 * something to contextualize). Matches the prototype's CTA gate.
 */

interface PassageSectionProps {
  /** Derived by the caller via `deriveSituation`. Drives the default pool. */
  situation: WisdomSituation;
  /** Gates the CTA. No habits → no context → fallback to default only. */
  activeHabitCount: number;
}

export function PassageSection({ situation, activeHabitCount }: PassageSectionProps) {
  const { passage, status, error, request, reset } = useRequestPassage();
  const wisdom = pickWisdom(situation);
  const showAi = status !== "idle" && (passage.length > 0 || status === "error");
  const busy = status === "streaming";
  const cannotAsk = activeHabitCount === 0 || busy;

  return (
    <section
      style={{
        marginBottom: 48,
        paddingBottom: 40,
        borderBottom: `1px solid ${colors.rule}`,
      }}
    >
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 16 }}>
        A passage for today
      </div>

      {showAi ? (
        <>
          <div
            className="serif"
            aria-busy={busy}
            style={{
              fontSize: 22,
              lineHeight: 1.5,
              fontWeight: 300,
              fontStyle: "italic",
              color: colors.text,
              whiteSpace: "pre-wrap",
            }}
          >
            {passage}
          </div>
          {error && (
            <div
              className="serif"
              role="alert"
              style={{
                fontStyle: "italic",
                fontSize: 14,
                color: colors.danger,
                marginTop: 12,
              }}
            >
              {error}
            </div>
          )}
        </>
      ) : (
        <>
          <blockquote
            className="serif"
            style={{
              fontSize: 22,
              lineHeight: 1.5,
              fontWeight: 300,
              fontStyle: "italic",
              color: colors.text,
              margin: 0,
              padding: 0,
              borderLeft: `1px solid ${colors.accent}`,
              paddingLeft: 20,
            }}
          >
            {wisdom.text}
          </blockquote>
          <div
            className="mono-label"
            style={{ color: colors.textMuted, marginTop: 16, marginLeft: 21 }}
          >
            — {wisdom.source}
          </div>
        </>
      )}

      <div style={{ display: "flex", gap: 20, alignItems: "baseline", marginTop: 24 }}>
        <button
          onClick={request}
          disabled={cannotAsk}
          type="button"
          className="mono-label"
          style={{
            background: "none",
            border: "none",
            color: colors.textMuted,
            cursor: busy ? "wait" : cannotAsk ? "default" : "pointer",
            padding: 0,
            textDecoration: "underline",
            textDecorationColor: colors.ruleLight,
            textUnderlineOffset: 4,
            opacity: cannotAsk && !busy ? 0.5 : 1,
          }}
        >
          {busy ? "listening…" : "Ask for a passage shaped to this moment"}
        </button>
        {showAi && !busy && (
          <button
            onClick={reset}
            type="button"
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
            back to the library
          </button>
        )}
      </div>
    </section>
  );
}
