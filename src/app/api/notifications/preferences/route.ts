import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";

/*
 * GET + PATCH /api/notifications/preferences (Phase 8.9).
 *
 * GET returns the user's NotificationPreferences row, defaulting a
 * missing row to `{enabled:true, quietHoursStart:null, quietHoursEnd:null,
 * perHabitOptOut:[]}` so the client doesn't have to distinguish
 * "never set" from "explicitly default". PATCH upserts with partial
 * fields.
 *
 * Quiet-hours validation: empty string → null (so the UI can clear
 * fields with an empty input); any non-empty value must match HH:MM.
 */

export const runtime = "nodejs";

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const patchSchema = z.object({
  enabled: z.boolean().optional(),
  quietHoursStart: z
    .string()
    .transform((v) => (v.trim() === "" ? null : v))
    .nullable()
    .refine((v) => v == null || HHMM_RE.test(v), {
      message: "quietHoursStart must be HH:MM",
    })
    .optional(),
  quietHoursEnd: z
    .string()
    .transform((v) => (v.trim() === "" ? null : v))
    .nullable()
    .refine((v) => v == null || HHMM_RE.test(v), {
      message: "quietHoursEnd must be HH:MM",
    })
    .optional(),
  perHabitOptOut: z.array(z.string().min(1).max(64)).max(200).optional(),
});

export interface NotificationPreferencesDto {
  enabled: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  perHabitOptOut: string[];
}

function shape(
  row: {
    enabled: boolean;
    quietHoursStart: string | null;
    quietHoursEnd: string | null;
    perHabitOptOut: string[];
  } | null,
): NotificationPreferencesDto {
  return (
    row ?? {
      enabled: true,
      quietHoursStart: null,
      quietHoursEnd: null,
      perHabitOptOut: [],
    }
  );
}

export async function GET() {
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const row = await prisma.notificationPreferences.findUnique({
    where: { userId: auth.userId },
    select: {
      enabled: true,
      quietHoursStart: true,
      quietHoursEnd: true,
      perHabitOptOut: true,
    },
  });
  return NextResponse.json(buildEnvelope(auth, { preferences: shape(row) }));
}

export async function PATCH(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const input = patchSchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  const row = await prisma.notificationPreferences.upsert({
    where: { userId: auth.userId },
    create: {
      userId: auth.userId,
      enabled: input.data.enabled ?? true,
      quietHoursStart: input.data.quietHoursStart ?? null,
      quietHoursEnd: input.data.quietHoursEnd ?? null,
      perHabitOptOut: input.data.perHabitOptOut ?? [],
    },
    update: {
      ...(input.data.enabled !== undefined ? { enabled: input.data.enabled } : {}),
      ...(input.data.quietHoursStart !== undefined
        ? { quietHoursStart: input.data.quietHoursStart }
        : {}),
      ...(input.data.quietHoursEnd !== undefined
        ? { quietHoursEnd: input.data.quietHoursEnd }
        : {}),
      ...(input.data.perHabitOptOut !== undefined
        ? { perHabitOptOut: input.data.perHabitOptOut }
        : {}),
    },
    select: {
      enabled: true,
      quietHoursStart: true,
      quietHoursEnd: true,
      perHabitOptOut: true,
    },
  });

  return NextResponse.json(buildEnvelope(auth, { preferences: shape(row) }));
}
