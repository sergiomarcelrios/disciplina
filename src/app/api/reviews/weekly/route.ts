import { NextResponse } from "next/server";

import { Prisma } from "@/generated/prisma/client";
import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";
import { weeklyReviewSaveSchema } from "@/lib/schemas/api-reviews";

/*
 * POST /api/reviews/weekly (task 6.10)
 *
 * Upserts a WeeklyReview row keyed by (userId, weekKey). Answers are
 * keyed by the WEEKLY_PROMPTS strings (verified by the schema's
 * refine).
 *
 * The Json column is overwritten wholesale on each save — partial
 * patches don't make sense at this granularity (you'd just be
 * filling in another prompt). The modal sends the full answers map
 * after edit.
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
  const input = weeklyReviewSaveSchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  // Trim whitespace + drop any prompt key that's empty after trim, so
  // the persisted answers map only contains real responses.
  const cleaned: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.data.answers)) {
    const trimmed = v.trim();
    if (trimmed.length > 0) cleaned[k] = trimmed;
  }

  const now = new Date();
  const review = await prisma.weeklyReview.upsert({
    where: {
      userId_weekKey: { userId: auth.userId, weekKey: input.data.weekKey },
    },
    create: {
      userId: auth.userId,
      weekKey: input.data.weekKey,
      ts: now,
      answers: cleaned as unknown as Prisma.InputJsonValue,
    },
    update: {
      ts: now,
      answers: cleaned as unknown as Prisma.InputJsonValue,
    },
    select: { id: true, weekKey: true, ts: true, answers: true },
  });

  return NextResponse.json(
    buildEnvelope(auth, {
      review: {
        id: review.id,
        weekKey: review.weekKey,
        ts: review.ts.toISOString(),
        answers: review.answers as Record<string, string>,
      },
    }),
  );
}
