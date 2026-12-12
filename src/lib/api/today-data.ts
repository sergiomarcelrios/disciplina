import type { Prisma } from "@/generated/prisma/client";
import type { Frequency } from "@/lib/schemas/habit";
import {
  todayDataSchema,
  type HabitDto,
  type LogDto,
  type TodayData,
} from "@/lib/schemas/api-today";
import { prisma } from "@/lib/db/prisma";
import { weekDateKeys } from "@/lib/helpers/dates";
import type { AuthContext } from "./server";

/*
 * GET /api/today implementation.
 *
 * Fetches every habit owned by the user (paused or active) plus every log
 * in the ISO week containing `now`, maps to wire-shape DTOs, and parses the
 * composed payload through `todayDataSchema` as a final drift catch.
 *
 * Client filters paused habits and cap-checks `times_per_week` via
 * `shouldShowOnDate`. Pushing those decisions server-side would couple this
 * endpoint to the Today view and prevent the Becoming tab (Phase 5) from
 * reusing the same shape.
 */

type HabitRow = Prisma.HabitGetPayload<{
  include: { identities: { include: { identity: true } } };
}>;

type LogRow = Prisma.HabitLogGetPayload<object>;

export function toHabitDto(h: HabitRow): HabitDto {
  return {
    id: h.id,
    name: h.name,
    type: h.type,
    unit: h.unit,
    target: h.target,
    // `frequency` + `scheduledTimeByDay` are stored as Prisma.JsonValue; we
    // let `todayDataSchema.parse` at the call site enforce their shape so
    // the runtime failure mode is a clear Zod error, not a silent bad-cast.
    frequency: h.frequency as unknown as Frequency,
    scheduledTime: h.scheduledTime,
    scheduledTimeByDay: h.scheduledTimeByDay as Record<string, string> | null,
    durationMinutes: h.durationMinutes,
    pausedAt: h.pausedAt?.toISOString() ?? null,
    identities: [...h.identities]
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
      .map((hi) => ({
        id: hi.identity.id,
        name: hi.identity.name,
        isPrimary: hi.isPrimary,
      })),
    why: h.why,
    howToStart: h.howToStart,
    keepGoing: h.keepGoing,
    sessionPlan: h.sessionPlan,
  };
}

export function toLogDto(l: LogRow): LogDto {
  return {
    id: l.id,
    habitId: l.habitId,
    dateKey: l.dateKey,
    ts: l.ts.toISOString(),
    completed: l.completed,
    quantity: l.quantity,
    frictionReason: l.frictionReason,
  };
}

export async function getTodayData(ctx: AuthContext, now: Date = new Date()): Promise<TodayData> {
  const windowDateKeys = weekDateKeys(now, ctx.timezone);

  const [habits, logs] = await Promise.all([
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

  return todayDataSchema.parse({
    habits: habits.map(toHabitDto),
    logs: logs.map(toLogDto),
  });
}
