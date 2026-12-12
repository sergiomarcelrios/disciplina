/*
 * Unit tests for `src/lib/db/import.ts`.
 *
 * Coverage split:
 *   - Pure helpers + computeImportPlan — covered without any Prisma
 *     mocks (pure functions over the validated ImportState).
 *   - applyImport — tested with a minimal mock of prisma.$transaction
 *     that invokes the callback with a stubbed tx client, so we can
 *     verify the writes happen in the expected order with the expected
 *     id-remapping. A real DB integration test is out of scope here;
 *     it'll ship as part of the 12a end-to-end test.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { importStateSchema } from "@/lib/schemas/import";

// ── Mocks hoisted so vi.mock() below can reach them ────────────────────

const { mocks } = vi.hoisted(() => {
  const make = () => vi.fn();
  return {
    mocks: {
      transaction: make(),

      // UserProfile
      profileUpsert: make(),
      // Identity
      identityCreate: make(),
      // Habit
      habitCreate: make(),
      // HabitLog
      habitLogCreateMany: make(),
      // DailyReview
      dailyReviewUpsert: make(),
      // WeeklyReview
      weeklyReviewUpsert: make(),
      // WeeklyEssay
      weeklyEssayFindFirst: make(),
      weeklyEssayCreate: make(),
    },
  };
});

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    $transaction: mocks.transaction,
  },
}));

// ── SUT imports ────────────────────────────────────────────────────────

import { applyImport, computeImportPlan, __internals } from "./import";

// ── Helpers ────────────────────────────────────────────────────────────

const USER = "user_1";

function parse(input: unknown) {
  const r = importStateSchema.safeParse(input);
  if (!r.success) throw new Error(`fixture rejected: ${JSON.stringify(r.error.flatten())}`);
  return r.data;
}

/**
 * Build a mock transaction client whose methods delegate to the
 * hoisted vi.fn()s. Installed for every applyImport() test via
 * mocks.transaction.mockImplementation.
 */
function installTxMock() {
  mocks.transaction.mockImplementation(
    async (cb: (tx: Record<string, unknown>) => Promise<unknown>) => {
      const tx = {
        userProfile: { upsert: mocks.profileUpsert },
        identity: { create: mocks.identityCreate },
        habit: { create: mocks.habitCreate },
        habitLog: { createMany: mocks.habitLogCreateMany },
        dailyReview: { upsert: mocks.dailyReviewUpsert },
        weeklyReview: { upsert: mocks.weeklyReviewUpsert },
        weeklyEssay: {
          findFirst: mocks.weeklyEssayFindFirst,
          create: mocks.weeklyEssayCreate,
        },
      };
      return cb(tx);
    },
  );
}

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockReset();
});

// ── __internals ────────────────────────────────────────────────────────

describe("resolveHabitIdentityIds", () => {
  it("prefers identityIds when non-empty", () => {
    const result = __internals.resolveHabitIdentityIds(
      // Minimal shape; unused fields don't affect resolution.
      {
        id: "h1",
        name: "n",
        type: "boolean",
        frequency: { type: "daily" },
        identityIds: ["a", "b"],
        identityId: "c",
        why: "",
        howToStart: "",
        keepGoing: "",
      } as unknown as Parameters<typeof __internals.resolveHabitIdentityIds>[0],
    );
    expect(result).toEqual(["a", "b"]);
  });

  it("falls back to singleton identityId when identityIds is empty", () => {
    const result = __internals.resolveHabitIdentityIds({
      id: "h1",
      name: "n",
      type: "boolean",
      frequency: { type: "daily" },
      identityIds: [],
      identityId: "c",
      why: "",
      howToStart: "",
      keepGoing: "",
    } as unknown as Parameters<typeof __internals.resolveHabitIdentityIds>[0]);
    expect(result).toEqual(["c"]);
  });

  it("returns [] when both are empty", () => {
    const result = __internals.resolveHabitIdentityIds({
      id: "h1",
      name: "n",
      type: "boolean",
      frequency: { type: "daily" },
      identityIds: [],
      why: "",
      howToStart: "",
      keepGoing: "",
    } as unknown as Parameters<typeof __internals.resolveHabitIdentityIds>[0]);
    expect(result).toEqual([]);
  });
});

