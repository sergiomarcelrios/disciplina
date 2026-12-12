"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { ArchiveSection, type ArchiveWeek } from "@/components/ArchiveSection";
import { FocusThisWeekSection } from "@/components/FocusThisWeekSection";
import { PassageSection } from "@/components/PassageSection";
import { PatternsSection } from "@/components/PatternsSection";
import { PhotoJournalSection } from "@/components/PhotoJournalSection";
import { ProfileSection, type ProfileSummary } from "@/components/ProfileSection";
import { RecommendationsSection } from "@/components/RecommendationsSection";
import { useBecoming } from "@/hooks/useBecoming";
import { useReflection } from "@/hooks/useReflection";
import { deriveSituation } from "@/lib/constants/wisdom";
import { pickBookFor, pickPodcastFor } from "@/lib/constants/recommendations";
import { colors } from "@/lib/design/colors";
import { consistency } from "@/lib/helpers/consistency";
import type { ApiEnvelope } from "@/lib/api/envelope";
import type { BecomingData } from "@/lib/schemas/api-becoming";
import type { ProfileEditValues } from "@/components/ProfileEditModal";
import type { ReflectionPayload } from "@/lib/api/reflection-data";

/*
 * Reflection view assembly (task 6.15). Composes every Session-A/B
 * surface + the Session-D static pieces (recommendations, archive).
 *
 * Heavy subtrees loaded via `dynamic()`:
 *   - CoachModal: pulls the coach streaming hook + conversation list +
 *     message cache. Only needed once the user opens the modal.
 *   - ProfileEditModal: modal-only.
 *
 * PhotoJournal (6.13) renders inline between Patterns and Archive —
 * reads R2 via its own `usePhotos` hook so the Reflection payload
 * stays small (signed URLs turn over every 5 minutes anyway; no
 * value bundling them into an SSR-prefetch).
 *
 * Data shape:
 *   - useReflection → profile, patternSynthesis, weeklyReviewCount,
 *     weeklyEssays, weeklyReviewsForArchive.
 *   - useBecoming → habits, identities, logs (for situation + recs).
 *   Two queries, both SSR-prefetched — parallel on the server and
 *   parallel on first mount cache reads on the client.
 */

const CoachModal = dynamic(() => import("@/components/CoachModal").then((m) => m.CoachModal), {
  ssr: false,
});
const ProfileEditModal = dynamic(
  () => import("@/components/ProfileEditModal").then((m) => m.ProfileEditModal),
  { ssr: false },
);

interface ReflectionViewProps {
  initialReflection: ApiEnvelope<ReflectionPayload>;
  initialBecoming: ApiEnvelope<BecomingData>;
}

