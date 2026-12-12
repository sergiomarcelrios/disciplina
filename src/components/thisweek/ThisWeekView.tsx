"use client";

import { parseISO, format } from "date-fns";
import Link from "next/link";

import { colors } from "@/lib/design/colors";
import { fmtTime } from "@/lib/helpers/dates";
import { isHabitDone } from "@/lib/helpers/completion";
import { useThisWeek, type ThisWeekEntry } from "@/hooks/useThisWeek";
import type { ApiEnvelope } from "@/lib/api/envelope";
import type { ThisWeekData } from "@/hooks/useThisWeek";
import { ISO_DOW_SHORT } from "@/lib/helpers/weekSchedule";

/*
 * ThisWeekView (task 10.3 + 10.4).
 *
 * Seven-day Mon-first stack. URL drives the current week via
 * `?week=YYYY-MM-DD`; the nav uses <Link> so back/forward, share, and
 * reload all land on the same week. No local "viewing" state — the URL
 * IS the source of truth.
 *
 * Each day is a card with its date header + the habits scheduled for
 * that day (time + name + completion indicator). Completion uses the
 * same `isHabitDone` predicate as Today + becoming, so the meaning of
 * "done" is consistent across the app.
 */

interface Props {
  weekKey: string;
  previousWeekKey: string;
  nextWeekKey: string;
  currentWeekKey: string;
  initialData: ApiEnvelope<ThisWeekData> | undefined;
}

export function ThisWeekView({
  weekKey,
  previousWeekKey,
  nextWeekKey,
  currentWeekKey,
  initialData,
}: Props) {
  const { data } = useThisWeek(weekKey, initialData ? { initialData } : undefined);
  const env = data;
  const isCurrent = weekKey === currentWeekKey;

  const monday = parseISO(`${weekKey}T00:00:00`);
  const weekLabel = `Week of ${format(monday, "MMMM d")}`;

  return (
    <div className="fade-in">
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          marginBottom: 24,
          gap: 16,
        }}
      >
        <div>
          <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 4 }}>
            This week
          </div>
          <h1
            className="serif"
            style={{
              fontSize: 30,
              fontWeight: 300,
              margin: 0,
              letterSpacing: "-0.01em",
              fontStyle: "italic",
              color: colors.text,
            }}
          >
            {weekLabel}
          </h1>
        </div>
        <nav
          aria-label="Week navigation"
          style={{ display: "flex", alignItems: "center", gap: 12 }}
        >
          <Link
            href={`/this-week?week=${previousWeekKey}`}
            className="mono-label"
            style={{
              color: colors.textMuted,
              textDecoration: "none",
              padding: "4px 8px",
            }}
          >
            ← Prev
          </Link>
          {!isCurrent ? (
            <Link
              href="/this-week"
              className="mono-label"
              style={{
                color: colors.accent,
                textDecoration: "none",
                padding: "4px 8px",
              }}
            >
              This week
            </Link>
          ) : null}
          <Link
            href={`/this-week?week=${nextWeekKey}`}
            className="mono-label"
            style={{
              color: colors.textMuted,
              textDecoration: "none",
              padding: "4px 8px",
            }}
          >
            Next →
          </Link>
        </nav>
      </div>

      {!env ? (
        <p className="serif" style={{ fontSize: 14, fontStyle: "italic", color: colors.textFaint }}>
          Loading the week&rsquo;s shape…
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {env.data.days.map((day) => (
            <DayCard key={day.dateKey} day={day} isToday={day.dateKey === env.todayKey} />
          ))}
        </div>
      )}
    </div>
  );
}

function DayCard({
  day,
  isToday,
}: {
  day: { dateKey: string; isoDow: number; entries: ThisWeekEntry[] };
  isToday: boolean;
}) {
  const date = parseISO(`${day.dateKey}T00:00:00`);
  const heading = `${ISO_DOW_SHORT[day.isoDow]} · ${format(date, "MMM d")}`;
  return (
    <section
      style={{
        padding: 16,
        border: `1px solid ${isToday ? colors.accent : colors.rule}`,
        background: isToday ? colors.surface : "transparent",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          marginBottom: day.entries.length > 0 ? 12 : 0,
          gap: 12,
        }}
      >
        <div className="mono-label" style={{ color: isToday ? colors.accent : colors.textFaint }}>
          {heading}
          {isToday ? " · today" : ""}
        </div>
        <div className="mono-label" style={{ color: colors.textFaint, fontSize: 9 }}>
          {day.entries.length} habit{day.entries.length === 1 ? "" : "s"}
        </div>
      </div>
      {day.entries.length === 0 ? null : (
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {day.entries.map((e) => (
            <EntryRow key={e.habit.id} entry={e} />
          ))}
        </ul>
      )}
    </section>
  );
}

function EntryRow({ entry }: { entry: ThisWeekEntry }) {
  const done = entry.log
    ? isHabitDone(
        { type: entry.habit.type, target: entry.habit.target },
        { completed: entry.log.completed, quantity: entry.log.quantity },
      )
    : false;
  const skipped = entry.log && !entry.log.completed && !!entry.log.frictionReason;

  const swatchColor = done ? colors.accent : skipped ? colors.danger : colors.ruleLight;

  return (
    <li
      style={{
        display: "flex",
        alignItems: "baseline",
        gap: 12,
        padding: "6px 0",
      }}
    >
      <span
        aria-hidden
        style={{
          display: "inline-block",
          width: 6,
          height: 6,
          borderRadius: "50%",
          background: swatchColor,
          flexShrink: 0,
          alignSelf: "center",
        }}
      />
      <div
        className="mono-label"
        style={{
          color: colors.textFaint,
          minWidth: 60,
          fontSize: 9,
        }}
      >
        {entry.time ? fmtTime(entry.time) : "—"}
      </div>
      <div
        className="serif"
        style={{
          flex: 1,
          color: done ? colors.textMuted : colors.text,
          textDecoration: done ? "line-through" : "none",
          fontSize: 14,
        }}
      >
        {entry.habit.name}
      </div>
    </li>
  );
}
