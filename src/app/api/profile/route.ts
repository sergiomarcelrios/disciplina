import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";

/*
 * PATCH /api/profile (task 6.15 supporting edit flow)
 *
 * Updates the profile fields the coach + essay + synthesis read from
 * (name, narrative, coachingTone, coachingNote, commitmentHorizon).
 * Identities and habits are managed by their own endpoints — this
 * route never touches them.
 *
 * Contract matches ProfileEditModal's `ProfileEditValues` shape plus
 * a `name` that's allowed to be empty (skipped/migrated users may not
 * have named themselves yet). Zod caps the string lengths at the same
 * limits the onboarding synthesis tool enforces, so the DB sees a
 * single bound regardless of which path wrote the row.
 */

const bodySchema = z.object({
  name: z.string().max(80).optional(),
  narrative: z.string().max(2000).optional(),
  coachingTone: z.enum(["gentle", "balanced", "direct"]).optional(),
  coachingNote: z.string().max(500).optional(),
  commitmentHorizon: z.enum(["week", "month", "year", "decade", "unclear"]).optional(),
});

export async function PATCH(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const input = bodySchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  // Normalize empty strings to null where the DB column is nullable so
  // "cleared" reads as null in the coach prompt, not as an empty
  // paragraph. Tone + horizon are enums (no empty option).
  const updates = {
    name: input.data.name != null ? input.data.name.trim() || null : undefined,
    narrative: input.data.narrative != null ? input.data.narrative.trim() || null : undefined,
    coachingTone: input.data.coachingTone,
    coachingNote:
      input.data.coachingNote != null ? input.data.coachingNote.trim() || null : undefined,
    commitmentHorizon: input.data.commitmentHorizon,
  };

  // The profile row always exists for a signed-in user (created during
  // onboarding commit). Use update rather than upsert so a missing row
  // surfaces as a 404 rather than silently resurrecting.
  try {
    const row = await prisma.userProfile.update({
      where: { userId: auth.userId },
      data: updates,
      select: {
        name: true,
        narrative: true,
        coachingTone: true,
        coachingNote: true,
        commitmentHorizon: true,
        completedAt: true,
        skipped: true,
      },
    });
    return NextResponse.json(
      buildEnvelope(auth, {
        profile: {
          name: row.name,
          narrative: row.narrative,
          coachingTone: row.coachingTone,
          coachingNote: row.coachingNote,
          commitmentHorizon: row.commitmentHorizon,
          completedAt: row.completedAt?.toISOString() ?? null,
          skipped: row.skipped,
        },
      }),
    );
  } catch (err) {
    // Prisma P2025 = "Record to update not found" — signals a pre-
    // onboarding user trying to edit before shape exists.
    const code = (err as { code?: string }).code;
    if (code === "P2025") {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    console.warn("[profile PATCH] failed", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
