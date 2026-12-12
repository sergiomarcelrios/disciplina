import { NextResponse } from "next/server";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";
import { dailyReviewSaveSchema } from "@/lib/schemas/api-reviews";

/*
 * POST /api/reviews/daily (task 6.10)
 *
 * Upserts a DailyReview row keyed by (userId, dateKey). Same endpoint
 * handles both first save and edit-after-save — the unique constraint
 * + Prisma's `upsert` collapse the two paths.
 *
 * Empty fields are stored as null rather than empty strings so the
 * "did you fill anything in" semantics surface cleanly in queries.
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const input = dailyReviewSaveSchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  const norm = (v: string | null | undefined) =>
    typeof v === "string" && v.trim().length > 0 ? v.trim() : null;

  const now = new Date();
  const review = await prisma.dailyReview.upsert({
    where: {
      userId_dateKey: { userId: auth.userId, dateKey: input.data.dateKey },
    },
    create: {
      userId: auth.userId,
      dateKey: input.data.dateKey,
      ts: now,
      didWell: norm(input.data.didWell),
      fellShort: norm(input.data.fellShort),
      tomorrow: norm(input.data.tomorrow),
    },
    update: {
      ts: now,
      didWell: norm(input.data.didWell),
      fellShort: norm(input.data.fellShort),
      tomorrow: norm(input.data.tomorrow),
    },
    select: {
      id: true,
      dateKey: true,
      ts: true,
      didWell: true,
      fellShort: true,
      tomorrow: true,
    },
  });

  return NextResponse.json(
    buildEnvelope(auth, {
      review: {
        id: review.id,
        dateKey: review.dateKey,
        ts: review.ts.toISOString(),
        didWell: review.didWell,
        fellShort: review.fellShort,
        tomorrow: review.tomorrow,
      },
    }),
  );
}
