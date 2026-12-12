import { redirect } from "next/navigation";

import { BecomingClient } from "@/components/becoming";
import { getBecomingData } from "@/lib/api/becoming-data";
import { buildEnvelope, requireAuthContext } from "@/lib/api/server";

/*
 * Becoming page (server component, tasks 5.2 + 5.4).
 *
 * Same SSR-prefetch pattern as TodayPage: fetch the assembled BecomingData
 * server-side, wrap in the D14 envelope, hand it to the client wrapper
 * as `initialData`. TanStack Query's `initialDataUpdatedAt` defers the
 * background refetch until the envelope ages out, avoiding a no-op
 * round-trip on every mount.
 *
 * The client wrapper (BecomingClient) owns the NewIdentityModal mount —
 * keeps IdentitiesView free of the AI-mutation hook chain.
 */
export default async function BecomingPage() {
  const ctx = await requireAuthContext();
  if (!ctx) redirect("/signin");

  const data = await getBecomingData(ctx);
  const envelope = buildEnvelope(ctx, data);

  return (
    <section className="mx-auto max-w-2xl py-12">
      <BecomingClient initialData={envelope} />
    </section>
  );
}
