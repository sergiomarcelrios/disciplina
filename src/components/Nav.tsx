"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/*
 * Six-tab navigation matching the prototype's ordering (Today / Focus /
 * This Week / Becoming / Practice / Reflection) per ARCHITECTURE.md §2.
 *
 * Client component because active-tab styling depends on `usePathname()`.
 * Layout remains server-rendered; only this Nav island needs client JS.
 *
 * Active match treats nested routes as active (e.g. `/focus/box-breathing`
 * highlights the Focus tab) so the P7 runner routes don't break the nav.
 */

const TABS = [
  { href: "/today", label: "Today" },
  { href: "/focus", label: "Focus" },
  { href: "/this-week", label: "This Week" },
  { href: "/becoming", label: "Becoming" },
  { href: "/practice", label: "Practice" },
  { href: "/reflection", label: "Reflection" },
] as const;

export function Nav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Primary" className="border-rule flex flex-wrap gap-x-7 gap-y-2 border-b">
      {TABS.map((tab) => {
        const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`mono-label relative pb-4 transition-colors ${
              active ? "text-text" : "text-text-faint hover:text-text-muted"
            }`}
          >
            {tab.label}
            {active && (
              <span aria-hidden className="bg-accent absolute right-0 bottom-[-1px] left-0 h-px" />
            )}
          </Link>
        );
      })}
    </nav>
  );
}
