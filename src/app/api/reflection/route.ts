import { NextResponse } from "next/server";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { getReflectionData } from "@/lib/api/reflection-data";

export type {
  ReflectionPayload,
  ReflectionProfileDto,
  ReflectionWeeklyReviewDto,
  ReflectionWeeklyEssayDto,
} from "@/lib/api/reflection-data";

/*
 * GET /api/reflection — thin route around getReflectionData.
 *
 * The composition logic lives in `src/lib/api/reflection-data.ts` so
 * the Reflection page's SSR prefetch hits the same path. Keeping the
 * route handler minimal is the pattern `getBecomingData` + /api/becoming
 * established — route owns auth + CSRF + envelope; helper owns the
 * Prisma composition.
 */

export async function GET() {
  const ctx = await requireAuthContext();
  if (!ctx) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const payload = await getReflectionData(ctx);
  return NextResponse.json(buildEnvelope(ctx, payload));
}
