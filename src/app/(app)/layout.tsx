import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import { ClientOnly } from "@/components/ClientOnly";
import { Header } from "@/components/Header";
import { IOSInstallCoachmark } from "@/components/IOSInstallCoachmark";
import { Nav } from "@/components/Nav";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { ServiceWorkerRegistrar } from "@/components/ServiceWorkerRegistrar";
import { TimezoneSync } from "@/components/TimezoneSync";

/*
 * Authenticated app shell.
 *
 * Server component: fetches the session, double-checks the auth gate
 * (middleware already protects this segment, this is defense in depth),
 * resolves the user's timezone for the Header, and gates onboarding —
 * un-onboarded users (no profile OR profile.completedAt is null AND
 * not skipped) are bounced to /onboarding before they can reach any
 * (app) route (5.14).
 *
 * Why the onboarding check lives here, not in middleware: middleware
 * runs in the Edge runtime where Prisma isn't available. Our session
 * cookie is an opaque DB session ID (per the locked decision in
 * middleware.ts — JWT sessions can't be revoked server-side). So the
 * authoritative profile lookup needs Node + Prisma, which is exactly
 * what the layout already does. One extra select on a query that's
 * already running.
 *
 * The shell wraps every /app/* page in QueryProvider so per-tab hooks
 * can useQuery without per-page boilerplate.
 */

const FALLBACK_TIMEZONE = "America/Los_Angeles";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/signin");
  }

  const userRow = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      timezone: true,
      // Profile gate: needsOnboarding when profile is missing OR
      // (completedAt is null AND skipped is false). `migrated` users
      // (those who predate the onboarding feature) get implicit
      // completedAt at migration time so they bypass the gate.
      profile: { select: { completedAt: true, skipped: true } },
    },
  });
  const timezone = userRow?.timezone ?? FALLBACK_TIMEZONE;

  const profile = userRow?.profile;
  const needsOnboarding = !profile || (profile.completedAt === null && !profile.skipped);
  if (needsOnboarding) {
    redirect("/onboarding");
  }

  return (
    <QueryProvider>
      <div className="mx-auto flex min-h-screen max-w-3xl flex-col px-6 pt-12 pb-32">
        <Header timezone={timezone} />
        <div className="mt-8">
          <Nav />
        </div>
        <main className="mt-10 flex-1">{children}</main>
      </div>
      {/* Register the push service worker exactly once per session,
          browser-side only. IOSInstallCoachmark renders a one-time
          Add-to-Home-Screen hint for iOS Safari users who haven't
          installed yet — a prerequisite for Web Push on iOS.
          TimezoneSync reconciles `User.timezone` with the browser's
          resolved zone so scheduled reminders fire at the wall-clock
          time the user meant. */}
      <ClientOnly>
        <ServiceWorkerRegistrar />
        <IOSInstallCoachmark />
        <TimezoneSync storedTimezone={timezone} />
      </ClientOnly>
    </QueryProvider>
  );
}
