import { NextResponse } from "next/server";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";

/*
 * POST /api/onboarding/skip
 *
 * Marks the user's profile as skipped + completedAt=now so the
 * onboarding middleware gate (5.14) lets them past. Idempotent:
 * upserting with the same flags on an already-skipped profile is
 * a no-op.
 *
 * No body — the action is purely a flag flip on the current user.
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const now = new Date();
  await prisma.userProfile.upsert({
    where: { userId: auth.userId },
    create: {
      userId: auth.userId,
      skipped: true,
      startedAt: now,
      completedAt: now,
    },
    update: {
      skipped: true,
      completedAt: now,
    },
  });

  return NextResponse.json(buildEnvelope(auth, { skipped: true }));
}
