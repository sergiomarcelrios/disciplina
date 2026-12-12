"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";

import { FrictionModal } from "@/components/FrictionModal";
import { HabitInfoModal } from "@/components/HabitInfoModal";
import { HabitRow } from "@/components/HabitRow";
import { ActiveProtocolBannerMount } from "@/components/practice/ActiveProtocolBannerMount";

/*
 * HabitSessionModal carries the session-plan streaming hook + its
 * entire ModalShell tree. Defer load until the user opens a habit —
 * shaves ~40KB of gzipped JS off the first Today paint per local
 * bundle audit (Phase 12b.5).
 */
const HabitSessionModal = dynamic(
  () => import("@/components/HabitSessionModal").then((m) => m.HabitSessionModal),
  { ssr: false },
);
import { colors } from "@/lib/design/colors";
import { hhmmMinutes } from "@/lib/helpers/dates";
import { shouldShowOnDate } from "@/lib/helpers/frequency";
import { getScheduledTimeForDate } from "@/lib/helpers/schedule";
import type { HabitForSchedule, HabitForStats, LogForStats, LogLookup } from "@/lib/helpers/types";
import type { ApiEnvelope } from "@/lib/api/envelope";
import { useToday } from "@/hooks/useToday";
import type { HabitDto, LogDto, TodayData } from "@/lib/schemas/api-today";

/*
 * Today view assembly per Task 3.9.
 *
 * Shape:
 *   - Filters via `shouldShowOnDate` (paused habits + tpw cap auto-handled).
 *   - Groups visible habits by their primary identity.
 *   - Sorts within each group by scheduled time (untimed last).
 *   - Renders one HabitRow per habit. Skip opens a FrictionModal; toggle and
 *     quantity mutations live inside HabitRow itself (TanStack Query hooks).
 *
 * Deliberately NOT rendered yet (deferred per docs/design/port-conventions
 * and the task split):
 *   - DueNowBanner — Task 3.10
 *   - SundayPromptCard / ActiveProtocolBanner / RoutineBeginCard /
 *     WitnessPresence — Task 3.11
 *   - Evening review CTA — Phase 6 (needs the Review model + endpoint)
 *
 * Those slots stay structurally absent until the data they need is in the
 * envelope; rendering empty placeholders would be speculative scaffolding.
 */

const SCHEDULED_TIME_NEVER = Number.MAX_SAFE_INTEGER;

function toScheduleHabit(habit: HabitDto): HabitForSchedule {
  return {
    scheduledTime: habit.scheduledTime,
    scheduledTimeByDay: habit.scheduledTimeByDay,
    frequency: habit.frequency,
  };
}

function toStatsHabit(habit: HabitDto): HabitForStats {
  return {
    id: habit.id,
    type: habit.type,
    target: habit.target,
    frequency: habit.frequency,
    pausedAt: habit.pausedAt ? new Date(habit.pausedAt) : null,
  };
}

function buildLookup(logs: LogDto[]): LogLookup {
  const map = new Map<string, LogForStats>();
  for (const l of logs) {
    map.set(`${l.habitId}_${l.dateKey}`, {
      completed: l.completed,
      quantity: l.quantity,
      frictionReason: l.frictionReason,
    });
  }
  return (habitId, dateKey) => map.get(`${habitId}_${dateKey}`);
}

