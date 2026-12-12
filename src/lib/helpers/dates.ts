/*
 * Timezone-aware date helpers per docs/design/decisions.md D6 + D13.
 *
 * Conventions:
 *   - Every helper takes the user's IANA timezone as a string.
 *   - Day-precision keys (`dateKey`, `weekKey`) are "YYYY-MM-DD" strings,
 *     normalized to the user's local calendar day.
 *   - Weeks start Monday (ISO 8601, D6). ISO day-of-week: Mon=1..Sun=7.
 *   - NEVER use raw `Date#getFullYear/getMonth/getDate` for persistence —
 *     they leak server-local time. Banned outside this file.
 */
import { addDays, format, parseISO, startOfWeek } from "date-fns";
import { formatInTimeZone, toZonedTime, fromZonedTime } from "date-fns-tz";

const DATE_KEY_FMT = "yyyy-MM-dd";
const HHMM_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

// ── dateKey ────────────────────────────────────────────────────────────────

/** "YYYY-MM-DD" of `ts` in the user's TZ. */
export function dateKeyFor(ts: Date, tz: string): string {
  return formatInTimeZone(ts, tz, DATE_KEY_FMT);
}

/** "YYYY-MM-DD" of "now" in the user's TZ. */
export function todayKeyFor(tz: string): string {
  return dateKeyFor(new Date(), tz);
}

/** Validates a "YYYY-MM-DD" string. Doesn't check that it's a real date. */
export function isDateKey(s: string): boolean {
  return DATE_KEY_RE.test(s);
}

// ── weekKey (ISO Monday-anchored, D6) ──────────────────────────────────────

/** ISO Monday "YYYY-MM-DD" of the week containing `ts`, in the user's TZ. */
export function weekKeyFor(ts: Date, tz: string): string {
  // Convert to the user's wall-clock time, find Monday of that week, format.
  const local = toZonedTime(ts, tz);
  const monday = startOfWeek(local, { weekStartsOn: 1 });
  return format(monday, DATE_KEY_FMT);
}

/** ISO Monday "YYYY-MM-DD" of the current week in the user's TZ. */
export function thisWeekKeyFor(tz: string): string {
  return weekKeyFor(new Date(), tz);
}

// ── Date arithmetic in user TZ ─────────────────────────────────────────────

/**
 * `n` days before/after `ts` in the user's TZ. Returns a Date whose UTC
 * timestamp corresponds to the user's local midnight on the target day.
 */
export function daysAgoIn(n: number, tz: string, from: Date = new Date()): Date {
  const localMidnight = parseISO(`${dateKeyFor(from, tz)}T00:00:00`);
  const shifted = addDays(localMidnight, -n);
  return fromZonedTime(shifted, tz);
}

// ── Time formatting / parsing ──────────────────────────────────────────────

/** "9:30" → "9:30 am" / "13:00" → "1:00 pm". Returns input on parse failure. */
export function fmtTime(hhmm: string | null | undefined): string {
  if (!hhmm || !HHMM_RE.test(hhmm)) return hhmm ?? "";
  const [h, m] = hhmm.split(":").map(Number);
  const ampm = h >= 12 ? "pm" : "am";
  const display = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${display}:${String(m).padStart(2, "0")} ${ampm}`;
}

/** Minutes since midnight for "HH:MM". Returns -1 on invalid. */
export function hhmmMinutes(hhmm: string | null | undefined): number {
  if (!hhmm || !HHMM_RE.test(hhmm)) return -1;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Current "HH:MM" in the user's TZ. */
export function currentHHMM(tz: string, ts: Date = new Date()): string {
  return formatInTimeZone(ts, tz, "HH:mm");
}

/** "30" → "30m" / "90" → "1h 30m". */
export function fmtDuration(mins: number | null | undefined): string {
  if (mins == null || mins <= 0) return "";
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

// ── Weekly label for display ───────────────────────────────────────────────

/** "Week of April 14" given a weekKey "2026-04-14". */
export function formatWeekLabel(weekKey: string): string {
  const d = parseISO(`${weekKey}T00:00:00`);
  return `Week of ${format(d, "MMMM d")}`;
}

/**
 * The 7 dateKeys (Mon..Sun) of the ISO week containing `refDate`, resolved
 * in the user's TZ. Used for weekly queries and cap-checking on
 * `times_per_week` habits.
 */
export function weekDateKeys(refDate: Date, tz: string): string[] {
  const mondayKey = weekKeyFor(refDate, tz);
  const monday = parseISO(`${mondayKey}T00:00:00`);
  return Array.from({ length: 7 }, (_, i) => format(addDays(monday, i), DATE_KEY_FMT));
}
