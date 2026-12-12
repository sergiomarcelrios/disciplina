import { redirect } from "next/navigation";

import { TodayView } from "@/components/today";
import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { getTodayData } from "@/lib/api/today-data";

/*
 * Today page (server component).
 *
 * Fetches the user's habits + week-of logs server-side, wraps them in the
 * D14 envelope, and hands the envelope to the client `<TodayView>` as
 * `initialData` so TanStack Query hydrates without a loading flash.
 *
 * The (app) layout already redirects unauthenticated callers, so getting
 * here without a session is a defense-in-depth case — handled the same way.
 */
export default async function TodayPage() {
  const ctx = await requireAuthContext();
  if (!ctx) redirect("/signin");

  const data = await getTodayData(ctx);
  const envelope = buildEnvelope(ctx, data);

  return <TodayView initialData={envelope} />;
}
