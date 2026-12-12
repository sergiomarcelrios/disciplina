import { Prisma } from "@/generated/prisma/client";
import type {
  ProtocolDesignResponse,
  ProtocolPhase,
  SupplementAddition,
} from "@/lib/prompts/protocol-design";
// Re-export the pure status helpers from here so server callers have a
// single import surface. Keep the actual implementation in helpers/ so
// client components can import it without pulling Prisma into the
// browser bundle (pg → tls, which fails the turbopack client build).
export { getProtocolStatus, type ProtocolStatus } from "@/lib/helpers/protocol-status";
import { prisma } from "./prisma";

/*
 * Protocol persistence (task 9.6). Single active row per user —
 * "active" means completedAt IS NULL AND archivedAt IS NULL — and
 * each save atomically closes the prior active row. Same time-series
 * discipline as SupplementStack.
 *
 * The `content` JSON column stores the full Claude-produced shape
 * (principles, phases, successSignals, supplementAdditions, situation).
 * We keep that as JSON rather than exploding into child tables because
 * the fields are displayed together and are never queried individually.
 */

export interface ProtocolRow {
  id: string;
  type: string;
  title: string;
  startedAt: string;
  completedAt: string | null;
  archivedAt: string | null;
  durationDays: number;
  content: {
    principles: string[];
    phases: ProtocolPhase[];
    successSignals: string[];
    supplementAdditions: SupplementAddition[];
    situation: string;
  };
}

interface ContentShape {
  principles?: string[];
  phases?: ProtocolPhase[];
  successSignals?: string[];
  supplementAdditions?: SupplementAddition[];
  situation?: string;
}

function toRow(row: {
  id: string;
  type: string;
  title: string;
  startedAt: Date;
  completedAt: Date | null;
  archivedAt: Date | null;
  durationDays: number;
  content: Prisma.JsonValue;
}): ProtocolRow {
  const c = (row.content ?? {}) as ContentShape;
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    startedAt: row.startedAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    durationDays: row.durationDays,
    content: {
      principles: c.principles ?? [],
      phases: c.phases ?? [],
      successSignals: c.successSignals ?? [],
      supplementAdditions: c.supplementAdditions ?? [],
      situation: c.situation ?? "",
    },
  };
}

export async function getActiveProtocol(userId: string): Promise<ProtocolRow | null> {
  const row = await prisma.protocol.findFirst({
    where: { userId, completedAt: null, archivedAt: null },
    orderBy: { startedAt: "desc" },
  });
  return row ? toRow(row) : null;
}

export async function listProtocols(userId: string): Promise<ProtocolRow[]> {
  const rows = await prisma.protocol.findMany({
    where: { userId },
    orderBy: { startedAt: "desc" },
  });
  return rows.map(toRow);
}

export interface SaveProtocolInput {
  type: string;
  durationDays: number;
  design: ProtocolDesignResponse;
  situation?: string;
}

/**
 * Activate a new protocol. Any currently-active protocol gets archived
 * (archivedAt = now) in the same transaction — history survives but
 * only one is active at a time.
 */
export async function saveProtocol(userId: string, input: SaveProtocolInput): Promise<ProtocolRow> {
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    await tx.protocol.updateMany({
      where: { userId, completedAt: null, archivedAt: null },
      data: { archivedAt: now },
    });
    const content = {
      principles: input.design.principles,
      phases: input.design.phases,
      successSignals: input.design.successSignals,
      supplementAdditions: input.design.supplementAdditions,
      situation: input.situation ?? "",
    };
    const created = await tx.protocol.create({
      data: {
        userId,
        type: input.type,
        title: input.design.title,
        startedAt: now,
        durationDays: input.durationDays,
        content: content as unknown as Prisma.InputJsonValue,
      },
    });
    return toRow(created);
  });
}

export async function completeActiveProtocol(userId: string): Promise<void> {
  await prisma.protocol.updateMany({
    where: { userId, completedAt: null, archivedAt: null },
    data: { completedAt: new Date() },
  });
}
