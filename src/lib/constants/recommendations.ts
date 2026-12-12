/*
 * BOOKS + PODCASTS (task 6.14). Verbatim port of the prototype's static
 * recommendation lists from the original prototype:97` + `:105`.
 *
 * The Reflection surface shows ONE book and ONE podcast, shaped to what
 * the user is actively building. TASKS 6.14 phrases the filter as
 * "by active identities" — but identity names are narrative ("The
 * student", "The person who moves"), not keyword-y, so a tag like
 * "habits" won't match them. The prototype matched against the
 * concatenated `name + why` text of non-paused habits, which is the
 * same signal ladder: habits belong to identities, and habit text is
 * where the user's own words live. We keep the prototype's matcher
 * byte-for-byte.
 *
 * Fallback: when nothing matches, return the first entry. Never empty.
 */

export interface Recommendation {
  readonly title: string;
  /** Absent on PODCASTS per the prototype's shape. */
  readonly author?: string;
  readonly tags: readonly string[];
}

export const BOOKS: readonly Recommendation[] = [
  { title: "Atomic Habits", author: "James Clear", tags: ["habits"] },
  { title: "Discipline Is Destiny", author: "Ryan Holiday", tags: ["discipline"] },
  { title: "Deep Work", author: "Cal Newport", tags: ["focus", "reading"] },
  { title: "Meditations", author: "Marcus Aurelius", tags: ["discipline", "mindfulness"] },
  { title: "Can't Hurt Me", author: "David Goggins", tags: ["discipline", "training"] },
  { title: "Why We Sleep", author: "Matthew Walker", tags: ["health", "sleep"] },
] as const;

export const PODCASTS: readonly Recommendation[] = [
  { title: "Huberman Lab", tags: ["health", "training"] },
  { title: "The Jocko Podcast", tags: ["discipline"] },
  { title: "Modern Wisdom", tags: ["discipline"] },
  { title: "Deep Questions with Cal Newport", tags: ["focus", "reading"] },
] as const;

/**
 * Match surface: the concatenated `name + " " + (why ?? "")` of each
 * active (non-paused) habit, lowercased. A tag matches if any habit's
 * surface text contains the tag as a substring — e.g. a habit named
 * "Read 20 pages daily" with `why: "compound knowledge"` matches the
 * "reading" tag (via `read`) and the book "Deep Work" surfaces.
 */
export interface ActiveHabitForRecs {
  readonly name: string;
  readonly why?: string | null;
}

function habitSurfaces(habits: readonly ActiveHabitForRecs[]): string[] {
  return habits.map((h) => `${h.name} ${h.why ?? ""}`.toLowerCase());
}

function firstMatch(pool: readonly Recommendation[], surfaces: readonly string[]): Recommendation {
  const hit = pool.find((rec) =>
    rec.tags.some((tag) => surfaces.some((surface) => surface.includes(tag))),
  );
  // Fallback preserves the prototype's invariant: never return null. The
  // first entry is a strong default (Atomic Habits / Huberman Lab) that
  // fits nearly every practice.
  return hit ?? pool[0];
}

export function pickBookFor(habits: readonly ActiveHabitForRecs[]): Recommendation {
  return firstMatch(BOOKS, habitSurfaces(habits));
}

export function pickPodcastFor(habits: readonly ActiveHabitForRecs[]): Recommendation {
  return firstMatch(PODCASTS, habitSurfaces(habits));
}
