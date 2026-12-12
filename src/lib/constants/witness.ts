/*
 * Witness presets — the three mock personas a user can connect. Ported
 * verbatim from prototype §WITNESS_PRESETS.
 *
 * Each preset carries enough data that the mock read-endpoint
 * `/api/witness/view` can return the same four fields a real-human
 * witness would expose (identities, consistency7d, reviewedToday,
 * lastWeeklyReviewExists). The `voicePool` is mock-only — Nudges
 * "from them" pick a random line on tick.
 *
 * The shape here and the shape of `/api/witness/view` must converge on
 * the same four-field projection; the privacy suite asserts the
 * endpoint response contains ONLY those four fields (plus the non-
 * privacy-sensitive metadata the UI needs: name + handle + the
 * witness's currentSignal line).
 */

export type WitnessPresetId = "rafa" | "teo" | "yuki";

export interface WitnessPreset {
  id: WitnessPresetId;
  name: string;
  handle: string;
  /** The privacy-safe fields — exactly the four that `/api/witness/view` exposes. */
  identities: readonly string[];
  consistency7d: number;
  reviewedToday: boolean;
  lastWeeklyReviewExists: boolean;
  /** Mock-only: a short line of context about the preset's current practice. */
  currentSignal: string;
  /** Mock-only: nudges "from them" are drawn uniformly from this pool. */
  voicePool: readonly string[];
}

export const WITNESS_PRESETS: readonly WitnessPreset[] = [
  {
    id: "rafa",
    name: "Rafa",
    handle: "@rafa.q",
    identities: ["a patient presence", "someone who finishes"],
    consistency7d: 82,
    reviewedToday: true,
    lastWeeklyReviewExists: true,
    currentSignal: "Day 3 of a deep work sprint",
    voicePool: [
      "You missed two days. Not asking why — just noticing.",
      "Week three. You're doing the work.",
      "Three weekly reviews in a row. That's the whole game.",
      "I see you.",
      "No judgment. Just here.",
      "Saw your streak. Steady.",
    ],
  },
  {
    id: "teo",
    name: "Teo",
    handle: "@teo",
    identities: ["an ultrarunner"],
    consistency7d: 54,
    reviewedToday: false,
    lastWeeklyReviewExists: true,
    currentSignal: "Rough week — low mileage, back on Monday",
    voicePool: [
      "Long run Saturday?",
      "Fell off myself this week. Restarting Monday.",
      "Proud of you for the Tuesday session. Those matter most.",
      "You've been more consistent than me this month.",
      "Noticed the streak. Quiet week on my end.",
      "Both of us get to miss a day. Not many.",
    ],
  },
  {
    id: "yuki",
    name: "Yuki",
    handle: "@yuki",
    identities: ["a writer", "someone who sleeps well"],
    consistency7d: 91,
    reviewedToday: true,
    lastWeeklyReviewExists: true,
    currentSignal: "Quiet week, good rhythm",
    voicePool: [
      "Your consistency is steady. That's the real metric.",
      "Skipped my own Thursday. We both get to miss.",
      "Reading your identities — they've shifted. That's growth.",
      "Seen.",
      "Three weekly reviews. Rare.",
      "Your rhythm lately has been a thing to watch.",
    ],
  },
] as const;

export const WITNESS_PRESET_IDS: readonly WitnessPresetId[] = WITNESS_PRESETS.map((p) => p.id);

/**
 * The EXACTLY-four privacy-safe fields exposed by the witness view
 * endpoint. A real human witness sees these of the connected user;
 * the mock surfaces the same shape using the preset's data. Any
 * addition to this list requires updating the privacy test suite.
 */
export const WITNESS_VIEW_FIELDS = [
  "identities",
  "consistency7d",
  "reviewedToday",
  "lastWeeklyReviewExists",
] as const;
export type WitnessViewField = (typeof WITNESS_VIEW_FIELDS)[number];
