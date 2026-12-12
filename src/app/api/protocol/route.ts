import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { PROTOCOL_TYPE_IDS } from "@/lib/constants/protocol";
import { isSameOrigin } from "@/lib/csrf";
import {
  completeActiveProtocol,
  getActiveProtocol,
  listProtocols,
  saveProtocol,
} from "@/lib/db/protocol";
import { protocolDesignResponseSchema } from "@/lib/prompts/protocol-design";

/*
 * GET    /api/protocol — { active, history }
 * POST   /api/protocol — activate a design as the new protocol
 *                        (archives the prior active row in-transaction).
 * DELETE /api/protocol — close the active protocol (completedAt = now).
 */

const saveBody = z.object({
  typeId: z.enum(PROTOCOL_TYPE_IDS as [string, ...string[]]),
  durationDays: z.number().int().min(1).max(365),
  design: protocolDesignResponseSchema,
  situation: z.string().max(2000).default(""),
});

export async function GET() {
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const [active, history] = await Promise.all([
    getActiveProtocol(auth.userId),
    listProtocols(auth.userId),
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

  const protocol = await saveProtocol(auth.userId, {
    type: parsed.data.typeId,
    durationDays: parsed.data.durationDays,
    design: parsed.data.design,
    situation: parsed.data.situation,
  });
  return NextResponse.json(buildEnvelope(auth, { protocol }));
}

export async function DELETE(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  await completeActiveProtocol(auth.userId);
  return NextResponse.json(buildEnvelope(auth, { ok: true }));
}
