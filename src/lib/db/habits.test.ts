/*
 * Unit tests for `src/lib/db/habits.ts`. Mock Prisma + the
 * createHabitSchema reparse path; verify ownership checks throw
 * `'not_found'` / `'forbidden'`, transactions are used for create +
 * update, identity rows are wholesale-replaced on update, JsonNull
 * is the sentinel for nullable JSON columns, and the cross-field
 * quantitative invariant rejection fires on a bad merged shape.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mocks } = vi.hoisted(() => ({
  mocks: {
    findFirst: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    identityFindMany: vi.fn(),
    habitIdentityDeleteMany: vi.fn(),
    habitIdentityCreateMany: vi.fn(),
    transaction: vi.fn(),
  },
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    habit: {
      findFirst: mocks.findFirst,
      findUniqueOrThrow: mocks.findUniqueOrThrow,
      create: mocks.create,
      update: mocks.update,
      delete: mocks.delete,
    },
    $transaction: mocks.transaction,
  },
}));

// Tx client passed into prisma.$transaction's callback. Same shape as
// the real client for the methods our helpers use.
function makeTx() {
  return {
    identity: { findMany: mocks.identityFindMany },
    habit: {
      create: mocks.create,
      update: mocks.update,
      findUniqueOrThrow: mocks.findUniqueOrThrow,
    },
    habitIdentity: {
      deleteMany: mocks.habitIdentityDeleteMany,
      createMany: mocks.habitIdentityCreateMany,
    },
  };
}

import { createHabit, deleteHabit, pauseHabit, resumeHabit, updateHabit } from "./habits";

const USER = "user_1";

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockReset();
  // Default: $transaction immediately invokes the callback with our fake tx.
  mocks.transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => {
    return fn(makeTx());
  });
  mocks.identityFindMany.mockResolvedValue([{ id: "id_a" }, { id: "id_b" }]);
});

const VALID_INPUT = {
  name: "Morning walk",
  identityIds: ["id_a", "id_b"],
  type: "boolean" as const,
  unit: null,
  target: null,
  frequency: { type: "daily" as const },
  why: "sun on skin",
  howToStart: "shoes by door",
  keepGoing: "",
};

// ── createHabit ─────────────────────────────────────────────────────────

describe("createHabit", () => {
  it("verifies ownership of every identityId before creating", async () => {
    mocks.create.mockResolvedValue({ id: "h_new", identities: [] });
    await createHabit(USER, VALID_INPUT);
    expect(mocks.identityFindMany).toHaveBeenCalledWith({
      where: { id: { in: ["id_a", "id_b"] }, userId: USER },
      select: { id: true },
    });
  });

  it("throws 'forbidden' when an identity belongs to another user", async () => {
    // Only one of the two requested identities is owned.
    mocks.identityFindMany.mockResolvedValue([{ id: "id_a" }]);
    await expect(createHabit(USER, VALID_INPUT)).rejects.toThrow("forbidden");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("marks the first identityId as the primary", async () => {
    mocks.create.mockResolvedValue({ id: "h_new", identities: [] });
    await createHabit(USER, VALID_INPUT);

    const data = mocks.create.mock.calls[0][0].data;
    expect(data.identities.create).toEqual([
      { identityId: "id_a", isPrimary: true },
      { identityId: "id_b", isPrimary: false },
    ]);
  });

  it("writes the discriminated frequency union into the JSON column verbatim", async () => {
    mocks.create.mockResolvedValue({ id: "h_new", identities: [] });
    const input = {
      ...VALID_INPUT,
      frequency: { type: "custom_days" as const, daysOfWeek: [1, 3, 5] },
    };
    await createHabit(USER, input);
    expect(mocks.create.mock.calls[0][0].data.frequency).toEqual({
      type: "custom_days",
      daysOfWeek: [1, 3, 5],
    });
  });

  it("uses Prisma.JsonNull for null scheduledTimeByDay (not plain null)", async () => {
    mocks.create.mockResolvedValue({ id: "h_new", identities: [] });
    await createHabit(USER, VALID_INPUT);
    const value = mocks.create.mock.calls[0][0].data.scheduledTimeByDay;
    // Prisma.JsonNull is a unique symbol from @prisma/client; using its toString
    // representation is the most stable assertion across Prisma versions.
    expect(String(value)).toContain("JsonNull");
  });
});

// ── updateHabit ─────────────────────────────────────────────────────────

describe("updateHabit", () => {
  const EXISTING = {
    id: "h_1",
    userId: USER,
    name: "Old name",
    type: "boolean" as const,
    unit: null,
    target: null,
    frequency: { type: "daily" as const },
    why: "",
    howToStart: "",
    keepGoing: "",
    durationMinutes: null,
    scheduledTime: null,
    scheduledTimeByDay: null,
  };

  beforeEach(() => {
    mocks.findFirst.mockResolvedValue(EXISTING);
    mocks.update.mockResolvedValue({ ...EXISTING, name: "New name" });
    mocks.findUniqueOrThrow.mockResolvedValue({
      ...EXISTING,
      name: "New name",
      identities: [],
    });
  });

  it("throws 'not_found' when the habit doesn't exist", async () => {
    mocks.findFirst.mockResolvedValue(null);
    await expect(updateHabit(USER, "h_missing", { name: "X" })).rejects.toThrow("not_found");
  });

  it("only writes the fields included in the patch", async () => {
    await updateHabit(USER, "h_1", { name: "New name" });
    const data = mocks.update.mock.calls[0][0].data;
    expect(data).toEqual({ name: "New name" });
    // `unit`, `target`, `frequency`, etc. must not appear — they would
    // overwrite columns with undefined → null.
    expect(data).not.toHaveProperty("unit");
    expect(data).not.toHaveProperty("frequency");
  });

  it("rejects a merged shape that violates the quantitative invariant", async () => {
    // Existing is boolean; patch flips type to quantitative without setting
    // unit + target. Merged shape fails createHabitSchema.refine.
    await expect(updateHabit(USER, "h_1", { type: "quantitative" })).rejects.toThrow("validation");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("accepts a merged shape where the patch supplies the missing quantitative fields", async () => {
    await updateHabit(USER, "h_1", {
      type: "quantitative",
      unit: "minutes",
      target: 30,
    });
    expect(mocks.update).toHaveBeenCalledOnce();
  });

  it("wholesale-replaces HabitIdentity rows when identityIds is provided", async () => {
    await updateHabit(USER, "h_1", { identityIds: ["id_a", "id_b"] });
    expect(mocks.habitIdentityDeleteMany).toHaveBeenCalledWith({
      where: { habitId: "h_1" },
    });
    expect(mocks.habitIdentityCreateMany).toHaveBeenCalledWith({
      data: [
        { habitId: "h_1", identityId: "id_a", isPrimary: true },
        { habitId: "h_1", identityId: "id_b", isPrimary: false },
      ],
    });
  });

  it("does NOT touch HabitIdentity rows when identityIds is omitted", async () => {
    await updateHabit(USER, "h_1", { name: "Just a rename" });
    expect(mocks.habitIdentityDeleteMany).not.toHaveBeenCalled();
    expect(mocks.habitIdentityCreateMany).not.toHaveBeenCalled();
  });
});

// ── deleteHabit / pauseHabit / resumeHabit ──────────────────────────────

describe("deleteHabit / pauseHabit / resumeHabit", () => {
  beforeEach(() => {
    mocks.findFirst.mockResolvedValue({ id: "h_1", target: null });
  });

  it("delete throws 'not_found' before issuing the delete when ownership fails", async () => {
    mocks.findFirst.mockResolvedValue(null);
    await expect(deleteHabit(USER, "h_missing")).rejects.toThrow("not_found");
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("pause sets pausedAt to the provided `now`", async () => {
    const now = new Date("2026-04-19T12:00:00Z");
    mocks.update.mockResolvedValue({ id: "h_1", pausedAt: now });
    await pauseHabit(USER, "h_1", now);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "h_1" },
      data: { pausedAt: now },
    });
  });

  it("resume sets pausedAt to null", async () => {
    mocks.update.mockResolvedValue({ id: "h_1", pausedAt: null });
    await resumeHabit(USER, "h_1");
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "h_1" },
      data: { pausedAt: null },
    });
  });
});
