import { Prisma } from "@/generated/prisma/client";
import { WITNESS_PRESETS, type WitnessPreset, type WitnessPresetId } from "@/lib/constants/witness";
import { consistency } from "@/lib/helpers/consistency";
import { thisWeekKeyFor, todayKeyFor } from "@/lib/helpers/dates";
import type { Frequency } from "@/lib/schemas/habit";
import { projectConnectedUserToView } from "@/lib/witness/view-projector";
import { publishToUser } from "@/lib/witness/stream";
import { prisma } from "./prisma";

/*
 * Witness + Nudge persistence (task 9.7).
 *
 * Mock-only in this phase: every Witness row carries a `presetId` and
 * a snapshot of the preset's data in the `mock` JSON column. When
 * phase 11e introduces a real human witness, that flow will populate
 * `connectedUserId` instead and leave `mock` null — the schema
 * already supports the XOR via the (presetId | connectedUserId) pair.
 *
 * The privacy boundary (`witnessView`) projects the four allowed
 * fields from whichever source backs the witness. For the mock we
 * project from the preset directly; the shape is identical to what a
 * real-witness view will return.
 */

export interface WitnessView {
  identities: string[];
  consistency7d: number;
  reviewedToday: boolean;
  lastWeeklyReviewExists: boolean;
}

export interface WitnessRow {
  id: string;
  presetId: WitnessPresetId | null;
  connectedUserId: string | null;
  name: string;
  handle: string;
  connectedAt: string;
  lastSeenAt: string;
  /** Preset-only surface used by UI for flavor. NEVER returned by /view. */
  currentSignal: string | null;
}

export interface NudgeRow {
  id: string;
  direction: "to_them" | "from_them";
  text: string;
  ts: string;
}

type MockShape = {
  currentSignal?: string;
  voicePool?: string[];
};

function toRow(row: {
  id: string;
  presetId: string | null;
  connectedUserId: string | null;
  name: string;
  handle: string;
  connectedAt: Date;
  lastSeenAt: Date;
  mock: Prisma.JsonValue | null;
}): WitnessRow {
  const mock = (row.mock ?? null) as MockShape | null;
  return {
    id: row.id,
    presetId: (row.presetId as WitnessPresetId | null) ?? null,
    connectedUserId: row.connectedUserId,
    name: row.name,
    handle: row.handle,
    connectedAt: row.connectedAt.toISOString(),
    lastSeenAt: row.lastSeenAt.toISOString(),
    currentSignal: mock?.currentSignal ?? null,
  };
}

export async function getWitness(userId: string): Promise<WitnessRow | null> {
  const row = await prisma.witness.findUnique({ where: { userId } });
  return row ? toRow(row) : null;
}

/**
 * Project a preset (or a future real-user row) down to the EXACTLY-four
 * privacy-safe fields. Keep this function tiny and free of
 * conditionals that could accidentally leak — easier to audit.
 */
export function projectPresetToView(preset: WitnessPreset): WitnessView {
  return {
    identities: [...preset.identities],
    consistency7d: preset.consistency7d,
    reviewedToday: preset.reviewedToday,
    lastWeeklyReviewExists: preset.lastWeeklyReviewExists,
  };
}

export async function getWitnessView(userId: string): Promise<WitnessView | null> {
  const row = await prisma.witness.findUnique({ where: { userId } });
  if (!row) return null;
  if (row.presetId) {
    const preset = WITNESS_PRESETS.find((p) => p.id === row.presetId);
    if (!preset) return null;
    return projectPresetToView(preset);
  }
  if (row.connectedUserId) {
    return getConnectedUserView(row.connectedUserId);
  }
  return null;
}

/**
 * Real-user witness projection (task 11e.3). Queries ONLY the narrow
 * slice of the connected user's state the witness is allowed to see —
 * identity names, per-habit 7-day consistency signals, today's
 * DailyReview existence, this week's WeeklyReview existence — and
 * projects it down to the four-field view via a pure helper.
 *
 * The privacy boundary here is the QUERY itself: every `select`
 * below is the enumeration of fields we're allowed to read. Adding
 * a field is a deliberate, reviewable diff. Downstream code never
 * sees habit content, log text, profile strings, bloodwork, health
 * metrics, or any free-text the connected user wrote.
 */
