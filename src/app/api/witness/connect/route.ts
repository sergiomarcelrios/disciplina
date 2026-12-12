import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { WITNESS_PRESET_IDS, type WitnessPresetId } from "@/lib/constants/witness";
import { isSameOrigin } from "@/lib/csrf";
import { connectMockWitness, disconnectWitness, getWitness } from "@/lib/db/witness";

/*
 * POST   /api/witness/connect — connect to a mock preset.
 * DELETE /api/witness/connect — disconnect the current witness.
 * GET    /api/witness/connect — read the witness row (preset + metadata).
 *
 * The four-field privacy-safe projection lives at /api/witness/view
 * (see ../view/route.ts). This endpoint returns the PUBLIC shape —
 * name + handle + presetId + timestamps — which is distinct from the
 * privacy boundary and contains nothing about the signed-in user's
 * own practice.
 */

const connectBody = z.object({
  presetId: z.enum(WITNESS_PRESET_IDS as [WitnessPresetId, ...WitnessPresetId[]]),
});

export async function GET() {
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const witness = await getWitness(auth.userId);
  return NextResponse.json(buildEnvelope(auth, { witness }));
}

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const parsed = connectBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const witness = await connectMockWitness(auth.userId, parsed.data.presetId);
  return NextResponse.json(buildEnvelope(auth, { witness }));
}

export async function DELETE(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  await disconnectWitness(auth.userId);
  return NextResponse.json(buildEnvelope(auth, { ok: true }));
}
