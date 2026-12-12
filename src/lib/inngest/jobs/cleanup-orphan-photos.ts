import "server-only";

import { DeleteObjectsCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";

import { prisma } from "@/lib/db/prisma";
import { R2_BUCKET, getR2Client } from "@/lib/r2/client";
import { reconcileOrphans, type R2ObjectSummary } from "@/lib/r2/cleanup";

import { inngest } from "../client";

/*
 * Nightly orphan-blob cleanup (task 11a.3).
 *
 * Runs at 04:30 UTC daily — one instance at a time. Three steps:
 *   1. `list-bucket`  — paginate through every key under `photos/` in R2.
 *   2. `list-known`   — read the union of Photo.storageKey +
 *                       Photo.thumbnailKey across every user.
 *   3. `delete`       — reconcile, delete everything unknown AND older
 *                       than 24h in batches of up to 1000.
 *
 * Why 24h: the HEAD check in POST /api/photos confirms the upload
 * landed before we persist the Photo row, but a client that drops its
 * connection mid-flow leaves an orphan blob. 24h is well past any
 * retry the client would do.
 *
 * Concurrency cap stays at 1 — serial is fine for a nightly job over a
 * single bucket, and Inngest's free-plan per-function ceiling is 5
 * (see memory/project_inngest_sync.md).
 */

const PAGE_SIZE = 1000;
const DELETE_BATCH_SIZE = 1000;

export const cleanupOrphanPhotos = inngest.createFunction(
  {
    id: "photo-cleanup-orphan-blobs",
    concurrency: 1,
    triggers: [{ cron: "TZ=UTC 30 4 * * *" }],
  },
  async ({ step, logger }) => {
    // Inngest's step.run JSON-serializes return values — Date round-trips
    // as a string, breaking the R2ObjectSummary shape. We return epoch
    // millis from the step and rehydrate into Date here.
    const bucketObjectsWire = await step.run("list-bucket", async () => {
      const out: { key: string; lastModifiedMs: number }[] = [];
      const client = getR2Client();
      let continuationToken: string | undefined;
      // S3 ListObjectsV2 returns up to PAGE_SIZE per call. We loop
      // until IsTruncated=false; in practice one or two pages per
      // nightly run for a single-user deployment.
      for (;;) {
        const resp = await client.send(
          new ListObjectsV2Command({
            Bucket: R2_BUCKET,
            Prefix: "photos/",
            MaxKeys: PAGE_SIZE,
            ContinuationToken: continuationToken,
          }),
        );
        for (const item of resp.Contents ?? []) {
          if (!item.Key || !item.LastModified) continue;
          out.push({
            key: item.Key,
            lastModifiedMs: new Date(item.LastModified).getTime(),
          });
        }
        if (!resp.IsTruncated) break;
        continuationToken = resp.NextContinuationToken;
      }
      return out;
    });
    const bucketObjects: R2ObjectSummary[] = bucketObjectsWire.map((o) => ({
      key: o.key,
      lastModified: new Date(o.lastModifiedMs),
    }));

    const knownKeyList = await step.run("list-known", async () => {
      const rows = await prisma.photo.findMany({
        select: { storageKey: true, thumbnailKey: true },
      });
      const keys = new Set<string>();
      for (const r of rows) {
        if (r.storageKey) keys.add(r.storageKey);
        if (r.thumbnailKey) keys.add(r.thumbnailKey);
      }
      return Array.from(keys);
    });

    const orphans = reconcileOrphans(bucketObjects, new Set(knownKeyList));

    logger.info(
      `[cleanup-orphan-photos] bucket=${bucketObjects.length} known=${knownKeyList.length} orphans=${orphans.length}`,
    );

    if (orphans.length === 0) return { deleted: 0 };

    const deleted = await step.run("delete-orphans", async () => {
      const client = getR2Client();
      let total = 0;
      for (let i = 0; i < orphans.length; i += DELETE_BATCH_SIZE) {
        const batch = orphans.slice(i, i + DELETE_BATCH_SIZE);
        const resp = await client.send(
          new DeleteObjectsCommand({
            Bucket: R2_BUCKET,
            Delete: {
              Objects: batch.map((key) => ({ Key: key })),
              Quiet: true,
            },
          }),
        );
        // DeleteObjects with Quiet:true returns only the errors. A
        // partial failure means some keys are still orphaned — they'll
        // be caught on tomorrow's run, which is fine.
        const errorCount = resp.Errors?.length ?? 0;
        total += batch.length - errorCount;
        if (errorCount > 0) {
          logger.warn(
            `[cleanup-orphan-photos] partial delete: ${errorCount}/${batch.length} failed`,
          );
        }
      }
      return total;
    });

    return { deleted };
  },
);