export function ReflectionView({ initialReflection, initialBecoming }: ReflectionViewProps) {
  const router = useRouter();
  const qc = useQueryClient();
  const reflection = useReflection({ initialData: initialReflection });
  const becoming = useBecoming({ initialData: initialBecoming });

  const [coachOpen, setCoachOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const reflectionData = reflection.data?.data ?? initialReflection.data;
  const becomingData = becoming.data?.data ?? initialBecoming.data;
  const tz = reflection.data?.timezone ?? initialReflection.timezone;

  const { activeHabits, avg7dConsistency, archiveWeeks, book, podcast } = useMemo(() => {
    const active = becomingData.habits.filter((h) => !h.pausedAt);
    // Build the lookup once; consistency() takes a (habitId, dateKey) → log fn.
    const byKey = new Map(becomingData.logs.map((l) => [`${l.habitId}_${l.dateKey}`, l]));
    const lookup = (habitId: string, dateKey: string) => byKey.get(`${habitId}_${dateKey}`);

    // Deserialize pausedAt strings to Date objects for the consistency helper.
    const statsHabits = active.map((h) => ({
      id: h.id,
      type: h.type,
      target: h.target,
      frequency: h.frequency,
      pausedAt: h.pausedAt ? new Date(h.pausedAt) : null,
    }));

    const avg7d =
      statsHabits.length === 0
        ? 0
        : statsHabits.map((h) => consistency(h, lookup, 7, tz).pct).reduce((a, b) => a + b, 0) /
          statsHabits.length;

    // Merge weekly reviews + essays by weekKey for the archive. Essays
    // already arrive as "latest version per week" from reflection-data.
    const essaysByWeek = new Map(reflectionData.weeklyEssays.map((e) => [e.weekKey, e]));
    const reviewsByWeek = new Map(
      reflectionData.weeklyReviewsForArchive.map((r) => [r.weekKey, r]),
    );
    const weekKeys = new Set<string>([...essaysByWeek.keys(), ...reviewsByWeek.keys()]);
    const weeks: ArchiveWeek[] = Array.from(weekKeys)
      .sort((a, b) => b.localeCompare(a))
      .map((weekKey) => ({
        weekKey,
        review: reviewsByWeek.get(weekKey) ?? null,
        essay: essaysByWeek.get(weekKey)
          ? {
              text: essaysByWeek.get(weekKey)!.text,
              createdAt: essaysByWeek.get(weekKey)!.createdAt,
            }
          : null,
      }));

    return {
      activeHabits: active,
      avg7dConsistency: avg7d,
      archiveWeeks: weeks,
      book: pickBookFor(active.map((h) => ({ name: h.name, why: h.why }))),
      podcast: pickPodcastFor(active.map((h) => ({ name: h.name, why: h.why }))),
    };
  }, [becomingData, reflectionData, tz]);

  const situation = deriveSituation({
    activeHabitCount: activeHabits.length,
    avg7dConsistency,
  });

  const profileSummary: ProfileSummary | null = reflectionData.profile
    ? {
        name: reflectionData.profile.name,
        narrative: reflectionData.profile.narrative,
        coachingTone: reflectionData.profile.coachingTone,
        coachingNote: reflectionData.profile.coachingNote,
        commitmentHorizon: reflectionData.profile.commitmentHorizon,
        completedAt: reflectionData.profile.completedAt
          ? new Date(reflectionData.profile.completedAt)
          : null,
        skipped: reflectionData.profile.skipped,
      }
    : null;

  const saveProfile = useMutation({
    mutationFn: async (values: ProfileEditValues) => {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(values),
      });
      if (!res.ok) throw new Error(`profile save failed (${res.status})`);
      return res.json();
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["reflection"] });
      setEditOpen(false);
    },
  });

  return (
    <>
      <ProfileSection
        profile={profileSummary}
        onEdit={() => setEditOpen(true)}
        onRedo={() => router.push("/onboarding")}
      />

      {/* Coach — prominent first, matching the prototype's hierarchy. */}
      <section
        style={{
          marginBottom: 48,
          paddingBottom: 40,
          borderBottom: `1px solid ${colors.rule}`,
        }}
      >
        <div className="mono-label" style={{ color: colors.accent, marginBottom: 16 }}>
          Coach
        </div>
        <div
          className="serif"
          style={{
            fontSize: 20,
            fontStyle: "italic",
            color: colors.text,
            fontWeight: 300,
            lineHeight: 1.4,
          }}
        >
          A second mind that has read everything — your identities, your habits, your consistency,
          your reviews — and will speak to you plainly.
        </div>
        <button
          onClick={() => setCoachOpen(true)}
          type="button"
          className="mono-label"
          style={{
            marginTop: 24,
            background: "transparent",
            color: colors.accent,
            border: `1px solid ${colors.accent}`,
            padding: "12px 24px",
            cursor: "pointer",
          }}
        >
          Talk to the coach →
        </button>
      </section>

      <PassageSection situation={situation} activeHabitCount={activeHabits.length} />

      <PatternsSection
        synthesis={reflectionData.patternSynthesis}
        weeklyReviewCount={reflectionData.weeklyReviewCount}
      />

      <FocusThisWeekSection breakdown={reflectionData.focusThisWeek} />

      <PhotoJournalSection />

      <ArchiveSection weeks={archiveWeeks} />

      <RecommendationsSection book={book} podcast={podcast} />

      {coachOpen && <CoachModal onClose={() => setCoachOpen(false)} />}
      {editOpen && (
        <ProfileEditModal
          profile={profileSummary}
          onClose={() => setEditOpen(false)}
          onSave={(values) => saveProfile.mutate(values)}
          busy={saveProfile.isPending}
        />
      )}
    </>
  );
}
