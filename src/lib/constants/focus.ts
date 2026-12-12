/*
 * Focus practices catalog (task 7.1). Verbatim port of the prototype's
 * FOCUS_PRACTICES / FOCUS_CATEGORIES / HABIT_PREP_PRACTICE_IDS from
 * the original prototype:116-214`.
 *
 * Two practice types:
 *   - `breathing`: loops a phase pattern for N cycles. FocusRunner
 *     shows a breath circle that scales with each phase.
 *   - `script`:    plays a timed text script. FocusRunner fades
 *     through sections by elapsed seconds, no looping.
 *
 * Ids are stable DB identifiers (stored in FocusSession.practiceId)
 * — never rename one without a migration for existing rows.
 */

export type FocusCategoryId = "breathing" | "rest" | "prep";
export type FocusPracticeType = "breathing" | "script";
export type BreathPhase = "inhale" | "hold" | "exhale";

export interface BreathPhaseStep {
  readonly phase: BreathPhase;
  readonly seconds: number;
  /** Optional longer instruction (e.g. for the physiological sigh). */
  readonly label?: string;
}

export interface ScriptSection {
  /** Seconds into the practice when this section begins. */
  readonly at: number;
  readonly text: string;
}

interface FocusPracticeBase {
  readonly id: string;
  readonly category: FocusCategoryId;
  readonly name: string;
  readonly purpose: string;
  readonly durationLabel: string;
}

export interface BreathingPractice extends FocusPracticeBase {
  readonly type: "breathing";
  readonly pattern: readonly BreathPhaseStep[];
  readonly cycles: number;
}

export interface ScriptPractice extends FocusPracticeBase {
  readonly type: "script";
  readonly totalSeconds: number;
  readonly sections: readonly ScriptSection[];
}

export type FocusPractice = BreathingPractice | ScriptPractice;

export interface FocusCategory {
  readonly id: FocusCategoryId;
  readonly label: string;
  readonly note: string;
}

export const FOCUS_PRACTICES: readonly FocusPractice[] = [
  {
    id: "box_breath",
    category: "breathing",
    name: "Box breathing",
    purpose: "Settle before focused work. Steadies without dulling.",
    durationLabel: "3 min",
    type: "breathing",
    pattern: [
      { phase: "inhale", seconds: 4 },
      { phase: "hold", seconds: 4 },
      { phase: "exhale", seconds: 4 },
      { phase: "hold", seconds: 4 },
    ],
    cycles: 11,
  },
  {
    id: "physiological_sigh",
    category: "breathing",
    name: "Physiological sigh",
    purpose: "Fastest known stress reset. A handful of cycles resets the system.",
    durationLabel: "1 min",
    type: "breathing",
    pattern: [
      {
        phase: "inhale",
        seconds: 3,
        label: "Inhale slowly, then a short sharp second inhale to top off",
      },
      { phase: "exhale", seconds: 6, label: "Long exhale through the mouth" },
    ],
    cycles: 6,
  },
  {
    id: "four_seven_eight",
    category: "breathing",
    name: "4 · 7 · 8",
    purpose: "Downshift for sleep or after stress. The long exhale is the medicine.",
    durationLabel: "3 min",
    type: "breathing",
    pattern: [
      { phase: "inhale", seconds: 4 },
      { phase: "hold", seconds: 7 },
      { phase: "exhale", seconds: 8 },
    ],
    cycles: 9,
  },
  {
    id: "coherent",
    category: "breathing",
    name: "Coherent breathing",
    purpose: "Gentle six-in, six-out rhythm. Builds HRV over a few minutes.",
    durationLabel: "5 min",
    type: "breathing",
    pattern: [
      { phase: "inhale", seconds: 6 },
      { phase: "exhale", seconds: 6 },
    ],
    cycles: 25,
  },
  {
    id: "body_scan",
    category: "rest",
    name: "Body scan",
    purpose: "Settle into the body. Before sleep, or after long work.",
    durationLabel: "5 min",
    type: "script",
    totalSeconds: 300,
    sections: [
      { at: 0, text: "Lie down. Close your eyes. Let the breath find its own rhythm." },
      { at: 30, text: "Notice the points where your body meets the ground." },
      { at: 75, text: "Attention at the feet. Nothing to change. Just noticing." },
      { at: 120, text: "Up through the calves, the thighs. The weight of the legs." },
      { at: 165, text: "Into the belly. Rising and falling with breath." },
      { at: 210, text: "Shoulders, arms, hands. Softening." },
      { at: 255, text: "Neck, jaw, face. Release what has been held." },
      { at: 285, text: "Rest in the whole body a moment longer." },
    ],
  },
  {
    id: "nsdr_10",
    category: "rest",
    name: "NSDR (10 min)",
    purpose: "Non-sleep deep rest. Recover without sleeping. Better than a nap when time is short.",
    durationLabel: "10 min",
    type: "script",
    totalSeconds: 600,
    sections: [
      { at: 0, text: "Lie on your back. Palms up. Close your eyes." },
      { at: 25, text: "Feel the surface beneath you. Allow weight." },
      { at: 65, text: "Breathe in through the nose, out through the mouth. Slow." },
      { at: 130, text: "Attention to the top of the head. Scalp softens." },
      { at: 190, text: "Forehead. Eyes. Jaw. Letting go of holding." },
      { at: 250, text: "Shoulders drop. Arms heavy. Hands heavy." },
      { at: 310, text: "Chest and belly rise and fall without effort." },
      { at: 370, text: "Hips. Legs. Feet. The body deeply at rest." },
      { at: 430, text: "Attention rests in the space behind the eyes. Awake but still." },
      { at: 490, text: "You are awake. Present. Nothing is required." },
      { at: 560, text: "Slow breath in. Wiggle fingers and toes. Return gently." },
    ],
  },
  {
    id: "pre_session_settle",
    category: "prep",
    name: "Pre-session settle",
    purpose: "One minute to arrive before you begin a practice.",
    durationLabel: "1 min",
    type: "breathing",
    pattern: [
      { phase: "inhale", seconds: 4 },
      { phase: "exhale", seconds: 6 },
    ],
    cycles: 6,
  },
] as const;

