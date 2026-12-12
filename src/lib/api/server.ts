import "server-only";

import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import { dateKeyFor, weekKeyFor } from "@/lib/helpers/dates";
import type { ApiEnvelope } from "./envelope";

/*
 * Server-only API helpers. Marked with `server-only` so any accidental
 * import from a client component fails loudly at build time.
 *
 * Every Route Handler starts with `requireAuthContext()` per
 * docs/design/rsc-posture.md §"Route Handler posture" — auth check first.
 */

const FALLBACK_TIMEZONE = "America/Los_Angeles";

export type AuthContext = {
  userId: string;
  timezone: string;
};

export async function requireAuthContext(): Promise<AuthContext | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { timezone: true },
  });
  return { userId, timezone: row?.timezone ?? FALLBACK_TIMEZONE };
}

export function buildEnvelope<T>(ctx: Pick<AuthContext, "timezone">, data: T): ApiEnvelope<T> {
  const now = new Date();
  return {
    generatedAt: now.toISOString(),
    todayKey: dateKeyFor(now, ctx.timezone),
    weekKey: weekKeyFor(now, ctx.timezone),
    timezone: ctx.timezone,
    data,
  };
}
