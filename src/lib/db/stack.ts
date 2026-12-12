import { Prisma } from "@/generated/prisma/client";
import type { Supplement } from "@/lib/prompts/stack-design";
import { prisma } from "./prisma";

/*
 * SupplementStack persistence (task 9.4).
 *
 * Time-series per D11: each save is a new row with activeFrom=now; the
 * prior active row (activeTo IS NULL) gets activeTo=now in the same
 * transaction so history stays intact and exactly one row is "active"
 * at any instant.
 */

export interface StackRow {
  id: string;
  activeFrom: string;
  activeTo: string | null;
  goals: string[];
  disclaimer: string;
  supplements: Supplement[];
}

function toRow(row: {
  id: string;
  activeFrom: Date;
  activeTo: Date | null;
  goals: string[];
  disclaimer: string;
  supplements: Prisma.JsonValue;
}): StackRow {
  return {
    id: row.id,
    activeFrom: row.activeFrom.toISOString(),
    activeTo: row.activeTo ? row.activeTo.toISOString() : null,
    goals: row.goals,
    disclaimer: row.disclaimer,
    supplements: (row.supplements ?? []) as unknown as Supplement[],
  };
}

export async function getActiveStack(userId: string): Promise<StackRow | null> {
  const row = await prisma.supplementStack.findFirst({
    where: { userId, activeTo: null },
    orderBy: { activeFrom: "desc" },
  });
  return row ? toRow(row) : null;
}

export async function listStacks(userId: string): Promise<StackRow[]> {
  const rows = await prisma.supplementStack.findMany({
    where: { userId },
    orderBy: { activeFrom: "desc" },
  });
  return rows.map(toRow);
}

/**
 * Save a new stack as the active one. Atomically closes whatever was
 * active and inserts the new row. Returns the new row.
 */
export async function saveStack(
  userId: string,
  input: {
    goals: string[];
    disclaimer: string;
    supplements: Supplement[];
  },
): Promise<StackRow> {
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    await tx.supplementStack.updateMany({
      where: { userId, activeTo: null },
      data: { activeTo: now },
    });
    const created = await tx.supplementStack.create({
      data: {
        userId,
        activeFrom: now,
        activeTo: null,
        goals: input.goals,
        disclaimer: input.disclaimer,
        supplements: input.supplements as unknown as Prisma.InputJsonValue,
      },
    });
    return toRow(created);
  });
}

/** Close the active stack without creating a replacement. */
export async function endActiveStack(userId: string): Promise<void> {
  await prisma.supplementStack.updateMany({
    where: { userId, activeTo: null },
    data: { activeTo: new Date() },
  });
}
