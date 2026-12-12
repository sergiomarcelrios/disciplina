"use client";

import { colors } from "@/lib/design/colors";
import { useSynthesizePatterns } from "@/hooks/useSynthesizePatterns";

/*
 * Reflection "Patterns" surface (task 6.8). Reads the cached synthesis
 * from /api/reflection (populated by 6.7's upsert) and offers a button
 * that triggers regeneration. Three surface states:
 *
 *   1. Gated        — weeklyReviewCount < 3. Button disabled with a
 *      hint explaining the minimum.
 *   2. Ready+empty  — ≥ 3 reviews, no synthesis yet. "Look for patterns"
 *      button + copy describing what Claude will do.
 *   3. Ready+cached — synthesis present. Renders the three bucket panel
 *      + "Re-read" button. Loading state shares the button surface
 *      ("reading…"); errors surface inline below the button.
 *
 * The panel design preserves the prototype's SynthesisPanel layout
 * exactly (block per non-empty bucket, mono label + serif-italic items)
 * so the editorial voice lands identically across the port.
 */

export interface PatternSynthesisSummary {
  themes: string[];
  tensions: string[];
  openings: string[];
  sourceWeekCount: number;
  /** ISO string. */
  generatedAt: string;
}

interface PatternsSectionProps {
  synthesis: PatternSynthesisSummary | null;
  weeklyReviewCount: number;
}

const MIN_REVIEWS = 3;

export function PatternsSection({ synthesis, weeklyReviewCount }: PatternsSectionProps) {
  const mutation = useSynthesizePatterns();
  const gated = weeklyReviewCount < MIN_REVIEWS;
  const busy = mutation.isPending;
  const errorMessage = mutation.isError
    ? mutation.error instanceof Error
      ? mutation.error.message
      : "synthesis failed"
    : null;

  const buttonLabel = busy ? "reading…" : synthesis ? "Re-read" : "Look for patterns";

  return (
    <section
      style={{
        marginBottom: 48,
        paddingBottom: 40,
        borderBottom: `1px solid ${colors.rule}`,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          marginBottom: 24,
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <div>
          <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 4 }}>
            Patterns
          </div>
          <div
            className="serif"
            style={{ fontStyle: "italic", fontSize: 14, color: colors.textMuted }}
          >
            what your weekly reviews reveal
          </div>
        </div>
        <button
          onClick={() => mutation.mutate()}
          disabled={gated || busy}
          type="button"
          className="mono-label"
          style={{
            background: "transparent",
            border: `1px solid ${synthesis ? colors.rule : colors.accent}`,
            color: synthesis ? colors.text : colors.accent,
            padding: "10px 18px",
            cursor: busy ? "wait" : gated ? "default" : "pointer",
            opacity: gated ? 0.5 : 1,
          }}
        >
          {buttonLabel}
        </button>
      </div>

      {gated && (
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
          Pattern reading opens after {MIN_REVIEWS} weekly reviews. You have {weeklyReviewCount}.
        </div>
      )}

      {!gated && !synthesis && !busy && !errorMessage && (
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
          Claude will read your recent weekly reviews and surface themes, tensions, and openings.
        </div>
      )}

      {synthesis && <SynthesisPanel synthesis={synthesis} />}

      {errorMessage && (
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
          {errorMessage}
        </div>
      )}

      {synthesis && (
        <div className="mono-label" style={{ color: colors.textFaint, marginTop: 16 }}>
          read across {synthesis.sourceWeekCount} week{synthesis.sourceWeekCount === 1 ? "" : "s"}
        </div>
      )}
    </section>
  );
}

function SynthesisPanel({ synthesis }: { synthesis: PatternSynthesisSummary }) {
  return (
    <div
      className="fade-in"
      style={{
        padding: 24,
        border: `1px solid ${colors.ruleLight}`,
        background: colors.surface,
        marginBottom: 8,
      }}
    >
      <Bucket label="Themes" items={synthesis.themes} />
      <Bucket label="Tensions" items={synthesis.tensions} />
      <Bucket label="Openings" items={synthesis.openings} />
    </div>
  );
}

function Bucket({ label, items }: { label: string; items: string[] }) {
  if (!items || items.length === 0) return null;
  return (
    <div style={{ marginBottom: 20 }}>
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 8 }}>
        {label}
      </div>
      {items.map((text, i) => (
        <div
          key={`${label}-${i}`}
          className="serif"
          style={{
            fontSize: 15,
            color: colors.text,
            fontStyle: "italic",
            lineHeight: 1.6,
            padding: "4px 0",
          }}
        >
          {text}
        </div>
      ))}
    </div>
  );
}
