"use client";

import { colors } from "@/lib/design/colors";
import type { Recommendation } from "@/lib/constants/recommendations";

/*
 * "Shaped for what you are building" — one Book + one Podcast (task 6.14).
 *
 * Pure render. Tag matching is the caller's responsibility via
 * `pickBookFor` / `pickPodcastFor`; this component just lays out the
 * picked entries in the prototype's two-stacked-cells pattern.
 */

interface RecommendationsSectionProps {
  book: Recommendation;
  podcast: Recommendation;
}

export function RecommendationsSection({ book, podcast }: RecommendationsSectionProps) {
  return (
    <section style={{ marginBottom: 48 }}>
      <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 4 }}>
        Shaped for what you are building
      </div>
      <div
        className="serif"
        style={{ fontStyle: "italic", fontSize: 14, color: colors.textMuted, marginBottom: 24 }}
      >
        one book, one podcast
      </div>

      <div style={{ padding: "20px 0", borderBottom: `1px solid ${colors.rule}` }}>
        <div className="mono-label" style={{ color: colors.accentMuted, marginBottom: 6 }}>
          Book
        </div>
        <div className="serif" style={{ fontSize: 20, fontWeight: 400, color: colors.text }}>
          {book.title}
        </div>
        {book.author && (
          <div
            className="serif"
            style={{
              fontStyle: "italic",
              fontSize: 14,
              color: colors.textMuted,
              marginTop: 4,
            }}
          >
            {book.author}
          </div>
        )}
      </div>

      <div style={{ padding: "20px 0", borderBottom: `1px solid ${colors.rule}` }}>
        <div className="mono-label" style={{ color: colors.accentMuted, marginBottom: 6 }}>
          Podcast
        </div>
        <div className="serif" style={{ fontSize: 20, fontWeight: 400, color: colors.text }}>
          {podcast.title}
        </div>
      </div>
    </section>
  );
}
