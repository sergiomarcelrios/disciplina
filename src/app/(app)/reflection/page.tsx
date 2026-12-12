import { redirect } from "next/navigation";

import { ReflectionView } from "@/components/reflection/ReflectionView";
import { getBecomingData } from "@/lib/api/becoming-data";
import { getReflectionData } from "@/lib/api/reflection-data";
import { buildEnvelope, requireAuthContext } from "@/lib/api/server";

/*
 * Reflection page (task 6.15). Server component — SSR-prefetches both
 * reflection-scoped data and becoming-scoped data in parallel, then
 * hands the two envelopes to the client wrapper.
 *
 * Two payloads because each endpoint has its own cached TanStack key
 * (`reflection` and `becoming`). Sharing caches with Becoming means
 * navigating between views is instant — identities + habits stay warm.
 */
export default async function ReflectionPage() {
  const ctx = await requireAuthContext();
  if (!ctx) redirect("/signin");

  const [reflectionData, becomingData] = await Promise.all([
    getReflectionData(ctx),
    getBecomingData(ctx),
  ]);

  return (
    <section className="mx-auto max-w-2xl py-12">
      <ReflectionView
        initialReflection={buildEnvelope(ctx, reflectionData)}
        initialBecoming={buildEnvelope(ctx, becomingData)}
      />
    </section>
  );
}