describe("normalizeFrequency", () => {
  it("converts prototype Sunday=0 to ISO Sun=7 and dedupes", () => {
    const out = __internals.normalizeFrequency({
      type: "custom_days",
      daysOfWeek: [0, 1, 3, 3, 5],
    });
    expect(out).toEqual({ type: "custom_days", daysOfWeek: [1, 3, 5, 7] });
  });

  it("passes non-custom_days frequencies through unchanged", () => {
    expect(__internals.normalizeFrequency({ type: "daily" })).toEqual({ type: "daily" });
    expect(__internals.normalizeFrequency({ type: "weekdays" })).toEqual({ type: "weekdays" });
    expect(__internals.normalizeFrequency({ type: "times_per_week", timesPerWeek: 4 })).toEqual({
      type: "times_per_week",
      timesPerWeek: 4,
    });
  });
});

describe("detectDeferredCategories", () => {
  it("reports only categories that are present AND non-empty", () => {
    const state = parse({
      photos: [{ id: "p1" }],
      health: {},
      routines: { morning: { steps: [] } },
      supplements: [],
    });
    const out = __internals.detectDeferredCategories(state);
    // photos + routines present (non-empty); health is empty {} so
    // arguably empty, but detectDeferred counts any non-empty object.
    expect(out).toContain("photos");
    expect(out).toContain("routines");
    expect(out).not.toContain("supplements"); // empty array
  });

  it("returns [] for a bare state", () => {
    const state = parse({});
    expect(__internals.detectDeferredCategories(state)).toEqual([]);
  });
});

describe("buildLogRows", () => {
  it("remaps proto habitId to new habitId and drops orphans", () => {
    const state = parse({
      logs: [
        { habitId: "proto_h1", dateKey: "2026-04-01", completed: true },
        { habitId: "proto_orphan", dateKey: "2026-04-02", completed: true },
      ],
    });
    const rows = __internals.buildLogRows(USER, state, new Map([["proto_h1", "new_h1"]]));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.habitId).toBe("new_h1");
    expect(rows[0]?.dateKey).toBe("2026-04-01");
    expect(rows[0]?.completed).toBe(true);
  });

  it("drops completed=false logs that lack a friction reason", () => {
    const state = parse({
      logs: [
        { habitId: "h1", dateKey: "2026-04-01", completed: false },
        {
          habitId: "h1",
          dateKey: "2026-04-02",
          completed: false,
          frictionReason: "forgot",
        },
      ],
    });
    const rows = __internals.buildLogRows(USER, state, new Map([["h1", "new_h1"]]));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.dateKey).toBe("2026-04-02");
    expect(rows[0]?.frictionReason).toBe("forgot");
  });

  it("derives ts from dateKey when ts is missing", () => {
    const state = parse({
      logs: [{ habitId: "h1", dateKey: "2026-04-01", completed: true }],
    });
    const rows = __internals.buildLogRows(USER, state, new Map([["h1", "new_h1"]]));
    expect(rows[0]?.ts.toISOString()).toBe("2026-04-01T12:00:00.000Z");
  });

  it("uses ts directly when present", () => {
    const state = parse({
      logs: [
        {
          habitId: "h1",
          dateKey: "2026-04-01",
          completed: true,
          ts: Date.UTC(2026, 3, 1, 6, 30),
        },
      ],
    });
    const rows = __internals.buildLogRows(USER, state, new Map([["h1", "new_h1"]]));
    expect(rows[0]?.ts.toISOString()).toBe("2026-04-01T06:30:00.000Z");
  });
});

// ── computeImportPlan ──────────────────────────────────────────────────

