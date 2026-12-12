import "server-only";

import webpush from "web-push";

import { env } from "@/lib/env";

/*
 * Server-side Web Push delivery (Phase 8).
 *
 * One public function: `sendPushToUser` fans a payload out to every
 * PushSubscription the user has, prunes the ones that the spec
 * considers dead (HTTP 404/410), and returns a summary so the caller
 * can log outcomes.
 *
 * VAPID configuration happens once on first call — idempotent even
 * though this module is loaded on every cold start of a serverless
 * function. `setVapidDetails` throws when keys are invalid, which
 * is exactly when we want the serverless invocation to 500.
 */

export interface PushPayload {
  title: string;
  body?: string;
  /**
   * Tag used for dedup + `renotify` in the service worker. For
   * habit reminders, `habit:<id>:<dateKey>` is the stable key.
   */
  tag?: string;
  /** Deep-link URL the notification should open when clicked. */
  url?: string;
  /** Habit id surfaced to the SW in the notification data. */
  habitId?: string;
  /** When the payload was composed — surfaces via notification.timestamp. */
  timestamp?: number;
}

export interface SubscriptionRecord {
  id: string;
  endpoint: string;
  /** Shape: { p256dh, auth } — see POST /api/push/subscribe. */
  keys: unknown;
}

export interface PushSendResult {
  sent: number;
  removed: string[];
  /** Endpoints that failed for reasons other than "gone" — retry candidates. */
  errors: Array<{ endpoint: string; status: number | null; message: string }>;
}

let _vapidSet = false;
function ensureVapidConfigured(): void {
  if (_vapidSet) return;
  webpush.setVapidDetails(
    env.VAPID_SUBJECT,
    env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    env.VAPID_PRIVATE_KEY,
  );
  _vapidSet = true;
}

/**
 * Fan out a push to every subscription the caller supplied. Throws
 * only on VAPID misconfiguration; per-endpoint errors are collected
 * into the return value so one broken device doesn't fail the whole
 * send.
 *
 * Pruning: HTTP 404 ("subscription not found") and 410 ("Gone") both
 * mean the endpoint is dead and should be removed. The caller is
 * responsible for the DB delete based on the returned `removed` ids.
 */
export async function sendPushToSubscriptions(
  subscriptions: readonly SubscriptionRecord[],
  payload: PushPayload,
): Promise<PushSendResult> {
  ensureVapidConfigured();
  const body = JSON.stringify({
    ...payload,
    timestamp: payload.timestamp ?? Date.now(),
  });

  const result: PushSendResult = { sent: 0, removed: [], errors: [] };

  await Promise.all(
    subscriptions.map(async (sub) => {
      const keys = extractKeys(sub.keys);
      if (!keys) {
        result.errors.push({
          endpoint: sub.endpoint,
          status: null,
          message: "malformed keys column",
        });
        return;
      }
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys }, body, {
          TTL: 300 /* 5 min — reminders that arrive much later are noise */,
        });
        result.sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode ?? null;
        if (status === 404 || status === 410) {
          result.removed.push(sub.id);
          return;
        }
        result.errors.push({
          endpoint: sub.endpoint,
          status,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }),
  );

  return result;
}

function extractKeys(raw: unknown): { p256dh: string; auth: string } | null {
  if (raw === null || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const p256dh = obj.p256dh;
  const auth = obj.auth;
  if (typeof p256dh !== "string" || typeof auth !== "string") return null;
  return { p256dh, auth };
}
