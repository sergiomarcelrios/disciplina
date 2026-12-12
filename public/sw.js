/*
 * Disciplina service worker (Phase 8).
 *
 * Two event listeners:
 *   - `push`: the browser wakes us for an incoming push payload and we
 *     show a native notification. Payload is JSON from the server —
 *     see `src/lib/push/send.ts` for the shape.
 *   - `notificationclick`: when the user taps a notification, focus an
 *     existing tab if any, otherwise open `/today`.
 *
 * Scope: served at `/sw.js`, so the default registration scope is `/`.
 * That's what we want — we register once in (app)/layout.tsx and the
 * worker covers every route.
 *
 * Kept as plain JS (no TypeScript, no bundler) because the browser
 * fetches this file directly. Type-checking doesn't apply here; tests
 * exercise the notification-payload shape via src/lib/push/send.test.ts.
 */

self.addEventListener("install", (event) => {
  // Activate this SW immediately on install so the very first push
  // after subscription has a handler. Without skipWaiting, the first
  // activation would wait for every controlled tab to close.
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  // Claim open clients so pages already loaded are controlled without
  // a hard reload. This is only observable when the SW ships the very
  // first time; subsequent updates follow the default lifecycle.
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload;
  try {
    payload = event.data.json();
  } catch {
    // Defensive fallback — if the server ever sends non-JSON (e.g. a
    // malformed push), still surface something visible instead of a
    // silent drop the user can't debug.
    payload = { title: "Disciplina", body: event.data.text() };
  }

  const title = payload.title || "Disciplina";
  const options = {
    body: payload.body || "",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: payload.tag || undefined,
    // `renotify: true` re-buzzes the device when the tag already has
    // a prior notification — otherwise iOS silently merges.
    renotify: Boolean(payload.tag),
    data: {
      url: payload.url || "/today",
      habitId: payload.habitId || null,
    },
    // Timestamp in ms. Some platforms show the time; passing it also
    // keeps ordering stable when multiple pushes land rapidly.
    timestamp: payload.timestamp || Date.now(),
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const targetUrl = event.notification.data?.url || "/today";

  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      // Prefer focusing an existing tab on the same origin — avoids
      // spawning a second tab every time the user taps a reminder.
      for (const client of clients) {
        try {
          const clientUrl = new URL(client.url);
          if (clientUrl.origin === self.location.origin) {
            await client.focus();
            // Navigate the focused tab to the target URL so the user
            // lands on /today (or wherever the payload asked), not
            // whatever they happened to have open.
            if ("navigate" in client) {
              try {
                await client.navigate(targetUrl);
              } catch {
                // navigate() throws on cross-origin transitions only —
                // swallow, we're same-origin by construction.
              }
            }
            return;
          }
        } catch {
          // Malformed URL on a client somehow — skip it.
        }
      }

      // No existing tab → open a new one.
      await self.clients.openWindow(targetUrl);
    })(),
  );
});
