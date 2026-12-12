import { NextResponse } from "next/server";
import { z } from "zod";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/db/prisma";
import { dateKeyFor } from "@/lib/helpers/dates";
import { inngest } from "@/lib/inngest/client";
import { photoKeyFor, presignedGetUrl, r2ObjectExists } from "@/lib/r2/client";

/*
 * POST /api/photos (task 6.12)
 *   Body: { photoId, note?, takenAt }
 *
 *   - photoId came from POST /api/photos/upload-url; we reconstitute
 *     the storageKey from the authenticated userId so a malicious
 *     client can't register an arbitrary key they don't own.
 *   - r2ObjectExists verifies the PUT landed before we write the
 *     metadata row — an orphaned DB row pointing at a missing key is
 *     worse than a missing row pointing at a dead key, because the UI
 *     would render a broken <img>.
 *
 * GET /api/photos
 *   Returns the user's photos, each with a short-lived signed GET URL
 *   for direct <img src> consumption. The URL TTL matches the upload
 *   side so a copy-paste of a signed URL doesn't outlive a deletion.
 *
 * Storage layout: photos/{userId}/{photoId}.jpg — enforced by
 * photoKeyFor, which is the ONLY way this route constructs keys.
 */

export const runtime = "nodejs";

const postBodySchema = z.object({
  photoId: z.string().min(1).max(64),
  note: z.string().max(2000).optional(),
  takenAt: z.string().datetime(),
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
  const input = postBodySchema.safeParse(body);
  if (!input.success) {
    return NextResponse.json(
      { error: "validation", details: input.error.flatten() },
      { status: 400 },
    );
  }

  const storageKey = photoKeyFor(auth.userId, input.data.photoId);

  let exists: boolean;
  try {
    exists = await r2ObjectExists(storageKey);
  } catch (err) {
    console.warn("[photos POST] r2ObjectExists failed", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
  if (!exists) {
    return NextResponse.json({ error: "upload_not_found" }, { status: 404 });
  }

  const takenAt = new Date(input.data.takenAt);
  const dateKey = dateKeyFor(takenAt, auth.timezone);

  try {
    const photo = await prisma.photo.create({
      data: {
        id: input.data.photoId,
        userId: auth.userId,
        storageKey,
        note: input.data.note?.trim() ?? "",
        takenAt,
        dateKey,
      },
      select: {
        id: true,
        storageKey: true,
        note: true,
        takenAt: true,
        dateKey: true,
      },
    });

    // Fire-and-forget: trigger the thumbnail job. If Inngest is down,
    // the photo is still registered — the thumbnail just lags. We do
    // NOT await the send response in an app-facing route; failure is
    // logged but doesn't fail the POST.
    inngest
      .send({
        name: "photo.uploaded",
        data: { photoId: photo.id, userId: auth.userId, storageKey },
      })
      .catch((err) => {
        console.warn("[photos POST] inngest.send failed", err);
      });

    return NextResponse.json(buildEnvelope(auth, { photo }));
  } catch (err) {
    // P2002 means the photoId is already taken — a duplicate submit.
    // Treat as success is wrong (could hide a real id collision); 409.
    const code = (err as { code?: string }).code;
    if (code === "P2002") {
      return NextResponse.json({ error: "already_exists" }, { status: 409 });
    }
    console.warn("[photos POST] create failed", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}

export interface PhotoListItem {
  id: string;
  note: string;
  takenAt: string;
  dateKey: string;
  /** Presigned GET URL for the full-size image (used in the lightbox). */
  displayUrl: string;
  /**
   * Presigned GET URL for the 400px thumbnail. Null when the Inngest
   * job hasn't generated it yet (just-uploaded photos render the full
   * image in the grid until the thumb lands).
   */
  thumbnailUrl: string | null;
}

export async function GET() {
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const rows = await prisma.photo.findMany({
    where: { userId: auth.userId },
    orderBy: { takenAt: "desc" },
    select: {
      id: true,
      storageKey: true,
      thumbnailKey: true,
      note: true,
      takenAt: true,
      dateKey: true,
    },
  });

  // Fan out the presign calls in parallel — each is a signature
  // computation, not a network hop. Serial would add a handful of ms
  // per photo on large collections.
  const photos: PhotoListItem[] = await Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      note: r.note,
      takenAt: r.takenAt.toISOString(),
      dateKey: r.dateKey,
      displayUrl: await presignedGetUrl({ key: r.storageKey }),
      thumbnailUrl: r.thumbnailKey ? await presignedGetUrl({ key: r.thumbnailKey }) : null,
    })),
  );

  return NextResponse.json(buildEnvelope(auth, { photos }));
}
