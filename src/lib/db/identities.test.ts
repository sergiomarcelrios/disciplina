/*
 * Unit tests for `src/lib/db/identities.ts`. Mock Prisma to verify
 * ownership checks throw `'not_found'`, the orphan-prevention path
 * returns a conflict value (rather than throwing — the orphan case is
 * a legitimate state the route maps to HTTP 409, not an error), and
 * the conflict only fires when this identity is the SOLE identity on
 * a habit, not merely one-of-many.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mocks } = vi.hoisted(() => ({
  mocks: {
    identityFindFirst: vi.fn(),
    identityCreate: vi.fn(),
    identityUpdate: vi.fn(),
    identityDelete: vi.fn(),
    habitFindMany: vi.fn(),
  },
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    identity: {
      findFirst: mocks.identityFindFirst,
      create: mocks.identityCreate,
      update: mocks.identityUpdate,
      delete: mocks.identityDelete,
    },
    habit: {
      findMany: mocks.habitFindMany,
    },
  },
}));

import { createIdentity, deleteIdentity, updateIdentity } from "./identities";

const USER = "user_1";

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockReset();
});

// ── createIdentity ──────────────────────────────────────────────────────

describe("createIdentity", () => {
  it("writes userId and name through verbatim (no merge / sanitization)", async () => {
    mocks.identityCreate.mockResolvedValue({ id: "id_new", userId: USER, name: "The student" });
    const out = await createIdentity(USER, "The student");
    expect(mocks.identityCreate).toHaveBeenCalledWith({
      data: { userId: USER, name: "The student" },
    });
    expect(out).toEqual({ id: "id_new", userId: USER, name: "The student" });
  });
});

// ── updateIdentity ──────────────────────────────────────────────────────

describe("updateIdentity", () => {
  it("throws 'not_found' when the identity doesn't exist", async () => {
    mocks.identityFindFirst.mockResolvedValue(null);
    await expect(updateIdentity(USER, "id_missing", { name: "X" })).rejects.toThrow("not_found");
    expect(mocks.identityUpdate).not.toHaveBeenCalled();
  });

  it("throws 'not_found' when the identity belongs to another user", async () => {
    // findFirst is scoped to userId — a foreign-owned identity returns
    // null just as if it didn't exist. Same error surface = no
    // enumeration of other users' identity IDs.
    mocks.identityFindFirst.mockResolvedValue(null);
    await expect(updateIdentity(USER, "id_foreign", { name: "X" })).rejects.toThrow("not_found");
  });

  it("writes only the fields included in the patch (empty patch → empty data)", async () => {
    mocks.identityFindFirst.mockResolvedValue({ id: "id_a", userId: USER, name: "Old" });
    mocks.identityUpdate.mockResolvedValue({ id: "id_a", userId: USER, name: "Old" });

    await updateIdentity(USER, "id_a", {});

    const data = mocks.identityUpdate.mock.calls[0][0].data;
    // name must NOT appear when patch.name is undefined — that would
    // overwrite the column with undefined → null.
    expect(data).toEqual({});
    expect(data).not.toHaveProperty("name");
  });

  it("writes name when patch.name is provided", async () => {
    mocks.identityFindFirst.mockResolvedValue({ id: "id_a", userId: USER, name: "Old" });
    mocks.identityUpdate.mockResolvedValue({ id: "id_a", userId: USER, name: "New" });

    await updateIdentity(USER, "id_a", { name: "New" });

    expect(mocks.identityUpdate).toHaveBeenCalledWith({
      where: { id: "id_a" },
      data: { name: "New" },
    });
  });
});

// ── deleteIdentity ──────────────────────────────────────────────────────

describe("deleteIdentity", () => {
  it("throws 'not_found' before issuing the delete when ownership fails", async () => {
    mocks.identityFindFirst.mockResolvedValue(null);
    await expect(deleteIdentity(USER, "id_missing")).rejects.toThrow("not_found");
    expect(mocks.habitFindMany).not.toHaveBeenCalled();
    expect(mocks.identityDelete).not.toHaveBeenCalled();
  });

  it("returns { ok: true } and deletes when no habits depend on the identity", async () => {
    mocks.identityFindFirst.mockResolvedValue({ id: "id_a", userId: USER, name: "X" });
    mocks.habitFindMany.mockResolvedValue([]);
    mocks.identityDelete.mockResolvedValue({ id: "id_a" });

    const out = await deleteIdentity(USER, "id_a");

    expect(out).toEqual({ ok: true });
    expect(mocks.identityDelete).toHaveBeenCalledWith({ where: { id: "id_a" } });
  });

  it("returns { ok: true } when habits use this identity but each has another identity too", async () => {
    // Two habits share id_a as their primary AND also carry id_b. Deleting
    // id_a would leave each habit still holding id_b — no orphan.
    mocks.identityFindFirst.mockResolvedValue({ id: "id_a", userId: USER, name: "X" });
    mocks.habitFindMany.mockResolvedValue([
      { name: "Walk", identities: [{ identityId: "id_a" }, { identityId: "id_b" }] },
      { name: "Read", identities: [{ identityId: "id_a" }, { identityId: "id_b" }] },
    ]);
    mocks.identityDelete.mockResolvedValue({ id: "id_a" });

    const out = await deleteIdentity(USER, "id_a");

    expect(out).toEqual({ ok: true });
    expect(mocks.identityDelete).toHaveBeenCalledOnce();
  });

  it("returns conflict (without deleting) when ANY habit has this as its sole identity", async () => {
    mocks.identityFindFirst.mockResolvedValue({ id: "id_a", userId: USER, name: "X" });
    mocks.habitFindMany.mockResolvedValue([
      { name: "Cross-training", identities: [{ identityId: "id_a" }, { identityId: "id_b" }] },
      // Sole identity → would orphan this habit on delete.
      { name: "Solo habit", identities: [{ identityId: "id_a" }] },
    ]);

    const out = await deleteIdentity(USER, "id_a");

    expect(out).toEqual({ kind: "would_orphan", habitNames: ["Solo habit"] });
    expect(mocks.identityDelete).not.toHaveBeenCalled();
  });

  it("collects ALL orphaned habit names (not just the first)", async () => {
    mocks.identityFindFirst.mockResolvedValue({ id: "id_a", userId: USER, name: "X" });
    mocks.habitFindMany.mockResolvedValue([
      { name: "First solo", identities: [{ identityId: "id_a" }] },
      { name: "Second solo", identities: [{ identityId: "id_a" }] },
    ]);

    const out = await deleteIdentity(USER, "id_a");

    expect(out).toEqual({
      kind: "would_orphan",
      habitNames: ["First solo", "Second solo"],
    });
  });
});
