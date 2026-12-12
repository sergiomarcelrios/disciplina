"use client";

import { useState } from "react";

import { colors } from "@/lib/design/colors";
import { WEEKLY_PROMPTS } from "@/lib/constants/weekly-prompts";
import { formatWeekLabel } from "@/lib/helpers/dates";

/*
 * Past weeks — weekly reviews + weekly essays merged by weekKey (6.15).
 *
 * Each row expands to show the review answers (in WEEKLY_PROMPTS order,
 * skipping empty ones) and the latest essay version. Mirrors the
 * prototype's Archive panel from the original prototype:2329`
 * — same two-column rhythm, same accordion.
 *
 * The composition by weekKey is done by the caller so this component
 * stays pure. The caller joins the reflection payload's
 * `weeklyReviewsForArchive` + `weeklyEssays` arrays upstream.
 */

export interface ArchiveWeek {
  weekKey: string;
  review: {
    answers: Record<string, string | null>;
  } | null;
  essay: {
    text: string;
    createdAt: string;
  } | null;
}

interface ArchiveSectionProps {
  weeks: readonly ArchiveWeek[];
}

export function ArchiveSection({ weeks }: ArchiveSectionProps) {
  const [expanded, setExpanded] = useState<string | null>(null);

  if (weeks.length === 0) return null;

  return (
    <section
      style={{
        marginBottom: 48,
        paddingBottom: 40,
        borderBottom: `1px solid ${colors.rule}`,
      }}
    >
      <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 4 }}>
        Archive
      </div>
      <div
        className="serif"
        style={{ fontStyle: "italic", fontSize: 14, color: colors.textMuted, marginBottom: 24 }}
      >
        past weeks
      </div>

      {weeks.map((wk) => {
        const isOpen = expanded === wk.weekKey;
        const hasReview = !!wk.review;
        const hasEssay = !!wk.essay;
        return (
          <div key={wk.weekKey} style={{ borderBottom: `1px solid ${colors.rule}` }}>
            <button
              type="button"
              onClick={() => setExpanded(isOpen ? null : wk.weekKey)}
              style={{
                width: "100%",
                background: "transparent",
                border: "none",
                padding: "18px 0",
                cursor: "pointer",
                textAlign: "left",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                gap: 16,
                color: "inherit",
                font: "inherit",
              }}
              aria-expanded={isOpen}
              aria-controls={`archive-${wk.weekKey}`}
            >
              <div>
                <div
                  className="serif"
                  style={{
                    fontSize: 16,
                    color: colors.text,
                    fontStyle: "italic",
                  }}
                >
                  {formatWeekLabel(wk.weekKey)}
                </div>
                <div className="mono-label" style={{ color: colors.textFaint, marginTop: 4 }}>
                  {hasReview ? "reviewed" : ""}
                  {hasReview && hasEssay ? " · " : ""}
                  {hasEssay ? "essay" : ""}
                </div>
              </div>
              <span className="mono-label" style={{ color: colors.accentMuted }}>
                {isOpen ? "−" : "+"}
              </span>
            </button>

            {isOpen && (
              <div
                id={`archive-${wk.weekKey}`}
                style={{
                  paddingBottom: 24,
                  paddingLeft: 16,
                  borderLeft: `1px solid ${colors.rule}`,
                  marginLeft: 2,
                }}
              >
                {wk.review && (
                  <div style={{ marginTop: 8 }}>
                    {WEEKLY_PROMPTS.map((question) => {
                      const answer = wk.review?.answers?.[question];
                      if (!answer || answer.trim().length === 0) return null;
                      return (
                        <div key={question} style={{ marginBottom: 14 }}>
                          <div
                            className="mono-label"
                            style={{ color: colors.accentMuted, marginBottom: 4 }}
                          >
                            {question}
                          </div>
                          <div
                            className="serif"
                            style={{
                              fontStyle: "italic",
                              fontSize: 14,
                              color: colors.text,
                              lineHeight: 1.5,
                            }}
                          >
                            {answer}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {wk.essay && (
                  <div
                    style={{
                      marginTop: 16,
                      paddingTop: 16,
                      borderTop: `1px solid ${colors.rule}`,
                    }}
                  >
                    <div
                      className="mono-label"
                      style={{ color: colors.accentMuted, marginBottom: 10 }}
                    >
                      Letter from Claude
                    </div>
                    <div
                      className="serif"
                      style={{
                        fontSize: 15,
                        lineHeight: 1.7,
                        color: colors.text,
                        whiteSpace: "pre-wrap",
                        fontWeight: 300,
                      }}
                    >
                      {wk.essay.text}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
