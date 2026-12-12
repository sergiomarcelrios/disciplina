import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { QueryProvider } from "@/components/providers/QueryProvider";

/*
 * Full-page layout — opts out of the (app) shell (no Header, no Nav,
 * no max-width container). Used by surfaces that take over the viewport,
 * starting with the FocusRunner at /focus/[practiceId]/run.
 *
 * Same auth gate as (app)/layout.tsx so the middleware + layout
 * agreement stays consistent. We deliberately skip the onboarding
 * gate here: a user halfway through onboarding who taps a deep link
 * to /focus/box_breath/run should be allowed to run it (it's a
 * standalone, self-contained experience) rather than being yanked
 * back to the onboarding flow. Onboarding-gated pages only live
 * under (app).
 *
 * QueryProvider stays because our runner uses TanStack Query via
 * usePhotoMutations-style hooks — well, not today, but consistent
 * with every other mounted React tree in the app.
 */
export default async function FullPageLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/signin");
  }
  return <QueryProvider>{children}</QueryProvider>;
}
