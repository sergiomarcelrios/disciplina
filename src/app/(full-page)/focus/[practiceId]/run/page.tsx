import { notFound } from "next/navigation";

import { FocusRunner } from "@/components/runners/FocusRunner";
import { getFocusPractice } from "@/lib/constants/focus";

/*
 * Full-page focus runner (task 7.3). URL:
 *   /focus/[practiceId]/run?returnTo=habit:<id>
 *
 * The route lives under the (full-page) route group so it opts out of
 * the (app) shell — no Header, no Nav, no max-width container. The
 * runner occupies the full viewport.
 *
 * `practiceId` is resolved against FOCUS_PRACTICES server-side so an
 * unknown id 404s instead of hydrating an empty runner.
 *
 * Using server-side params + searchParams (Next 15+ shape) because
 * the page is still a server component — the client piece is just the
 * FocusRunner itself.
 */

interface PageProps {
  params: Promise<{ practiceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function FocusRunPage({ params, searchParams }: PageProps) {
  const { practiceId } = await params;
  const search = await searchParams;
  const practice = getFocusPractice(practiceId);
  if (!practice) notFound();

  const returnToRaw = search.returnTo;
  const returnTo = Array.isArray(returnToRaw) ? (returnToRaw[0] ?? null) : (returnToRaw ?? null);

  return <FocusRunner practice={practice} returnTo={returnTo} />;
}
