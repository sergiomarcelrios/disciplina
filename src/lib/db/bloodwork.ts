import { Prisma } from "@/generated/prisma/client";
import type { BloodworkValues, CreateBloodworkInput } from "@/lib/schemas/bloodwork";
import { prisma } from "./prisma";

/*
 * Bloodwork time-series persistence (task 9.5).
 *
 * Every create is a fresh row — no upsert. D11: preserve history so a
 * user can look back at how vitamin D tracked over six months of
 * sunlight + supplementation. The trade-off is readers have to
 * `orderBy drawnAt DESC take 1` to get "latest," which is exactly
 * what `getLatestBloodwork` does.
 */

export interface BloodworkRow {
  id: string;
  drawnAt: string; // YYYY-MM-DD
  values: BloodworkValues;
  notes: string;
  createdAt: string;
}

function toRow(row: {
  id: string;
  drawnAt: Date;
  values: Prisma.JsonValue;
  notes: string;
  createdAt: Date;
}): BloodworkRow {
  const year = row.drawnAt.getUTCFullYear();
  const month = String(row.drawnAt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(row.drawnAt.getUTCDate()).padStart(2, "0");
  return {
    id: row.id,
    drawnAt: `${year}-${month}-${day}`,
    values: (row.values ?? {}) as BloodworkValues,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * The most recent draw for a user, or null if the user has never
 * entered bloodwork. Used to render the "current" snapshot at the top
 * of BloodworkSection.
 */
export async function getLatestBloodwork(userId: string): Promise<BloodworkRow | null> {
  const row = await prisma.bloodwork.findFirst({
    where: { userId },
    orderBy: { drawnAt: "desc" },
  });
  return row ? toRow(row) : null;
}

/**
 * All draws for a user, most-recent-first. Small list per user so no
 * pagination — the history ribbon shows every entry.
 */
export async function listBloodwork(userId: string): Promise<BloodworkRow[]> {
  const rows = await prisma.bloodwork.findMany({
    where: { userId },
    orderBy: { drawnAt: "desc" },
  });
  return rows.map(toRow);
}

/**
 * Append-only insert — always a new row even if drawnAt matches an
 * existing entry. Returns the new row in display shape.
 */
export async function createBloodwork(
  userId: string,
  input: CreateBloodworkInput,
): Promise<BloodworkRow> {
  const drawnAt = new Date(`${input.drawnAt}T00:00:00.000Z`);
  const row = await prisma.bloodwork.create({
    data: {
      userId,
      drawnAt,
      values: input.values as unknown as Prisma.InputJsonValue,
      notes: input.notes,
    },
  });
  return toRow(row);
}
