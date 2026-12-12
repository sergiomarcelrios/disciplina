import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";

/*
 * Push subscription endpoints (task 8.4).
 *
 *   POST  /api/push/subscribe   Upsert a PushSubscription row by endpoint.
 *                               Body: { endpoint, keys: { p256dh, auth } }
 *   DELETE /api/push/subscribe  Remove by endpoint.
 *
 * Why upsert (not create): a user can re-subscribe from the same
 * browser after clearing permission + re-granting. The browser will
 * hand us the same endpoint; insert would 409 on unique-endpoint.
 * Upsert is idempotent.
 *
 * The `endpoint` is globally unique across users + devices (per the
 * Push API spec). We enforce the user-owns-this check at DELETE time
 * so a client can't unsubscribe a different user's subscription by
 * supplying its endpoint.
 */

export const runtime = "nodejs";

const subscribeBody = z.object({
  endpoint: z.string().url().max(2048),
  keys: z.object({
    p256dh: z.string().min(1).max(512),
    auth: z.string().min(1).max(256),
  }),
});

const unsubscribeBody = z.object({
  endpoint: z.string().url().max(2048),
});

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const input = subscribeBody.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  await prisma.pushSubscription.upsert({
    where: { endpoint: input.data.endpoint },
    create: {
      userId: auth.userId,
      endpoint: input.data.endpoint,
      keys: input.data.keys,
    },
    update: {
      userId: auth.userId,
      keys: input.data.keys,
    },
  });

  return NextResponse.json(buildEnvelope(auth, { ok: true }));
}

export async function DELETE(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const input = unsubscribeBody.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  // Scope by both endpoint AND userId so a compromised client can't
  // unsubscribe another user by guessing their endpoint. `deleteMany`
  // with a zero-match condition returns `{ count: 0 }` silently —
  // that's fine; the user intent ("don't push me here") is satisfied
  // either way.
  await prisma.pushSubscription.deleteMany({
    where: { endpoint: input.data.endpoint, userId: auth.userId },
  });

  return NextResponse.json(buildEnvelope(auth, { ok: true }));
}
