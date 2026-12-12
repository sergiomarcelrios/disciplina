/*
 * Pure-mapper tests. `getTodayData` itself hits Prisma and is smoke-tested
 * separately against the seeded DB — see docs/ops/deployment.md for how.
 */
import { describe, expect, it } from "vitest";
import { toHabitDto, toLogDto } from "./today-data";

describe("toHabitDto", () => {
  const baseRow = {
    id: "hab_abc",
    userId: "user_1",
    name: "Morning walk",
    type: "boolean" as const,
    unit: null,
    target: null,
    frequency: { type: "daily" },
    why: "x",
    howToStart: "",
    keepGoing: "",
    durationMinutes: 30,
    scheduledTime: "07:00",
    scheduledTimeByDay: null,
    sessionPlan: null,
    pausedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    identities: [
      {
        habitId: "hab_abc",
        identityId: "id_a",
        isPrimary: true,
        createdAt: new Date(),
        identity: {
          id: "id_a",
          userId: "user_1",
          name: "The person who moves",
          createdAt: new Date(),
        },
      },
    ],
  };

  it("flattens identities, surfaces context fields, and drops server-only fields", () => {
    const dto = toHabitDto(baseRow);
    expect(dto.id).toBe("hab_abc");
    expect(dto.identities).toEqual([{ id: "id_a", name: "The person who moves", isPrimary: true }]);
    // Context fields (Phase 4.10 — needed by EditHabitModal + HabitInfoModal).
    expect(dto.why).toBe("x");
    expect(dto.howToStart).toBe("");
    expect(dto.keepGoing).toBe("");
    // Server-only fields stay off the wire.
    expect(dto).not.toHaveProperty("userId");
    // sessionPlan IS now on the wire (Phase 4.12 — HabitSessionModal needs
    // it to know whether to auto-stream a fresh plan). Verifies it survives.
    expect(dto.sessionPlan).toBeNull();
  });

  it("serializes pausedAt as ISO UTC and preserves null when active", () => {
    const pausedAt = new Date("2026-04-01T12:34:56.000Z");
    expect(toHabitDto({ ...baseRow, pausedAt }).pausedAt).toBe(pausedAt.toISOString());
    expect(toHabitDto(baseRow).pausedAt).toBeNull();
  });

  it("sorts identities primary-first so the display layer doesn't re-sort", () => {
    const row = {
      ...baseRow,
      identities: [
        {
          ...baseRow.identities[0],
          identityId: "id_secondary",
          isPrimary: false,
          identity: { ...baseRow.identities[0].identity, id: "id_secondary", name: "Secondary" },
        },
        {
          ...baseRow.identities[0],
          identityId: "id_primary",
          isPrimary: true,
          identity: { ...baseRow.identities[0].identity, id: "id_primary", name: "Primary" },
        },
      ],
    };
    const dto = toHabitDto(row);
    expect(dto.identities.map((i) => i.id)).toEqual(["id_primary", "id_secondary"]);
  });
});

describe("toLogDto", () => {
  const row = {
    id: "log_abc",
    userId: "user_1",
    habitId: "hab_abc",
    dateKey: "2026-04-17",
    ts: new Date("2026-04-17T14:30:00.000Z"),
    completed: true,
    quantity: null,
    frictionReason: null,
    createdAt: new Date(),
  };

  it("serializes ts as ISO UTC and keeps the rest verbatim", () => {
    const dto = toLogDto(row);
    expect(dto).toEqual({
      id: "log_abc",
      habitId: "hab_abc",
      dateKey: "2026-04-17",
      ts: "2026-04-17T14:30:00.000Z",
      completed: true,
      quantity: null,
      frictionReason: null,
    });
  });
});
