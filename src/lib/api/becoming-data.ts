import { format, parseISO, addDays } from "date-fns";

import { prisma } from "@/lib/db/prisma";
import { dateKeyFor } from "@/lib/helpers/dates";
import { becomingDataSchema, type BecomingData } from "@/lib/schemas/api-becoming";
import { toHabitDto, toLogDto } from "./today-data";
import type { AuthContext } from "./server";

/*
 * GET /api/becoming implementation.
 *
 * Returns ALL of the user's identities (including ones with no habits),
 * ALL their habits, and the last `LOG_WINDOW_DAYS` worth of logs. The
 * client groups habits by primary identity, computes per-habit consistency
 * via the existing `consistency` helper, and renders.
 *
 * Why 30 days: matches the TASKS spec for Becoming's consistency pill and
 * the `c30` in `claude/context.ts` so server-side AI prompts and the UI
 * agree on what "consistency" means.
 *
 * Pagination not yet warranted: a power user with 50 habits × 30 days =
 * 1500 logs ≈ 150 KB of JSON. The day we cross 200 habits we revisit.
 */

export const LOG_WINDOW_DAYS = 30;

const DATE_KEY_FMT = "yyyy-MM-dd";

/**
 * The last `LOG_WINDOW_DAYS` dateKeys (oldest → newest) anchored at `now`
 * in the user's TZ. Same shape `weekDateKeys` produces for /api/today, so
 * the prisma `dateKey: { in: ... }` filter pattern is identical.
 */
export function logWindowDateKeys(now: Date, tz: string): string[] {
  const todayKey = dateKeyFor(now, tz);
  const todayMidnight = parseISO(`${todayKey}T00:00:00`);
  return Array.from({ length: LOG_WINDOW_DAYS }, (_, i) =>
    format(addDays(todayMidnight, -(LOG_WINDOW_DAYS - 1 - i)), DATE_KEY_FMT),
  );
}

export async function getBecomingData(
  ctx: AuthContext,
  now: Date = new Date(),
): Promise<BecomingData> {
  const windowDateKeys = logWindowDateKeys(now, ctx.timezone);

  const [identities, habits, logs] = await Promise.all([
    prisma.identity.findMany({
      where: { userId: ctx.userId },
      select: { id: true, name: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.habit.findMany({
      where: { userId: ctx.userId },
      include: { identities: { include: { identity: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.habitLog.findMany({
      where: { userId: ctx.userId, dateKey: { in: windowDateKeys } },
      orderBy: [{ dateKey: "asc" }, { ts: "asc" }],
    }),
  ]);

  return becomingDataSchema.parse({
    identities,
    habits: habits.map(toHabitDto),
    logs: logs.map(toLogDto),
  });
}
