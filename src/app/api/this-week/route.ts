import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { toHabitDto, toLogDto } from "@/lib/api/today-data";
import { prisma } from "@/lib/db/prisma";
import { isDateKey, thisWeekKeyFor } from "@/lib/helpers/dates";
import type { HabitDto, LogDto } from "@/lib/schemas/api-today";
import { buildWeekSchedule, weekKeyToDateKeys } from "@/lib/helpers/weekSchedule";
import type { HabitForSchedule, HabitForStats } from "@/lib/helpers/types";

/*
 * GET /api/this-week?week=YYYY-MM-DD  (task 10.2)
 *
 * `week` (optional) is an ISO Monday. Omitted → current week in the
 * user's timezone. Malformed → falls through to current week rather
 * than 400 so a stale bookmark degrades gracefully.
 *
 * Response: { weekKey, days: [{ dateKey, isoDow, entries: [{ habit, time, log }] }] }
 * — `habit` + `log` match the DTOs Today uses so any downstream consumer
 * can reuse existing types.
 */

export const runtime = "nodejs";

type WeekResponseEntry = {
  habit: HabitDto;
  time: string | null;
  timeMinutes: number;
  log: LogDto | null;
};

export async function GET(req: Request) {
  const ctx = await requireAuthContext();
  if (!ctx) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  try {
    const url = new URL(req.url);
    const weekParam = url.searchParams.get("week");
    const weekKey = weekParam && isDateKey(weekParam) ? weekParam : thisWeekKeyFor(ctx.timezone);

    const dateKeys = weekKeyToDateKeys(weekKey);

    const [habitRows, logRows] = await Promise.all([
      prisma.habit.findMany({
        where: { userId: ctx.userId },
        include: {
          identities: {
            include: { identity: true },
            orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
          },
        },
      }),
      prisma.habitLog.findMany({
        where: {
          userId: ctx.userId,
          dateKey: { in: dateKeys },
        },
      }),
    ]);

    const habits: HabitDto[] = habitRows.map(toHabitDto);
    const logs: LogDto[] = logRows.map(toLogDto);

    // Lookup keyed by (habitId, dateKey) — same shape Today's client uses.
    const logMap = new Map<string, LogDto>();
    for (const l of logs) logMap.set(`${l.habitId}_${l.dateKey}`, l);
    const lookup = (habitId: string, dateKey: string) => logMap.get(`${habitId}_${dateKey}`);

    const habitView = habits as unknown as ReadonlyArray<
      HabitDto & HabitForSchedule & HabitForStats
    >;
    const schedule = buildWeekSchedule(weekKey, habitView, lookup, ctx.timezone);

    const days = schedule.map((day) => {
      const entries: WeekResponseEntry[] = day.habits.map((e) => ({
        habit: e.habit as unknown as HabitDto,
        time: e.time,
        timeMinutes: e.timeMinutes,
        log: logMap.get(`${e.habit.id}_${day.dateKey}`) ?? null,
      }));
      return { dateKey: day.dateKey, isoDow: day.isoDow, entries };
    });

    return NextResponse.json(buildEnvelope(ctx, { weekKey, days }));
  } catch (err) {
    Sentry.captureException(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
