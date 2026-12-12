import { addDays, format, parseISO } from "date-fns";
import { redirect } from "next/navigation";

import { ThisWeekClient } from "@/components/thisweek/ThisWeekClient";
import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { toHabitDto, toLogDto } from "@/lib/api/today-data";
import { prisma } from "@/lib/db/prisma";
import { isDateKey, thisWeekKeyFor } from "@/lib/helpers/dates";
import { buildWeekSchedule, weekKeyToDateKeys } from "@/lib/helpers/weekSchedule";
import type { HabitDto, LogDto } from "@/lib/schemas/api-today";
import type { HabitForSchedule, HabitForStats } from "@/lib/helpers/types";

/*
 * This Week (task 10.3 + 10.4). Server component — auth-gates, resolves
 * the requested week from `?week=YYYY-MM-DD` (defaulting to the current
 * week in the user's tz), server-side renders the schedule via
 * buildWeekSchedule, and hands the envelope to the client view as
 * initialData so there's no network round-trip on first paint.
 *
 * URL is the single source of truth for "which week" — the client nav
 * uses <Link> to push new `?week=` values, which re-renders this page.
 * TanStack Query rekeys on weekKey so moving weeks doesn't stomp a
 * prior week's data.
 *
 * Phase 6 parked the WeeklyEssaySection on this page as a temporary
 * mount. Phase 10 takes over full composition and keeps the essay
 * section visible only when we're viewing the current week — older
 * weeks get a "past week" view without the live-essay affordance.
 */

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ThisWeekPage({ searchParams }: PageProps) {
  const auth = await requireAuthContext();
  if (!auth) redirect("/signin");

  const search = await searchParams;
  const weekRaw = search.week;
  const weekParam = Array.isArray(weekRaw) ? weekRaw[0] : weekRaw;
  const currentWeekKey = thisWeekKeyFor(auth.timezone);
  const weekKey = weekParam && isDateKey(weekParam) ? weekParam : currentWeekKey;
  const previousWeekKey = shiftWeek(weekKey, -7);
  const nextWeekKey = shiftWeek(weekKey, 7);

  const dateKeys = weekKeyToDateKeys(weekKey);

  const [habitRows, logRows] = await Promise.all([
    prisma.habit.findMany({
      where: { userId: auth.userId },
      include: {
        identities: {
          include: { identity: true },
          orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
        },
      },
    }),
    prisma.habitLog.findMany({
      where: { userId: auth.userId, dateKey: { in: dateKeys } },
    }),
  ]);

  const habits: HabitDto[] = habitRows.map(toHabitDto);
  const logs: LogDto[] = logRows.map(toLogDto);

  const logMap = new Map<string, LogDto>();
  for (const l of logs) logMap.set(`${l.habitId}_${l.dateKey}`, l);
  const lookup = (habitId: string, dateKey: string) => logMap.get(`${habitId}_${dateKey}`);

  const habitView = habits as unknown as ReadonlyArray<HabitDto & HabitForSchedule & HabitForStats>;
  const schedule = buildWeekSchedule(weekKey, habitView, lookup, auth.timezone);

  const days = schedule.map((day) => ({
    dateKey: day.dateKey,
    isoDow: day.isoDow,
    entries: day.habits.map((e) => ({
      habit: e.habit as unknown as HabitDto,
      time: e.time,
      timeMinutes: e.timeMinutes,
      log: logMap.get(`${e.habit.id}_${day.dateKey}`) ?? null,
    })),
  }));

  const envelope = buildEnvelope(auth, { weekKey, days });
  // Force the envelope's weekKey to reflect the REQUESTED week so a
  // client rendering a past week doesn't mis-key its query.
  const initialData = { ...envelope, weekKey };

  return (
    <section className="mx-auto max-w-2xl py-12">
      <ThisWeekClient
        weekKey={weekKey}
        previousWeekKey={previousWeekKey}
        nextWeekKey={nextWeekKey}
        currentWeekKey={currentWeekKey}
        initialData={initialData}
      />
    </section>
  );
}

function shiftWeek(weekKey: string, days: number): string {
  const monday = parseISO(`${weekKey}T00:00:00`);
  return format(addDays(monday, days), "yyyy-MM-dd");
}
