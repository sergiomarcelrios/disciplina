import { NextResponse } from "next/server";

import { Prisma } from "@/generated/prisma/client";
import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";
import {
  synthesizedProfileSchema,
  type SynthesizedHabit,
} from "@/lib/prompts/onboarding-synthesis";

/*
 * POST /api/onboarding/commit (task 5.13)
 *
 * Persists the user's reviewed-and-edited synthesized profile in a
 * single transaction:
 *
 *   1. Update UserProfile (name, narrative, coaching*, horizon,
 *      completedAt=now) — also clears `skipped` if it was set.
 *   2. Create N Identity rows.
 *   3. Create M Habit rows + their HabitIdentity join rows.
 *
 * All-or-nothing. If any step throws, the entire transaction rolls
 * back and the user can retry from the review surface — no partial
 * profile, no orphaned identities, no broken habits.
 *
 * Body shape: the synthesized profile after the user's edits. We
 * re-validate via `synthesizedProfileSchema` (the same schema the
 * synthesis route uses on tool output) so the wire contract and the
 * persistence shape stay locked together.
 */

export const runtime = "nodejs";

function buildHabitDataForIdentity(
  userId: string,
  identityId: string,
  habit: SynthesizedHabit,
): Prisma.HabitCreateInput {
  return {
    user: { connect: { id: userId } },
    name: habit.name,
    type: habit.type,
    unit: habit.unit ?? null,
    target: habit.target ?? null,
    // Synthesized habits are always assumed daily/weekdays/etc shapes
    // produced by the tool — already validated against frequencySchema
    // upstream. Cast through InputJsonValue for Prisma's JSON column.
    frequency: habit.frequency as unknown as Prisma.InputJsonValue,
    why: habit.why,
    howToStart: habit.howToStart,
    keepGoing: habit.keepGoing,
    durationMinutes: habit.durationMinutes ?? null,
    // The tool doesn't suggest scheduledTime — user can set it later
    // from EditHabitModal. JsonNull (not plain null) for nullable JSON.
    scheduledTimeByDay: Prisma.JsonNull,
    identities: {
      create: [{ identityId, isPrimary: true }],
    },
  };
}

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const input = synthesizedProfileSchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  const profile = input.data;
  const now = new Date();

  try {
    const result = await prisma.$transaction(async (tx) => {
      // 1. Upsert UserProfile with the reviewed values + mark complete.
      await tx.userProfile.upsert({
        where: { userId: auth.userId },
        create: {
          userId: auth.userId,
          name: profile.name,
          narrative: profile.narrative,
          coachingTone: profile.coachingTone,
          coachingNote: profile.coachingNote,
          commitmentHorizon: profile.commitmentHorizon,
          startedAt: now,
          completedAt: now,
          skipped: false,
        },
        update: {
          name: profile.name,
          narrative: profile.narrative,
          coachingTone: profile.coachingTone,
          coachingNote: profile.coachingNote,
          commitmentHorizon: profile.commitmentHorizon,
          completedAt: now,
          skipped: false,
        },
      });

      // 2. Create identities sequentially so we can capture each id
      //    for the habits-of-this-identity step. Sequential is fine
      //    here — at most 4 identities per the schema.
      const createdIdentities: { id: string; habits: SynthesizedHabit[] }[] = [];
      for (const idn of profile.identities) {
        const created = await tx.identity.create({
          data: { userId: auth.userId, name: idn.name },
          select: { id: true },
        });
        createdIdentities.push({ id: created.id, habits: idn.habits });
      }

      // 3. Create habits + their HabitIdentity join rows. Habits are
      //    primary-attached to the identity they were synthesized
      //    under (each habit can only belong to one identity in the
      //    onboarding flow; the user can multi-attach later via
      //    EditHabitModal).
      let habitCount = 0;
      for (const { id: identityId, habits } of createdIdentities) {
        for (const habit of habits) {
          await tx.habit.create({
            data: buildHabitDataForIdentity(auth.userId, identityId, habit),
          });
          habitCount++;
        }
      }

      return {
        identityCount: createdIdentities.length,
        habitCount,
      };
    });

    return NextResponse.json(buildEnvelope(auth, { committed: true, ...result }));
  } catch (err) {
    console.warn("[onboarding-commit] transaction failed", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