export const FOCUS_CATEGORIES: readonly FocusCategory[] = [
  {
    id: "breathing",
    label: "Breathing",
    note: "reset the nervous system through the breath",
  },
  { id: "rest", label: "Rest", note: "non-sleep recovery" },
  { id: "prep", label: "Prep", note: "arrive before you begin" },
] as const;

/**
 * Practices surfaced inside HabitSessionModal as "arrive first" options
 * — each under 3 minutes, focus-inducing without sedating. Excludes NSDR
 * / body scan (too long pre-session) and 4·7·8 (too sedating pre-activity).
 * Port matches the prototype intent verbatim.
 */
export const HABIT_PREP_PRACTICE_IDS: readonly string[] = [
  "pre_session_settle",
  "physiological_sigh",
  "box_breath",
] as const;

// ── Helpers ──────────────────────────────────────────────────────────────

const BY_ID: ReadonlyMap<string, FocusPractice> = new Map(FOCUS_PRACTICES.map((p) => [p.id, p]));

/** Return the practice with the given id, or undefined for unknown ids. */
export function getFocusPractice(id: string): FocusPractice | undefined {
  return BY_ID.get(id);
}

/** Total duration of a practice in seconds. Derived, never stored. */
export function practiceTotalSeconds(practice: FocusPractice): number {
  if (practice.type === "script") return practice.totalSeconds;
  const perCycle = practice.pattern.reduce((sum, p) => sum + p.seconds, 0);
  return perCycle * practice.cycles;
}

/** Practices for a given category id, in catalog order. */
export function practicesForCategory(categoryId: FocusCategoryId): readonly FocusPractice[] {
  return FOCUS_PRACTICES.filter((p) => p.category === categoryId);
}

/** HABIT_PREP_PRACTICE_IDS resolved to full practices (for HabitSessionModal). */
export function habitPrepPractices(): readonly FocusPractice[] {
  return HABIT_PREP_PRACTICE_IDS.map((id) => BY_ID.get(id)).filter(
    (p): p is FocusPractice => p != null,
  );
}
