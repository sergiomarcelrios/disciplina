import { NextResponse } from "next/server";
import { z } from "zod";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";
import { R2_BUCKET, getR2Client } from "@/lib/r2/client";

/*
 * PATCH /api/photos/[id]   — update `note` (6.13 lightbox note edit)
 * DELETE /api/photos/[id]  — remove row + R2 object
 *
 * Both routes scope by `where: { id, userId }` so one user's id can't
 * match another user's photo. Prisma's `update`/`delete` throw P2025
 * ("Record not found") when the scoped lookup misses — we map that to
 * 404 instead of leaking the existence of a same-id photo owned by
 * someone else.
 */

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const patchSchema = z.object({
  note: z.string().max(2000),
});

export async function PATCH(req: Request, ctx: RouteContext) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const { id } = await ctx.params;

  const body = await req.json().catch(() => ({}));
  const input = patchSchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const photo = await prisma.photo.update({
      where: { id, userId: auth.userId },
      data: { note: input.data.note.trim() },
      select: { id: true, note: true },
    });
    return NextResponse.json(buildEnvelope(auth, { photo }));
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "P2025") {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    console.warn("[photos PATCH] update failed", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}

export async function DELETE(req: Request, ctx: RouteContext) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const { id } = await ctx.params;

  // Read the storageKey BEFORE deleting the row — we'll need it for
  // the R2 DELETE, and the row's about to be gone.
  let storageKey: string;
  try {
    const row = await prisma.photo.findFirst({
      where: { id, userId: auth.userId },
      select: { storageKey: true },
    });
    if (!row) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    storageKey = row.storageKey;
  } catch (err) {
    console.warn("[photos DELETE] lookup failed", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }

  try {
    await prisma.photo.delete({ where: { id, userId: auth.userId } });
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "P2025") {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    console.warn("[photos DELETE] delete failed", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }

  // Best-effort R2 delete. If it fails we still return 200 — the DB
  // truth is already in sync, and an orphaned R2 object is harmless
  // (won't render anywhere; storageKey not referenced). A background
  // reconciliation job can sweep later if this becomes common.
  try {
    await getR2Client().send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: storageKey }));
  } catch (err) {
    console.warn("[photos DELETE] R2 delete best-effort failed", err, { storageKey });
  }

  return NextResponse.json(buildEnvelope(auth, { ok: true }));
}
