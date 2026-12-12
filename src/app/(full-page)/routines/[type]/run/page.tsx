import { notFound, redirect } from "next/navigation";

import { RoutineRunner } from "@/components/runners/RoutineRunner";
import { requireAuthContext } from "@/lib/api/server";
import { getRoutine } from "@/lib/db/routine";
import { routineTypeSchema } from "@/lib/schemas/routine";

/*
 * Full-page routine runner (task 9.1). URL:
 *   /routines/[type]/run   (type in {"morning","evening"})
 *
 * Same (full-page) group as the FocusRunner — opts out of the (app)
 * shell so the runner owns the viewport. Auth-gated at the page level
 * because it reads DB directly; an unauth'd hit bounces to /signin.
 * An unknown type 404s rather than hydrating an empty runner.
 */

interface PageProps {
  params: Promise<{ type: string }>;
}

export default async function RoutineRunPage({ params }: PageProps) {
  const auth = await requireAuthContext();
  if (!auth) redirect("/signin");

  const { type: rawType } = await params;
  const parsed = routineTypeSchema.safeParse(rawType);
  if (!parsed.success) notFound();

  const routine = await getRoutine(auth.userId, parsed.data);
  if (!routine || routine.steps.length === 0) notFound();

  return <RoutineRunner routine={routine} />;
}
