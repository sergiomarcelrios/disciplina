import "server-only";

/*
 * Process-local SSE pub/sub for the witness nudge channel (task 11e.2).
 *
 * Each SSE connection registers a subscriber keyed by its userId; when
 * POST /api/witness/nudge writes a nudge to user B, it publishes a
 * "nudge" event to the channel for B. If B has an SSE open on the
 * SAME function instance, the event lands instantly. If B is on a
 * different instance (Vercel serverless with multiple warm workers),
 * the publish is a no-op — but the client also polls every 15s so the
 * nudge arrives within that window either way.
 *
 * Deliberately NOT using Redis or an external broker. The side-project
 * deployment rarely runs more than one warm instance at a time; the
 * hybrid (SSE when same-instance + polling as floor) beats adding
 * infra complexity. Upgrade path: swap this module for an Upstash
 * Redis Pub/Sub client — the subscribe/publish signatures stay.
 */

export type WitnessStreamEvent = { type: "nudge"; ts: string } | { type: "heartbeat"; ts: string };

type Subscriber = (event: WitnessStreamEvent) => void;

const channels = new Map<string, Set<Subscriber>>();

export function subscribeToUser(userId: string, cb: Subscriber): () => void {
  let set = channels.get(userId);
  if (!set) {
    set = new Set();
    channels.set(userId, set);
  }
  set.add(cb);
  return () => {
    const current = channels.get(userId);
    if (!current) return;
    current.delete(cb);
    if (current.size === 0) channels.delete(userId);
  };
}

export function publishToUser(userId: string, event: WitnessStreamEvent): void {
  const set = channels.get(userId);
  if (!set) return;
  // Snapshot to guard against a subscriber disconnecting during iteration.
  for (const cb of [...set]) {
    try {
      cb(event);
    } catch {
      // Subscriber threw — best effort; remove it.
      set.delete(cb);
    }
  }
}

/** Test hook. Never called from app code. */
export function _resetStreamForTests(): void {
  channels.clear();
}

/** Test inspector — how many subscribers a given user currently has. */
export function _subscriberCountForTests(userId: string): number {
  return channels.get(userId)?.size ?? 0;
}
