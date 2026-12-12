import { redirect } from "next/navigation";

import { PracticeView } from "@/components/practice/PracticeView";
import { requireAuthContext } from "@/lib/api/server";

/*
 * Practice tab (task 9.8). Auth-gated server component that hands off
 * to the client `<PracticeView>`. All downstream data (routines,
 * vitals, witness, protocol, stack, bloodwork) is loaded client-side
 * by the individual section hooks — no single prefetch envelope,
 * because every section has its own React Query cache key and
 * invalidation semantics.
 */

export default async function PracticePage() {
  const auth = await requireAuthContext();
  if (!auth) redirect("/signin");

  return (
    <section className="mx-auto max-w-2xl py-12">
      <PracticeView />
    </section>
  );
}
