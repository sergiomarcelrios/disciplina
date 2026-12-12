import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { HEALTH_PROVIDER_IDS, type HealthProviderId } from "@/lib/constants/health";
import { isSameOrigin } from "@/lib/csrf";
import { connectMockProvider, disconnectProvider, getHealthState } from "@/lib/db/health";

/*
 * GET  /api/health                 — read the connected-providers + merged DailyMetric state
 * POST /api/health                 — connect a mock provider (body: { providerId })
 * DELETE /api/health?provider=id   — disconnect a provider, strip its contributions
 *
 * All three go through the same envelope + auth pattern the rest of the
 * app uses. No client-facing mutation rate limiting — health-integration
 * writes are user-initiated and rare.
 */

const connectBody = z.object({
  providerId: z.enum(HEALTH_PROVIDER_IDS as [HealthProviderId, ...HealthProviderId[]]),
});

export async function GET() {
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const state = await getHealthState(auth.userId, auth.timezone);
  return NextResponse.json(buildEnvelope(auth, state));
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

  const state = await connectMockProvider(auth.userId, parsed.data.providerId, auth.timezone);
  return NextResponse.json(buildEnvelope(auth, state));
}

export async function DELETE(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const url = new URL(req.url);
  const providerId = url.searchParams.get("provider");
  const parsed = connectBody.safeParse({ providerId });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const state = await disconnectProvider(auth.userId, parsed.data.providerId, auth.timezone);
  return NextResponse.json(buildEnvelope(auth, state));
}
