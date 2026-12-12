import "server-only";

import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import sharp from "sharp";

import { prisma } from "@/lib/db/prisma";
import { R2_BUCKET, getR2Client } from "@/lib/r2/client";

import { inngest } from "../client";

/*
 * Photo thumbnail generator (completes task 6.12 done-criteria).
 *
 * Triggered by `photo.uploaded` events emitted from POST /api/photos.
 * Downloads the full-size R2 object, resizes to 400px max edge via
 * sharp, re-encodes at q=0.8, uploads to a sibling key with a `.thumb`
 * suffix, and writes `Photo.thumbnailKey`.
 *
 * Why 400px: UI grid cells are ≤ 280px across on mobile retina; 400px
 * leaves headroom without fetching the 1200px full image. Bandwidth
 * delta is ~6× on typical photos.
 *
 * Why offload vs inline-on-upload:
 *   - sharp cold-start on serverless is ~200ms; a 2MB photo resize
 *     is another ~500ms. Blocking the upload response for that makes
 *     the UX feel slower than it needs to be.
 *   - Inngest handles the retry, observability, and at-least-once
 *     guarantee for free.
 *
 * Step boundaries: fetch → resize → upload → persist. Each is a step
 * so Inngest retries the specific failure (e.g. a transient R2 PUT
 * blip doesn't re-run the resize).
 */

const THUMBNAIL_MAX_DIM = 400;
const THUMBNAIL_JPEG_QUALITY = 80;

export const generatePhotoThumbnail = inngest.createFunction(
  {
    id: "photo-generate-thumbnail",
    // Per-photo concurrency — reasonable cap so a bulk-import burst
    // doesn't starve R2 bandwidth. 5 is small; tune upward later.
    concurrency: { limit: 5 },
    triggers: [{ event: "photo.uploaded" }],
  },
  async ({ event, step, logger }) => {
    const { photoId, userId, storageKey } = event.data as {
      photoId: string;
      userId: string;
      storageKey: string;
    };

    // Compose the thumbnail key from the source key — replace .jpg
    // with .thumb.jpg. Keeps thumbs adjacent to originals in the
    // bucket listing, which makes the R2 dashboard legible.
    const thumbnailKey = storageKey.replace(/\.jpg$/i, ".thumb.jpg");

    // ── 1. Fetch original bytes ──────────────────────────────
    const originalBytes = await step.run("fetch-original", async () => {
      const res = await getR2Client().send(
        new GetObjectCommand({ Bucket: R2_BUCKET, Key: storageKey }),
      );
      if (!res.Body) throw new Error("R2 GET returned empty body");
      const chunks: Uint8Array[] = [];
      // @ts-expect-error Body is a streamable; AsyncIterable in Node 18+.
      for await (const chunk of res.Body) {
        chunks.push(chunk as Uint8Array);
      }
      const buffer = Buffer.concat(chunks);
      return { base64: buffer.toString("base64"), byteLength: buffer.byteLength };
    });

    logger.info(`[photo-thumb] fetched ${originalBytes.byteLength}B for ${photoId}`);

    // ── 2. Resize + re-encode ────────────────────────────────
    const thumbnailBase64 = await step.run("resize", async () => {
      const input = Buffer.from(originalBytes.base64, "base64");
      const output = await sharp(input)
        .rotate() // apply any latent EXIF orientation (though we stripped it)
        .resize({
          width: THUMBNAIL_MAX_DIM,
          height: THUMBNAIL_MAX_DIM,
          fit: "inside",
          withoutEnlargement: true,
        })
        .jpeg({ quality: THUMBNAIL_JPEG_QUALITY, progressive: true })
        .toBuffer();
      return output.toString("base64");
    });

    // ── 3. Upload thumbnail to R2 ────────────────────────────
    await step.run("upload-thumbnail", async () => {
      const body = Buffer.from(thumbnailBase64, "base64");
      await getR2Client().send(
        new PutObjectCommand({
          Bucket: R2_BUCKET,
          Key: thumbnailKey,
          Body: body,
          ContentType: "image/jpeg",
        }),
      );
    });

    // ── 4. Persist thumbnailKey on the Photo row ─────────────
    await step.run("persist", async () => {
      await prisma.photo.update({
        where: { id: photoId, userId },
        data: { thumbnailKey },
      });
    });

    return { photoId, thumbnailKey };
  },
);