async function getConnectedUserView(connectedUserId: string): Promise<WitnessView | null> {
  const user = await prisma.user.findUnique({
    where: { id: connectedUserId },
    select: { id: true, timezone: true },
  });
  if (!user) return null;

  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const todayKey = todayKeyFor(user.timezone);
  const weekKey = thisWeekKeyFor(user.timezone);

  // Every `select` below is the enumeration of what the witness is
  // allowed to read from this user. Adding a field to any of these is
  // a deliberate, reviewable diff. No habit content (name, why, how),
  // no free-text log reasons, no profile strings, no health data.
  const [identities, habits, logs, todayReview, weeklyReview] = await Promise.all([
    prisma.identity.findMany({
      where: { userId: connectedUserId },
      select: { name: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.habit.findMany({
      where: { userId: connectedUserId, pausedAt: null },
      select: {
        id: true,
        type: true,
        target: true,
        frequency: true,
        pausedAt: true,
      },
    }),
    prisma.habitLog.findMany({
      where: { userId: connectedUserId, ts: { gte: sevenDaysAgo } },
      select: {
        habitId: true,
        dateKey: true,
        completed: true,
        quantity: true,
      },
    }),
    prisma.dailyReview.findFirst({
      where: { userId: connectedUserId, dateKey: todayKey },
      select: { id: true },
    }),
    prisma.weeklyReview.findFirst({
      where: { userId: connectedUserId, weekKey },
      select: { id: true },
    }),
  ]);

  // consistency() reads completed + quantity for its math; the LogLookup
  // type requires frictionReason to be present, so we stub it to null
  // on the way out rather than selecting the column. The witness path
  // must never even LOAD free-text a user wrote.
  const logLookup = (habitId: string, dateKey: string) => {
    const l = logs.find((x) => x.habitId === habitId && x.dateKey === dateKey);
    if (!l) return undefined;
    return {
      habitId: l.habitId,
      dateKey: l.dateKey,
      completed: l.completed,
      quantity: l.quantity,
      frictionReason: null as string | null,
    };
  };

  const pcts = habits.map(
    (h) =>
      consistency(
        {
          id: h.id,
          type: h.type as "boolean" | "quantitative",
          target: h.target,
          frequency: h.frequency as unknown as Frequency,
          pausedAt: h.pausedAt,
        },
        logLookup,
        7,
        user.timezone,
        now,
      ).pct,
  );

  return projectConnectedUserToView({
    identityNames: identities.map((i) => i.name),
    habitConsistency7dPcts: pcts,
    reviewedToday: todayReview != null,
    lastWeeklyReviewExists: weeklyReview != null,
  });
}

export async function connectMockWitness(
  userId: string,
  presetId: WitnessPresetId,
): Promise<WitnessRow> {
  const preset = WITNESS_PRESETS.find((p) => p.id === presetId);
  if (!preset) throw new Error("not_found");
  const now = new Date();
  const mock = {
    currentSignal: preset.currentSignal,
    voicePool: [...preset.voicePool],
  };
  const row = await prisma.witness.upsert({
    where: { userId },
    update: {
      presetId,
      connectedUserId: null,
      name: preset.name,
      handle: preset.handle,
      connectedAt: now,
      lastSeenAt: now,
      mock: mock as unknown as Prisma.InputJsonValue,
    },
    create: {
      userId,
      presetId,
      connectedUserId: null,
      name: preset.name,
      handle: preset.handle,
      connectedAt: now,
      lastSeenAt: now,
      mock: mock as unknown as Prisma.InputJsonValue,
    },
  });
  // Greeting nudge so the first connection has texture.
  await prisma.nudge.create({
    data: {
      witnessId: row.id,
      direction: "from_them",
      text: preset.voicePool[0] ?? "Here.",
      ts: now,
    },
  });
  return toRow(row);
}

export async function disconnectWitness(userId: string): Promise<void> {
  // Cascade deletes Nudges via onDelete: Cascade.
  await prisma.witness.deleteMany({ where: { userId } });
}

export async function sendNudge(userId: string, text: string): Promise<NudgeRow[]> {
  const witness = await prisma.witness.findUnique({ where: { userId } });
  if (!witness) throw new Error("not_found");
  const now = new Date();
  // User's outbound nudge.
  await prisma.nudge.create({
    data: {
      witnessId: witness.id,
      direction: "to_them",
      text: text.trim().slice(0, 280),
      ts: now,
    },
  });

  if (witness.connectedUserId) {
    // Real-witness path: write a mirrored inbound nudge on the
    // partner's Witness row AND publish an SSE event to their channel
    // so their client refetches and surfaces the nudge immediately.
    const partner = await prisma.witness.findUnique({
      where: { userId: witness.connectedUserId },
    });
    if (partner) {
      await prisma.nudge.create({
        data: {
          witnessId: partner.id,
          direction: "from_them",
          text: text.trim().slice(0, 280),
          ts: now,
        },
      });
    }
    // Publish unconditionally even if the partner row is missing —
    // their client handles the "no new data" case gracefully, and the
    // in-process pub/sub is a best-effort nudge to refetch.
    publishToUser(witness.connectedUserId, {
      type: "nudge",
      ts: now.toISOString(),
    });
  } else {
    // Mock-witness path: pick a line from the preset's voicePool and
    // write it as an inbound nudge 5s later for texture.
    const mock = (witness.mock ?? {}) as MockShape;
    const pool = mock.voicePool ?? [];
    if (pool.length > 0) {
      const reply = pool[Math.floor(Math.random() * pool.length)]!;
      await prisma.nudge.create({
        data: {
          witnessId: witness.id,
          direction: "from_them",
          text: reply,
          ts: new Date(now.getTime() + 5_000),
        },
      });
    }
  }

  // Also signal the sender's own channel so a second tab/device sees
  // the send without waiting for the polling window.
  publishToUser(userId, { type: "nudge", ts: now.toISOString() });

  return listNudges(userId);
}

export async function listNudges(userId: string): Promise<NudgeRow[]> {
  const witness = await prisma.witness.findUnique({ where: { userId } });
  if (!witness) return [];
  const rows = await prisma.nudge.findMany({
    where: { witnessId: witness.id },
    orderBy: { ts: "desc" },
    take: 50,
  });
  return rows.map((n) => ({
    id: n.id,
    direction: n.direction as "to_them" | "from_them",
    text: n.text,
    ts: n.ts.toISOString(),
  }));
}
