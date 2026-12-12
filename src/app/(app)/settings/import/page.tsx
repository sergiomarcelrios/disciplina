import { redirect } from "next/navigation";

import { ImportView } from "@/components/settings/ImportView";
import { requireAuthContext } from "@/lib/api/server";
import { prisma } from "@/lib/db/prisma";

/*
 * Settings → Import (task 12a).
 *
 * Server component: resolves auth and a single signal about whether
 * the account is "fresh" — we use the presence of any identities or
 * habits as a proxy. The import is merge-create (never wipes), so a
 * fresh account is the ergonomic path; we surface a visible warning
 * on a non-fresh account rather than silently doubling rows up.
 */
export default async function ImportSettingsPage() {
  const ctx = await requireAuthContext();
  if (!ctx) redirect("/signin");

  const [identityCount, habitCount] = await Promise.all([
    prisma.identity.count({ where: { userId: ctx.userId } }),
    prisma.habit.count({ where: { userId: ctx.userId } }),
  ]);

  const accountLooksFresh = identityCount === 0 && habitCount === 0;

  return <ImportView accountLooksFresh={accountLooksFresh} />;
}
