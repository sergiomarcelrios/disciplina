import { QueryProvider } from "@/components/providers/QueryProvider";

/*
 * Onboarding-only layout.
 *
 * Provides QueryProvider so the OnboardingFlow's mutation hooks
 * (useOnboardingSynthesis, useOnboardingCommit) have a QueryClient
 * in scope. Deliberately skips the app shell (Header + Nav) — the
 * onboarding surface should be the only thing on screen, with no
 * easy escape hatch to /today / /becoming / /focus before the user
 * has a profile.
 *
 * Auth is enforced at two layers:
 *   1. Middleware (presence-only cookie check) bounces unauth'd users
 *      to /signin?callbackUrl=/onboarding.
 *   2. /onboarding/page.tsx calls requireAuthContext + does its own
 *      "already onboarded → /today" redirect.
 * No need to re-auth here.
 */
export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return <QueryProvider>{children}</QueryProvider>;
}
