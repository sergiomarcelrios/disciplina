"use client";

import Link from "next/link";

import { FOCUS_CATEGORIES, practicesForCategory, type FocusPractice } from "@/lib/constants/focus";
import { colors } from "@/lib/design/colors";

/*
 * Focus tab grid (task 7.2). One section per FOCUS_CATEGORIES entry,
 * each with the cards for that category. Cards link to
 * `/focus/{id}/run` — the full-page runner route takes over from there.
 *
 * Categories iterate in the order declared in FOCUS_CATEGORIES
 * (breathing → rest → prep), matching the prototype's hierarchy.
 * Empty categories render nothing so if a future catalog edit leaves
 * one unpopulated, the heading doesn't stand alone.
 */
export function FocusView() {
  return (
    <section className="mx-auto max-w-2xl py-12">
      <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 4 }}>
        Focus
      </div>
      <div
        className="serif"
        style={{
          fontStyle: "italic",
          fontSize: 14,
          color: colors.textMuted,
          marginBottom: 40,
          lineHeight: 1.5,
        }}
      >
        a small, curated library. Use before practice to arrive, after to recover, any time to
        settle.
      </div>

      {FOCUS_CATEGORIES.map((cat) => {
        const practices = practicesForCategory(cat.id);
        if (practices.length === 0) return null;
        return (
          <section key={cat.id} style={{ marginBottom: 56 }}>
            <div style={{ marginBottom: 24 }}>
              <div className="mono-label" style={{ color: colors.accent }}>
                {cat.label}
              </div>
              <div
                className="serif"
                style={{
                  fontStyle: "italic",
                  fontSize: 14,
                  color: colors.textMuted,
                  marginTop: 4,
                }}
              >
                {cat.note}
              </div>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
                gap: 12,
              }}
            >
              {practices.map((practice) => (
                <PracticeCard key={practice.id} practice={practice} />
              ))}
            </div>
          </section>
        );
      })}
    </section>
  );
}

function PracticeCard({ practice }: { practice: FocusPractice }) {
  return (
    <Link
      href={`/focus/${practice.id}/run`}
      className="mono-label"
      style={{
        display: "block",
        padding: 20,
        border: `1px solid ${colors.rule}`,
        background: "transparent",
        color: "inherit",
        textDecoration: "none",
        cursor: "pointer",
        transition: "border-color 0.15s",
      }}
    >
      <div
        className="serif"
        style={{ fontSize: 18, fontWeight: 400, color: colors.text, marginBottom: 6 }}
      >
        {practice.name}
      </div>
      <div
        className="serif"
        style={{
          fontStyle: "italic",
          fontSize: 13,
          color: colors.textMuted,
          lineHeight: 1.5,
          marginBottom: 14,
        }}
      >
        {practice.purpose}
      </div>
      <div style={{ color: colors.accentMuted }}>{practice.durationLabel}</div>
    </Link>
  );
}
