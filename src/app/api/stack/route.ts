import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { STACK_GOAL_IDS } from "@/lib/constants/stack";
import { isSameOrigin } from "@/lib/csrf";
import { endActiveStack, getActiveStack, listStacks, saveStack } from "@/lib/db/stack";
import { supplementSchema } from "@/lib/prompts/stack-design";

/*
 * GET    /api/stack — returns { active, history }
 * POST   /api/stack — persist a generated design as the new active
 *                     stack; closes whatever was active before.
 * DELETE /api/stack — close the active stack without a replacement
 *                     (user just wants to stop supplementing).
 */

const saveBody = z.object({
  goals: z.array(z.enum(STACK_GOAL_IDS as [string, ...string[]])).min(1),
  disclaimer: z.string().min(1).max(500),
  supplements: z.array(supplementSchema).min(1).max(12),
});

export async function GET() {
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const [active, history] = await Promise.all([
    getActiveStack(auth.userId),
    listStacks(auth.userId),
  ]);
  return NextResponse.json(buildEnvelope(auth, { active, history }));
}

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const parsed = saveBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const stack = await saveStack(auth.userId, parsed.data);
  return NextResponse.json(buildEnvelope(auth, { stack }));
}

export async function DELETE(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  await endActiveStack(auth.userId);
  return NextResponse.json(buildEnvelope(auth, { ok: true }));
}
