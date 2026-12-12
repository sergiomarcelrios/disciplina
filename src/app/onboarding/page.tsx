import { redirect } from "next/navigation";

import { OnboardingFlow } from "@/components/onboarding";
import { requireAuthContext } from "@/lib/api/server";
import { prisma } from "@/lib/db/prisma";
import { onboardingConversationSchema, type OnboardingMessage } from "@/lib/schemas/onboarding";

/*
 * /onboarding page (task 5.9).
 *
 * Server component. Authenticates, loads the persisted
 * UserProfile.conversation if any (so a refresh mid-interview resumes
 * cleanly), and hands the array to OnboardingFlow as
 * `initialConversation`.
 *
 * The middleware gate (task 5.14, Session C) eventually redirects
 * un-onboarded users TO this route; for now any authenticated user
 * can visit. Already-completed users are bounced to /today so a
 * refresh post-completion doesn't drop them back into the interview.
 */

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const ctx = await requireAuthContext();
  if (!ctx) redirect("/signin");

  const profile = await prisma.userProfile.findUnique({
    where: { userId: ctx.userId },
    select: { conversation: true, completedAt: true, skipped: true },
  });

  // Already onboarded (completed or explicitly skipped) → bounce to
  // the main app. Re-running onboarding will be available later via a
  // "Redo onboarding" affordance in Profile (5.15 / Phase 6).
  if (profile?.completedAt || profile?.skipped) {
    redirect("/today");
  }

  // Parse the persisted conversation — Prisma returns it as JsonValue.
  // If it's malformed (shouldn't happen, but be defensive), start fresh
  // rather than blow up the page.
  let initialConversation: OnboardingMessage[] = [];
  if (profile?.conversation != null) {
    const parsed = onboardingConversationSchema.safeParse(profile.conversation);
    if (parsed.success) {
      initialConversation = parsed.data;
    }
  }

  return <OnboardingFlow initialConversation={initialConversation} />;
}
