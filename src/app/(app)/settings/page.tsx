import Link from "next/link";
import { redirect } from "next/navigation";

import { requireAuthContext } from "@/lib/api/server";

/*
 * Settings hub (task 12a.3 + companion).
 *
 * A small landing page that lists every settings sub-page the app
 * ships. Kept intentionally minimal — each sub-page is self-contained,
 * so this is more a table of contents than a config dashboard. New
 * settings pages (legal, export history, timezone override) get one
 * more row here.
 */
const ENTRIES = [
  {
    href: "/settings/notifications",
    title: "Notifications",
    blurb: "Daily quiet hours, per-habit opt-outs, push delivery.",
  },
  {
    href: "/settings/import",
    title: "Import",
    blurb: "Bring data over from a prototype export.",
  },
] as const;

export default async function SettingsHub() {
  const ctx = await requireAuthContext();
  if (!ctx) redirect("/signin");

  return (
    <div className="mx-auto max-w-[680px] px-6 py-12">
      <div className="mono-label text-accent mb-3">Settings</div>
      <h1 className="serif text-3xl font-light tracking-tight">Settings</h1>
      <ul className="mt-8 space-y-0">
        {ENTRIES.map((e) => (
          <li key={e.href} className="border-rule border-b last:border-b-0">
            <Link
              href={e.href}
              className="group flex items-baseline justify-between py-4 no-underline"
            >
              <div>
                <div className="serif text-text text-lg">{e.title}</div>
                <div className="serif text-text-muted mt-1 text-sm italic">{e.blurb}</div>
              </div>
              <span className="mono-label text-text-faint group-hover:text-accent transition-colors">
                →
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
