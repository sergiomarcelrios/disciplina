/*
 * Pure reconciliation for the orphan-blob cleanup job (task 11a.3).
 *
 * Given a list of R2 objects under `photos/` and the set of keys the
 * DB says should exist, return the keys that are both:
 *   1. Not in the DB's known-key set, AND
 *   2. Older than `thresholdMs` (default 24h)
 *
 * The age gate prevents the cron from racing an in-flight upload:
 * when a client uploads the JPEG to R2 and the server-side POST
 * /api/photos is still pending the HEAD check, the blob briefly
 * exists without a matching Photo row. The 24h window is generous
 * — these uploads complete in seconds in practice.
 */

export interface R2ObjectSummary {
  key: string;
  lastModified: Date;
}

export const DEFAULT_ORPHAN_THRESHOLD_MS = 24 * 60 * 60 * 1000;

export function reconcileOrphans(
  objects: readonly R2ObjectSummary[],
  knownKeys: ReadonlySet<string>,
  now: Date = new Date(),
  thresholdMs: number = DEFAULT_ORPHAN_THRESHOLD_MS,
): string[] {
  const cutoff = now.getTime() - thresholdMs;
  const orphans: string[] = [];
  for (const obj of objects) {
    if (knownKeys.has(obj.key)) continue;
    if (obj.lastModified.getTime() > cutoff) continue;
    orphans.push(obj.key);
  }
  return orphans;
}
