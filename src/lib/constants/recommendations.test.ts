import { describe, expect, it } from "vitest";

import {
  BOOKS,
  PODCASTS,
  pickBookFor,
  pickPodcastFor,
  type ActiveHabitForRecs,
} from "./recommendations";

describe("BOOKS / PODCASTS constants", () => {
  it("preserves the prototype's catalog (title + tags)", () => {
    expect(BOOKS.find((b) => b.title === "Atomic Habits")?.tags).toEqual(["habits"]);
    expect(BOOKS.find((b) => b.title === "Deep Work")?.tags).toEqual(["focus", "reading"]);
    expect(BOOKS).toHaveLength(6);

    expect(PODCASTS.find((p) => p.title === "Huberman Lab")?.tags).toEqual(["health", "training"]);
    expect(PODCASTS).toHaveLength(4);
    // Podcasts omit the `author` field per the prototype shape.
    expect(PODCASTS.every((p) => p.author === undefined)).toBe(true);
  });
});

describe("pickBookFor / pickPodcastFor", () => {
  it("matches a tag as a substring of `name + why`", () => {
    const habits: ActiveHabitForRecs[] = [{ name: "Evening reading", why: "compound knowledge" }];
    // "reading" substring hit in name → Deep Work (first book with that tag).
    expect(pickBookFor(habits).title).toBe("Deep Work");
  });

  it("matches via the why text when name alone wouldn't", () => {
    const habits: ActiveHabitForRecs[] = [
      { name: "Lift", why: "build discipline through training stress" },
    ];
    // "discipline" substring hits first — Discipline Is Destiny precedes
    // Can't Hurt Me in the catalog.
    expect(pickBookFor(habits).title).toBe("Discipline Is Destiny");
    // "training" substring hits Huberman Lab first.
    expect(pickPodcastFor(habits).title).toBe("Huberman Lab");
  });

  it("lowercases surfaces — case-insensitive match", () => {
    const habits: ActiveHabitForRecs[] = [{ name: "HEALTH CHECK", why: null }];
    expect(pickBookFor(habits).title).toBe("Why We Sleep");
  });

  it("falls back to the first entry when no habit matches any tag", () => {
    const habits: ActiveHabitForRecs[] = [{ name: "Garden tomatoes", why: "summer harvest" }];
    expect(pickBookFor(habits)).toBe(BOOKS[0]);
    expect(pickPodcastFor(habits)).toBe(PODCASTS[0]);
  });

  it("falls back to the first entry when there are no active habits", () => {
    expect(pickBookFor([])).toBe(BOOKS[0]);
    expect(pickPodcastFor([])).toBe(PODCASTS[0]);
  });

  it("returns the earlier catalog entry when multiple would match", () => {
    // "discipline" matches both Discipline Is Destiny (index 1) and
    // Can't Hurt Me (index 4) and Meditations (index 3). First-match-wins
    // means we land on Discipline Is Destiny.
    const habits: ActiveHabitForRecs[] = [{ name: "Discipline work", why: "" }];
    expect(pickBookFor(habits).title).toBe("Discipline Is Destiny");
  });

  it("treats a null/undefined why safely (no NPE)", () => {
    const habits: ActiveHabitForRecs[] = [{ name: "training block" }];
    expect(pickBookFor(habits).title).toBe("Can't Hurt Me");
  });
});
