import { redirect } from "next/navigation";

import { NotificationSettingsView } from "@/components/settings/NotificationSettingsView";
import { requireAuthContext } from "@/lib/api/server";
import { toHabitDto } from "@/lib/api/today-data";
import { prisma } from "@/lib/db/prisma";

/*
 * Notification settings page (task 8.9). Server component: prefetch
 * current preferences + habit list so the view hydrates without a
 * spinner, then hand both to the client component for editing.
 *
 * Why prefetch both here: habits live in /api/becoming with more
 * fields than we need for the opt-out checkbox list. Fetching them
 * directly keeps the request tight.
 */
export default async function NotificationSettingsPage() {
  const ctx = await requireAuthContext();
  if (!ctx) redirect("/signin");

  const [prefsRow, habitRows] = await Promise.all([
    prisma.notificationPreferences.findUnique({
      where: { userId: ctx.userId },
      select: {
        enabled: true,
        quietHoursStart: true,
        quietHoursEnd: true,
        perHabitOptOut: true,
      },
    }),
    prisma.habit.findMany({
      where: { userId: ctx.userId },
      include: {
        identities: {
          include: { identity: true },
          orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
        },
      },
      orderBy: [{ pausedAt: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  const preferences = prefsRow ?? {
    enabled: true,
    quietHoursStart: null,
    quietHoursEnd: null,
    perHabitOptOut: [] as string[],
  };

  const habits = habitRows.map((h) => toHabitDto(h));

  return <NotificationSettingsView initialPreferences={preferences} habits={habits} />;
}