describe("computeImportPlan", () => {
  it("counts a simple happy-path state", () => {
    const state = parse({
      profile: { name: "S" },
      identities: [{ id: "id1", name: "Student" }],
      habits: [
        {
          id: "h1",
          name: "Read",
          type: "boolean",
          frequency: { type: "daily" },
          identityIds: ["id1"],
        },
      ],
      logs: [{ habitId: "h1", dateKey: "2026-04-01", completed: true }],
      reviews: [{ dateKey: "2026-04-01", didWell: "wrote 1000 words" }],
      weeklyReviews: [{ weekKey: "2026-03-30", answers: { q: "a" } }],
      weeklyEssays: [{ weekKey: "2026-03-30", text: "the week was good" }],
    });

    const plan = computeImportPlan(state);
    expect(plan.counts).toEqual({
      profile: 1,
      identities: 1,
      habits: 1,
      logs: 1,
      dailyReviews: 1,
      weeklyReviews: 1,
      weeklyEssays: 1,
    });
    expect(plan.skipped.habits).toEqual([]);
    expect(plan.skipped.logs).toEqual([]);
    expect(plan.skipped.reviews).toEqual([]);
  });

  it("skips a quantitative habit missing unit or target", () => {
    const state = parse({
      identities: [{ id: "id1", name: "S" }],
      habits: [
        {
          id: "h1",
          name: "Run",
          type: "quantitative",
          target: null,
          frequency: { type: "daily" },
          identityIds: ["id1"],
        },
      ],
    });
    const plan = computeImportPlan(state);
    expect(plan.counts.habits).toBe(0);
    expect(plan.skipped.habits).toHaveLength(1);
    expect(plan.skipped.habits[0]?.reason).toMatch(/unit \+ target/);
  });

  it("skips a habit with no valid identity link", () => {
    const state = parse({
      identities: [{ id: "id1", name: "S" }],
      habits: [
        {
          id: "h1",
          name: "Walk",
          frequency: { type: "daily" },
          identityIds: ["id_nonexistent"],
        },
      ],
    });
    const plan = computeImportPlan(state);
    expect(plan.counts.habits).toBe(0);
    expect(plan.skipped.habits[0]?.reason).toMatch(/identity/);
  });

  it("skips orphan logs (habit wasn't imported)", () => {
    const state = parse({
      identities: [{ id: "id1", name: "S" }],
      habits: [
        {
          id: "h1",
          name: "Read",
          frequency: { type: "daily" },
          identityIds: ["id1"],
        },
      ],
      logs: [
        { habitId: "h1", dateKey: "2026-04-01", completed: true },
        { habitId: "h_nonexistent", dateKey: "2026-04-02", completed: true },
      ],
    });
    const plan = computeImportPlan(state);
    expect(plan.counts.logs).toBe(1);
    expect(plan.skipped.logs[0]?.reason).toBe("orphan log");
  });

  it("skips skip-logs missing a friction reason", () => {
    const state = parse({
      identities: [{ id: "id1", name: "S" }],
      habits: [
        {
          id: "h1",
          name: "Read",
          frequency: { type: "daily" },
          identityIds: ["id1"],
        },
      ],
      logs: [{ habitId: "h1", dateKey: "2026-04-01", completed: false }],
    });
    const plan = computeImportPlan(state);
    expect(plan.counts.logs).toBe(0);
    expect(plan.skipped.logs[0]?.reason).toMatch(/friction/);
  });

  it("skips an empty review (no didWell/fellShort/tomorrow)", () => {
    const state = parse({
      reviews: [{ dateKey: "2026-04-01" }],
    });
    const plan = computeImportPlan(state);
    expect(plan.counts.dailyReviews).toBe(0);
    expect(plan.skipped.reviews[0]?.reason).toMatch(/empty/);
  });

  it("flags deferred tail categories that carry content", () => {
    const state = parse({
      photos: [{ id: "p1" }],
      bloodworks: [{ id: "b1" }],
      routines: [],
    });
    const plan = computeImportPlan(state);
    expect(plan.deferredTailCategories).toEqual(expect.arrayContaining(["photos", "bloodworks"]));
    expect(plan.deferredTailCategories).not.toContain("routines"); // empty
  });

  it("is pure: no DB mocks touched", () => {
    const state = parse({
      identities: [{ id: "id1", name: "X" }],
      habits: [{ id: "h1", name: "Read", frequency: { type: "daily" }, identityIds: ["id1"] }],
    });
    computeImportPlan(state);
    for (const m of Object.values(mocks)) expect(m).not.toHaveBeenCalled();
  });
});

// ── applyImport ────────────────────────────────────────────────────────

