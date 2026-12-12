import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";

/*
 * App shell header — server component.
 *
 * Left: "DISCIPLINA" mono-label (the app's chrome voice).
 * Right: formatted date in the user's timezone, serif italic to match the
 * prototype's tonal separation (prose is serif, chrome is sans), followed
 * by a Settings link. Settings lives here (not in Nav) because Nav is a
 * fixed six-tab prototype decision; chrome affordances belong in the
 * header.
 *
 * The date is computed server-side from the user's `timezone` field per
 * D13, so there's no flash of server-UTC → client-local during hydration.
 * Date renders as e.g. "Saturday, April 18".
 */

export function Header({ timezone }: { timezone: string }) {
  const dateDisplay = formatInTimeZone(new Date(), timezone, "EEEE, MMMM d");
  return (
    <header className="border-rule flex flex-wrap items-baseline justify-between gap-3 border-b pb-6">
      <div className="mono-label text-accent">DISCIPLINA</div>
      <div className="flex items-baseline gap-5">
        <div className="serif text-text-muted text-sm italic">{dateDisplay}</div>
        <Link
          href="/settings"
          className="mono-label text-text-faint hover:text-text-muted -my-2 py-2 transition-colors"
        >
          Settings
        </Link>
      </div>
    </header>
  );
}
