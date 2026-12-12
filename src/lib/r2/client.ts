import "server-only";

import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { env } from "@/lib/env";

/*
 * Cloudflare R2 client (task 6.11). R2 speaks the S3 API, so we use
 * AWS SDK v3 pointed at the account-scoped R2 endpoint.
 *
 * Why "auto" for region: R2 is a single global surface; AWS SDK
 * insists on a region string for SigV4, and R2 accepts any value.
 * "auto" is the idiomatic choice per Cloudflare's docs.
 *
 * Direct upload flow (6.12):
 *   1. Client hits POST /api/photos/upload-url, gets back a presigned
 *      PUT URL + the canonical storage key.
 *   2. Client PUTs the JPEG straight to R2 — bytes never traverse our
 *      API routes, which keeps Vercel function invocations small + fast.
 *   3. Client hits POST /api/photos with {storageKey, note, takenAt}.
 *      That route HEADs the object to confirm it landed before writing
 *      the Photo metadata row.
 *
 * Display flow (6.13):
 *   - presignedGetUrl() makes short-lived GET URLs for the <img src>.
 *     5-minute TTL balances cache-ability with revocation latency: a
 *     user who deletes a photo sees it disappear within 5 minutes even
 *     if a browser cached the URL.
 */

let _client: S3Client | null = null;

/** Lazy singleton so module import has no side effects (matches claude/client.ts). */
export function getR2Client(): S3Client {
  if (_client) return _client;
  _client = new S3Client({
    region: "auto",
    endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    },
  });
  return _client;
}

/** Test hook. Never called from app code. */
export function _resetR2ClientForTests(next?: S3Client): void {
  _client = next ?? null;
}

export const R2_BUCKET = env.R2_BUCKET_NAME;

/**
 * Canonical R2 object key for a user's photo. Keeps photos namespaced
 * by user so an accidental listing can never leak cross-tenant data,
 * and so per-user-delete cascades stay scoped to one prefix.
 *
 * `.jpg` extension is enforced — the upload flow always re-encodes to
 * JPEG on the client (for EXIF stripping), so storing the correct
 * extension makes the bucket legible in the R2 dashboard.
 */
export function photoKeyFor(userId: string, photoId: string): string {
  return `photos/${userId}/${photoId}.jpg`;
}

export interface PresignedPutOptions {
  key: string;
  /** Defaults to image/jpeg — the only content type the upload flow emits. */
  contentType?: string;
  /** Presigned URL TTL in seconds. Defaults to 5 minutes. */
  expiresIn?: number;
}

/**
 * Presigned PUT URL — the client uploads the JPEG bytes directly to
 * this URL. The signed URL encodes the method, bucket, key, and a
 * `Content-Type` header constraint so a client can't swap the payload
 * type after we've signed the URL.
 */
export async function presignedPutUrl(options: PresignedPutOptions): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: R2_BUCKET,
    Key: options.key,
    ContentType: options.contentType ?? "image/jpeg",
  });
  return getSignedUrl(getR2Client(), command, {
    expiresIn: options.expiresIn ?? 300,
  });
}

export interface PresignedGetOptions {
  key: string;
  /** Defaults to 5 minutes — matches the upload URL TTL. */
  expiresIn?: number;
}

/**
 * Presigned GET URL — for <img src>. Short-lived so a deleted photo
 * disappears quickly even if a browser has the URL cached.
 */
export async function presignedGetUrl(options: PresignedGetOptions): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: R2_BUCKET,
    Key: options.key,
  });
  return getSignedUrl(getR2Client(), command, {
    expiresIn: options.expiresIn ?? 300,
  });
}

/**
 * Verify an object exists in the bucket. Used by POST /api/photos to
 * confirm the client's upload actually landed before we write the
 * Photo metadata row — otherwise a dropped upload would leave an
 * orphaned DB row pointing at a missing key.
 */
export async function r2ObjectExists(key: string): Promise<boolean> {
  try {
    await getR2Client().send(
      new HeadObjectCommand({
        Bucket: R2_BUCKET,
        Key: key,
      }),
    );
    return true;
  } catch (err) {
    // SDK throws NotFound when the object doesn't exist. Any other
    // error (403, network) is worth surfacing — the caller should
    // distinguish "does not exist" from "can't check".
    const name = (err as { name?: string }).name;
    if (name === "NotFound" || name === "NoSuchKey") return false;
    throw err;
  }
}
