/*
 * Disciplina seed — deterministic test user + 5 habits covering every cadence.
 *
 * Idempotent: run `pnpm seed` any number of times against any Neon branch
 * (dev / preview / prod) and the end state is identical. Scoped to the test
 * user at `SEED_EMAIL`; no other rows are touched.
 *
 * Strategy: delete the test user (cascades to all their owned rows per
 * `onDelete: Cascade`), then recreate. Simpler and safer than partial upserts,
 * which would drift if schema evolves or a relation gets added.
 *
 * Covers (per TASKS.md §3.3):
 *   - 2 identities
 *   - 5 habits: daily, weekdays, custom_days, times_per_week, paused
 *   - 2 with scheduledTime
 *   - 1 with scheduledTimeByDay (per-day overrides)
 *   - 1 quantitative
 */
import dotenv from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

// Load env the same way prisma.config.ts does (Prisma CLI doesn't auto-load).
dotenv.config({ path: ".env.local", override: true });
dotenv.config({ path: ".env" });

// Override via `SEED_EMAIL=you@example.com pnpm seed` for local smoke against a
// Resend-deliverable address (sandbox only delivers to the account owner).
// Default is a synthetic address that won't receive mail — appropriate for CI /
// preview DBs where we never exercise the real signin flow.
const SEED_EMAIL = process.env["SEED_EMAIL"] ?? "test@disciplina.local";

async function main() {
  const connectionString = process.env["DATABASE_URL"];
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set — cannot seed.");
  }

  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    // Idempotent: drop the test user (cascades all their data) then recreate.
    await prisma.user.deleteMany({ where: { email: SEED_EMAIL } });

    const user = await prisma.user.create({
      data: {
        email: SEED_EMAIL,
        emailVerified: new Date(),
        timezone: "America/Los_Angeles",
        profile: {
          create: {
            name: "Test User",
            narrative: "The person who tests the system before real humans get near it.",
            coachingTone: "balanced",
            commitmentHorizon: "month",
            completedAt: new Date(),
          },
        },
      },
    });

    const [movement, student] = await Promise.all([
      prisma.identity.create({
        data: { userId: user.id, name: "The person who moves" },
      }),
      prisma.identity.create({
        data: { userId: user.id, name: "The student" },
      }),
    ]);

    // 1. Daily, boolean, with scheduledTime.
    await prisma.habit.create({
      data: {
        userId: user.id,
        name: "Morning walk",
        type: "boolean",
        frequency: { type: "daily" },
        scheduledTime: "07:00",
        durationMinutes: 30,
        why: "Sun on skin before screens.",
        howToStart: "Shoes by the door. Step outside before making coffee.",
        identities: { create: [{ identityId: movement.id, isPrimary: true }] },
      },
    });

    // 2. Weekdays, boolean, with scheduledTime.
    await prisma.habit.create({
      data: {
        userId: user.id,
        name: "Focused reading",
        type: "boolean",
        frequency: { type: "weekdays" },
        scheduledTime: "21:00",
        durationMinutes: 45,
        why: "Finish the book instead of starting a new show.",
        identities: { create: [{ identityId: student.id, isPrimary: true }] },
      },
    });

    // 3. Custom_days (Sun only), boolean, no scheduledTime.
    await prisma.habit.create({
      data: {
        userId: user.id,
        name: "Weekly long session",
        type: "boolean",
        frequency: { type: "custom_days", daysOfWeek: [7] }, // ISO Sun
        why: "One deep block the world rarely interrupts.",
        identities: { create: [{ identityId: student.id, isPrimary: true }] },
      },
    });

    // 4. Times_per_week, quantitative, with scheduledTimeByDay.
    await prisma.habit.create({
      data: {
        userId: user.id,
        name: "Lift weights",
        type: "quantitative",
        unit: "minutes",
        target: 45,
        frequency: { type: "times_per_week", timesPerWeek: 3 },
        scheduledTimeByDay: { "1": "17:00", "3": "17:00", "5": "17:00" },
        durationMinutes: 45,
        why: "Keep the hardware through the decades.",
        identities: { create: [{ identityId: movement.id, isPrimary: true }] },
      },
    });

    // 5. Paused, daily, boolean, with scheduledTime.
    await prisma.habit.create({
      data: {
        userId: user.id,
        name: "Meditate",
        type: "boolean",
        frequency: { type: "daily" },
        scheduledTime: "22:00",
        durationMinutes: 10,
        pausedAt: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000),
        why: "Paused while travelling; will resume.",
        identities: { create: [{ identityId: student.id, isPrimary: true }] },
      },
    });

    // Light sanity check — surfaces CHECK-constraint violations before you hit
    // the app UI and waste a debugging half-hour.
    const habitCount = await prisma.habit.count({ where: { userId: user.id } });
    if (habitCount !== 5) {
      throw new Error(`expected 5 habits, got ${habitCount}`);
    }

    console.log(
      `✓ seeded user ${SEED_EMAIL} (id=${user.id}) with 2 identities and ${habitCount} habits`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
