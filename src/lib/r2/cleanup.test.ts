import { describe, expect, it } from "vitest";

import { DEFAULT_ORPHAN_THRESHOLD_MS, reconcileOrphans } from "./cleanup";

const NOW = new Date("2026-04-21T12:00:00.000Z");
const OLD = new Date(NOW.getTime() - DEFAULT_ORPHAN_THRESHOLD_MS - 60_000); // 24h 1m ago
const RECENT = new Date(NOW.getTime() - 60_000); // 1m ago

describe("reconcileOrphans", () => {
  it("returns keys that are unknown AND older than the threshold", () => {
    const result = reconcileOrphans(
      [
        { key: "photos/u1/p-orphan.jpg", lastModified: OLD },
        { key: "photos/u1/p-known.jpg", lastModified: OLD },
      ],
      new Set(["photos/u1/p-known.jpg"]),
      NOW,
    );
    expect(result).toEqual(["photos/u1/p-orphan.jpg"]);
  });

  it("spares recent unknown keys — likely an upload in flight", () => {
    const result = reconcileOrphans(
      [{ key: "photos/u1/p-fresh.jpg", lastModified: RECENT }],
      new Set(),
      NOW,
    );
    expect(result).toEqual([]);
  });

  it("never deletes known keys regardless of age", () => {
    const result = reconcileOrphans(
      [{ key: "photos/u1/p-old-known.jpg", lastModified: OLD }],
      new Set(["photos/u1/p-old-known.jpg"]),
      NOW,
    );
    expect(result).toEqual([]);
  });

  it("handles thumbnailKey entries in the known set (same allow-list)", () => {
    const result = reconcileOrphans(
      [
        { key: "photos/u1/p1.jpg", lastModified: OLD },
        { key: "photos/u1/p1-thumb.jpg", lastModified: OLD },
        { key: "photos/u1/p2-thumb.jpg", lastModified: OLD }, // orphan thumb
      ],
      new Set(["photos/u1/p1.jpg", "photos/u1/p1-thumb.jpg"]),
      NOW,
    );
    expect(result).toEqual(["photos/u1/p2-thumb.jpg"]);
  });

  it("returns empty when the bucket has only known keys", () => {
    const result = reconcileOrphans(
      [{ key: "photos/u1/p1.jpg", lastModified: OLD }],
      new Set(["photos/u1/p1.jpg"]),
      NOW,
    );
    expect(result).toEqual([]);
  });

  it("accepts a custom threshold for test + diagnostic use", () => {
    const oneHourAgo = new Date(NOW.getTime() - 60 * 60 * 1000);
    const result = reconcileOrphans(
      [{ key: "photos/u1/p.jpg", lastModified: oneHourAgo }],
      new Set(),
      NOW,
      30 * 60 * 1000, // 30 minutes
    );
    expect(result).toEqual(["photos/u1/p.jpg"]);
  });
});
