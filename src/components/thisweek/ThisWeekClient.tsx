"use client";

import { ThisWeekView } from "./ThisWeekView";
import { WeeklyEssaySection, type WeeklyEssayRow } from "@/components/WeeklyEssaySection";
import { useReflection } from "@/hooks/useReflection";
import { formatWeekLabel } from "@/lib/helpers/dates";
import type { ApiEnvelope } from "@/lib/api/envelope";
import type { ThisWeekData } from "@/hooks/useThisWeek";

/*
 * ThisWeekClient — thin client wrapper that mounts the seven-day grid
 * and, only when viewing the current week, the Phase 6 weekly-essay
 * surface. Keeping the mount here (rather than in the server page) lets
 * the essay section continue to use `useReflection` (a client hook) and
 * the page's URL-driven week semantics stay on the server side.
 */

interface Props {
  weekKey: string;
  previousWeekKey: string;
  nextWeekKey: string;
  currentWeekKey: string;
  initialData: ApiEnvelope<ThisWeekData>;
}

export function ThisWeekClient({
  weekKey,
  previousWeekKey,
  nextWeekKey,
  currentWeekKey,
  initialData,
}: Props) {
  const viewingCurrent = weekKey === currentWeekKey;
  return (
    <>
      <ThisWeekView
        weekKey={weekKey}
        previousWeekKey={previousWeekKey}
        nextWeekKey={nextWeekKey}
        currentWeekKey={currentWeekKey}
        initialData={initialData}
      />
      {viewingCurrent ? <CurrentWeekEssay weekKey={weekKey} /> : null}
    </>
  );
}

function CurrentWeekEssay({ weekKey }: { weekKey: string }) {
  const reflection = useReflection();
  if (reflection.isLoading || !reflection.data) return null;
  const existing: WeeklyEssayRow | null =
    reflection.data.data.weeklyEssays.find((e) => e.weekKey === weekKey) ?? null;
  return (
    <div style={{ marginTop: 48 }}>
      <WeeklyEssaySection
        weekKey={weekKey}
        weekLabel={formatWeekLabel(weekKey)}
        existing={existing}
      />
    </div>
  );
}
