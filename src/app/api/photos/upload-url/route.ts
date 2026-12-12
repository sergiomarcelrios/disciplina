import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { buildEnvelope, requireAuthContext } from "@/lib/api/server";
import { isSameOrigin } from "@/lib/csrf";
import { photoKeyFor, presignedPutUrl } from "@/lib/r2/client";

/*
 * POST /api/photos/upload-url (task 6.11)
 *
 * Issues a presigned PUT URL so the client can upload JPEG bytes
 * directly to R2 without traversing our Vercel function runtime.
 *
 * Returns:
 *   {
 *     photoId: string,     // caller holds this; passes to POST /api/photos
 *     storageKey: string,  // canonical R2 key photos/{userId}/{photoId}.jpg
 *     uploadUrl: string,   // presigned PUT, 5-min TTL
 *     contentType: string, // client MUST PUT with exactly this Content-Type
 *   }
 *
 * Security model:
 *   - No DB write here — if the upload never happens, nothing is
 *     persisted. The photoId is a one-shot token; the corresponding
 *     Photo row isn't created until POST /api/photos HEADs the object
 *     and confirms it landed.
 *   - storageKey is derived server-side from `auth.userId`, so a
 *     compromised client can't PUT into another user's prefix.
 *   - Photo.id is stored as a UUID rather than the schema's default
 *     cuid. Intentional: Prisma's cuid generator runs only on row
 *     create, and we need the id BEFORE the row exists (to compose
 *     the storageKey sent in the signed URL). Either format is a
 *     valid String id; no foreign keys reference Photo.id.
 */

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = await requireAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const photoId = randomUUID();
  const storageKey = photoKeyFor(auth.userId, photoId);

  let uploadUrl: string;
  try {
    uploadUrl = await presignedPutUrl({ key: storageKey });
  } catch (err) {
    console.warn("[photos/upload-url] R2 presign failed", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }

  return NextResponse.json(
    buildEnvelope(auth, {
      photoId,
      storageKey,
      uploadUrl,
      contentType: "image/jpeg",
    }),
  );
}
