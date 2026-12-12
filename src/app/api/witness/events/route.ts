import { requireAuthContext } from "@/lib/api/server";
import { subscribeToUser, type WitnessStreamEvent } from "@/lib/witness/stream";

/*
 * GET /api/witness/events  (task 11e.2)
 *
 * Server-Sent Events channel scoped to the authenticated user. The
 * client opens this with `new EventSource("/api/witness/events")` and
 * invalidates the nudge query on `event: nudge`. When the nudge post
 * and the SSE subscriber land on the SAME serverless instance, this
 * delivers instantly. Cross-instance: the client's polling fallback
 * (useNudges refetchInterval=15s) catches the nudge within the window.
 *
 * Heartbeat every 25s keeps CDNs / proxies from killing the idle
 * connection mid-stream. EventSource's built-in retry handles
 * reconnect-on-close, so we don't need explicit Last-Event-ID logic.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEARTBEAT_MS = 25_000;

export async function GET() {
  const auth = await requireAuthContext();
  if (!auth) {
    return new Response("unauthenticated", { status: 401 });
  }

  const encoder = new TextEncoder();
  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: WitnessStreamEvent) => {
        // SSE wire format: `event: <type>\ndata: <json>\n\n`. Named
        // events let the client use `addEventListener("nudge", ...)`
        // on the EventSource without reading the data payload for
        // routing.
        const payload = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
        try {
          controller.enqueue(encoder.encode(payload));
        } catch {
          // Stream closed by the client; the cancel hook clears subs.
        }
      };

      // Prime the stream with a comment + initial heartbeat so the
      // browser's readyState flips to OPEN promptly.
      controller.enqueue(encoder.encode(`: connected ${auth.userId}\n\n`));
      send({ type: "heartbeat", ts: new Date().toISOString() });

      unsubscribe = subscribeToUser(auth.userId, send);
      heartbeat = setInterval(() => {
        send({ type: "heartbeat", ts: new Date().toISOString() });
      }, HEARTBEAT_MS);
    },
    cancel() {
      unsubscribe?.();
      if (heartbeat) clearInterval(heartbeat);
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
