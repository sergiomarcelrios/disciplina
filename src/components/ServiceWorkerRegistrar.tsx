"use client";

import { useEffect } from "react";

/*
 * ServiceWorkerRegistrar (task 8.3).
 *
 * Mounted once in the (app) layout via <ClientOnly>. Registers
 * /public/sw.js under the default scope ("/"), which covers every
 * authenticated route.
 *
 * Render-nothing: this component is a side-effect host. Wrapping in
 * <ClientOnly> at the call site prevents any SSR output so the
 * hydration pass doesn't have to match a server render.
 *
 * Idempotence: `navigator.serviceWorker.register` is safe to call on
 * every mount — the browser deduplicates by URL + scope, and if the
 * SW file content didn't change the registration reuses the existing
 * installation.
 *
 * No cleanup: we deliberately don't unregister on unmount. A SW
 * registered against the origin should live past a single page
 * render; unregistering would tear down push delivery for users who
 * navigate to a non-SW-scoped surface (we don't have one today, but
 * the pattern is the durable one).
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;

    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((err) => {
      // Log but don't throw: a missing SW is a degraded mode (no
      // push), not a fatal one. Error surfaces in dev consoles so
      // we notice during smoke; production logs via the browser.
      console.warn("[sw] registration failed", err);
    });
  }, []);

  return null;
}