describe("applyImport", () => {
  it("short-circuits when there's nothing to write", async () => {
    installTxMock();
    const state = parse({});
    const result = await applyImport(USER, state);
    expect(result.counts).toEqual({
      profile: 0,
      identities: 0,
      habits: 0,
      logs: 0,
      dailyReviews: 0,
      weeklyReviews: 0,
      weeklyEssays: 0,
    });
    // No transaction opened — a pointless tx would eat a pool slot.
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("remaps proto identity ids into habit identity links", async () => {
    installTxMock();
    mocks.identityCreate.mockImplementation(async ({ data }: { data: { name: string } }) => ({
      id: `new_${data.name}`,
      userId: USER,
      name: data.name,
    }));
    mocks.habitCreate.mockImplementation(async ({ data }: { data: { name: string } }) => ({
      id: `new_${data.name}`,
      userId: USER,
      name: data.name,
    }));

    const state = parse({
      identities: [{ id: "proto_id1", name: "Student" }],
      habits: [
        {
          id: "proto_h1",
          name: "Read",
          type: "boolean",
          frequency: { type: "daily" },
          identityIds: ["proto_id1"],
        },
      ],
    });

    const result = await applyImport(USER, state);
    expect(result.counts.habits).toBe(1);

    // The habit.create call should have received the NEW identity id
    // (not the prototype's), and marked it primary.
    const callArg = mocks.habitCreate.mock.calls[0]?.[0] as {
      data: {
        identities: { create: { identityId: string; isPrimary: boolean }[] };
      };
    };
    expect(callArg.data.identities.create).toEqual([
      { identityId: "new_Student", isPrimary: true },
    ]);
  });

  it("feeds logs through createMany with skipDuplicates + remapped habitId", async () => {
    installTxMock();
    mocks.identityCreate.mockResolvedValue({ id: "new_id1", name: "S" });
    mocks.habitCreate.mockResolvedValue({ id: "new_h1", name: "Read" });
    mocks.habitLogCreateMany.mockResolvedValue({ count: 1 });

    const state = parse({
      identities: [{ id: "proto_id1", name: "S" }],
      habits: [
        {
          id: "proto_h1",
          name: "Read",
          frequency: { type: "daily" },
          identityIds: ["proto_id1"],
        },
      ],
      logs: [{ habitId: "proto_h1", dateKey: "2026-04-01", completed: true }],
    });
    const result = await applyImport(USER, state);
    expect(result.counts.logs).toBe(1);

    const call = mocks.habitLogCreateMany.mock.calls[0]?.[0] as {
      data: { habitId: string; dateKey: string }[];
      skipDuplicates: boolean;
    };
    expect(call.skipDuplicates).toBe(true);
    expect(call.data).toHaveLength(1);
    expect(call.data[0]?.habitId).toBe("new_h1");
    expect(call.data[0]?.dateKey).toBe("2026-04-01");
  });

  it("normalizes 'binary' legacy type to 'boolean' on write", async () => {
    installTxMock();
    mocks.identityCreate.mockResolvedValue({ id: "new_id1", name: "S" });
    mocks.habitCreate.mockResolvedValue({ id: "new_h1", name: "Walk" });

    const state = parse({
      identities: [{ id: "proto_id1", name: "S" }],
      habits: [
        {
          id: "proto_h1",
          name: "Walk",
          type: "binary",
          frequency: { type: "daily" },
          identityIds: ["proto_id1"],
        },
      ],
    });
    await applyImport(USER, state);
    const callArg = mocks.habitCreate.mock.calls[0]?.[0] as {
      data: { type: string };
    };
    expect(callArg.data.type).toBe("boolean");
  });

  it("bumps WeeklyEssay version on import when a row already exists", async () => {
    installTxMock();
    mocks.weeklyEssayFindFirst.mockResolvedValue({ version: 3 });
    mocks.weeklyEssayCreate.mockResolvedValue({ id: "we1" });

    const state = parse({
      weeklyEssays: [{ weekKey: "2026-03-30", text: "new" }],
    });
    await applyImport(USER, state);
    const callArg = mocks.weeklyEssayCreate.mock.calls[0]?.[0] as {
      data: { version: number };
    };
    expect(callArg.data.version).toBe(4);
  });

  it("uses import-supplied version when no existing essay row exists", async () => {
    installTxMock();
    mocks.weeklyEssayFindFirst.mockResolvedValue(null);
    mocks.weeklyEssayCreate.mockResolvedValue({ id: "we1" });

    const state = parse({
      weeklyEssays: [{ weekKey: "2026-03-30", text: "first", version: 2 }],
    });
    await applyImport(USER, state);
    const callArg = mocks.weeklyEssayCreate.mock.calls[0]?.[0] as {
      data: { version: number };
    };
    expect(callArg.data.version).toBe(2);
  });
});
