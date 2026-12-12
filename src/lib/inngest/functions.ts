import "server-only";

/*
 * Inngest function registry. The `serve` handler at
 * `src/app/api/inngest/route.ts` imports `functions` from here and
 * registers them with Inngest's runtime.
 *
 * Functions live in their own files (one per job) so each can own its
 * own imports + step-level helpers without module bloat.
 */

import { cleanupOrphanPhotos } from "./jobs/cleanup-orphan-photos";
import { generatePhotoThumbnail } from "./jobs/generate-photo-thumbnail";
import { habitReminder } from "./jobs/habit-reminder";
import { nightlyCoachSummarize } from "./jobs/nightly-coach-summarize";

export const functions = [
  nightlyCoachSummarize,
  generatePhotoThumbnail,
  habitReminder,
  cleanupOrphanPhotos,
];
