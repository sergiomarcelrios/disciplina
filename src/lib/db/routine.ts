import { Prisma } from "@/generated/prisma/client";
import type { CreateRoutineInput, RoutineStep, RoutineType } from "@/lib/schemas/routine";
import { prisma } from "./prisma";

/*
 * Routine persistence (task 9.1). `(userId, type)` is unique — a user
 * has at most one morning + one evening routine. `upsert` keeps the
 * interface idempotent so redesigning is a single call.
 */

export interface RoutineRow {
  id: string;
  type: RoutineType;
  optimizeFor: string[];
  steps: RoutineStep[];
  createdAt: string;
  updatedAt: string;
}

function toRow(row: {
  id: string;
  type: RoutineType;
  optimizeFor: string[];
  steps: Prisma.JsonValue;
  createdAt: Date;
  updatedAt: Date;
}): RoutineRow {
  return {
    id: row.id,
    type: row.type,
    optimizeFor: row.optimizeFor,
    steps: (row.steps ?? []) as unknown as RoutineStep[],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listRoutines(userId: string): Promise<RoutineRow[]> {
  const rows = await prisma.routine.findMany({
    where: { userId },
    orderBy: { type: "asc" },
  });
  return rows.map(toRow);
}

export async function getRoutine(userId: string, type: RoutineType): Promise<RoutineRow | null> {
  const row = await prisma.routine.findUnique({
    where: { userId_type: { userId, type } },
  });
  return row ? toRow(row) : null;
}

export async function upsertRoutine(
  userId: string,
  input: CreateRoutineInput,
): Promise<RoutineRow> {
  const row = await prisma.routine.upsert({
    where: { userId_type: { userId, type: input.type } },
    update: {
      optimizeFor: input.optimizeFor,
      steps: input.steps as unknown as Prisma.InputJsonValue,
    },
    create: {
      userId,
      type: input.type,
      optimizeFor: input.optimizeFor,
      steps: input.steps as unknown as Prisma.InputJsonValue,
    },
  });
  return toRow(row);
}

export async function deleteRoutine(userId: string, type: RoutineType): Promise<void> {
  await prisma.routine.deleteMany({ where: { userId, type } });
}