export function TodayView({ initialData }: { initialData: ApiEnvelope<TodayData> | undefined }) {
  const { data: envelope } = useToday(initialData ? { initialData } : undefined);
  const router = useRouter();
  const searchParams = useSearchParams();
  const [skipModalHabit, setSkipModalHabit] = useState<HabitDto | null>(null);
  const [sessionModalHabit, setSessionModalHabit] = useState<HabitDto | null>(null);
  const [infoModalHabit, setInfoModalHabit] = useState<HabitDto | null>(null);

  // Round-trip from the Focus runner (task 7.7). When the runner
  // exits with returnTo=habit:<id>, it navigates here with
  // ?openHabit=<id>. We match that id against the loaded habits and
  // auto-open the session modal, then strip the query param so a
  // refresh doesn't re-fire. The ref gate prevents the replace() +
  // setSessionModalHabit() from triggering again if the effect
  // re-runs before the URL change flushes through useSearchParams.
  const openHabitId = searchParams?.get("openHabit") ?? null;
  const handledHabitIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!openHabitId || !envelope) return;
    if (handledHabitIdRef.current === openHabitId) return;
    handledHabitIdRef.current = openHabitId;
    const match = envelope.data.habits.find((h) => h.id === openHabitId);
    // Synchronizing with an external system (the browser URL) — the
    // rule is conservative about setState-in-effect but this is the
    // shape React's docs accept for URL-driven state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (match) setSessionModalHabit(match);
    router.replace("/today");
  }, [openHabitId, envelope, router]);

  if (!envelope) return null;

  const { habits, logs } = envelope.data;
  const tz = envelope.timezone;
  const todayKey = envelope.todayKey;
  const lookup = buildLookup(logs);
  const now = new Date();

  const visible = habits.filter((h) => shouldShowOnDate(toStatsHabit(h), lookup, now, tz));

  // Group by primary identity; identities[] is sorted primary-first by the
  // server (see toHabitDto), so identities[0] is the bucket.
  const buckets = new Map<string, { name: string; habits: HabitDto[] }>();
  for (const h of visible) {
    const primary = h.identities[0];
    if (!primary) continue;
    const bucket = buckets.get(primary.id) ?? { name: primary.name, habits: [] };
    bucket.habits.push(h);
    buckets.set(primary.id, bucket);
  }
  // Sort within each bucket by scheduled time (untimed → last).
  const sorted = [...buckets.entries()].map(([id, bucket]) => ({
    id,
    name: bucket.name,
    habits: [...bucket.habits].sort((a, b) => {
      const am = sortKey(a, now, tz);
      const bm = sortKey(b, now, tz);
      return am - bm;
    }),
  }));

  const lookupForHabit = (habitId: string): LogDto | null => {
    const log = logs.find((l) => l.habitId === habitId && l.dateKey === todayKey);
    return log ?? null;
  };

  return (
    <div className="fade-in">
      <ActiveProtocolBannerMount />
      {visible.length === 0 && habits.length > 0 && (
        <section
          style={{
            marginBottom: 56,
            padding: "48px 0",
            textAlign: "center",
            borderBottom: `1px solid ${colors.rule}`,
          }}
        >
          <div className="mono-label" style={{ color: colors.accentMuted, marginBottom: 12 }}>
            Nothing scheduled
          </div>
          <div
            className="serif"
            style={{
              fontSize: 24,
              fontStyle: "italic",
              color: colors.textMuted,
              fontWeight: 300,
            }}
          >
            Rest is part of the practice.
          </div>
        </section>
      )}

      {sorted.map((bucket) => (
        <section key={bucket.id} style={{ marginBottom: 56 }}>
          <div style={{ marginBottom: 20 }}>
            <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 4 }}>
              Becoming
            </div>
            <h2
              className="serif"
              style={{
                fontSize: 22,
                fontWeight: 400,
                margin: 0,
                fontStyle: "italic",
                color: colors.text,
              }}
            >
              {bucket.name}
            </h2>
          </div>
          {bucket.habits.map((habit) => (
            <HabitRow
              key={habit.id}
              habit={habit}
              log={lookupForHabit(habit.id)}
              onSkip={() => setSkipModalHabit(habit)}
              onSession={() => setSessionModalHabit(habit)}
              onHow={() => setInfoModalHabit(habit)}
            />
          ))}
        </section>
      ))}

      {skipModalHabit && (
        <FrictionModal habit={skipModalHabit} onClose={() => setSkipModalHabit(null)} />
      )}
      {sessionModalHabit && (
        <HabitSessionModal habit={sessionModalHabit} onClose={() => setSessionModalHabit(null)} />
      )}
      {infoModalHabit && (
        <HabitInfoModal habit={infoModalHabit} onClose={() => setInfoModalHabit(null)} />
      )}
    </div>
  );
}

function sortKey(habit: HabitDto, now: Date, tz: string): number {
  const t = getScheduledTimeForDate(toScheduleHabit(habit), now, tz);
  if (!t) return SCHEDULED_TIME_NEVER;
  const m = hhmmMinutes(t);
  return m < 0 ? SCHEDULED_TIME_NEVER : m;
}
