"use client";

import { useCallback, useEffect, useState } from "react";

import { env } from "@/lib/env";
import {
  readNotificationPermission,
  requestNotificationPermission,
  toSubscribePayload,
  urlBase64ToUint8Array,
  type NotificationPermissionState,
} from "@/lib/push/client";

/*
 * usePushSubscribe (Phase 8). Three-step orchestration:
 *   1. Request Notification permission (if not already granted).
 *   2. `pushManager.subscribe` against the service worker registration,
 *      bound to our VAPID public key.
 *   3. POST the {endpoint, keys} payload to /api/push/subscribe so
 *      the server can push to this device later.
 *
 * `unsubscribe()` reverses the last two steps: call
 * `pushManager.getSubscription().unsubscribe()` + DELETE. We never
 * revoke the Notification permission — that's a browser-level action
 * only the user can take from settings.
 *
 * Returns the permission state and a hook-managed `subscribing`
 * boolean so UIs can show a loading state without maintaining their
 * own state machine.
 */

export type PushSubscribeState = "idle" | "asking" | "subscribing" | "registering" | "error";

export interface UsePushSubscribeReturn {
  state: PushSubscribeState;
  permission: NotificationPermissionState;
  error: string | null;
  subscribe: () => Promise<boolean>;
  unsubscribe: () => Promise<void>;
}

export function usePushSubscribe(): UsePushSubscribeReturn {
  const [state, setState] = useState<PushSubscribeState>("idle");
  const [error, setError] = useState<string | null>(null);
  // Initialize to "default" for SSR consistency — `Notification` is
  // undefined on the server, so reading it there would flip between
  // "unsupported" (SSR) and "default" (client) and cause a hydration
  // mismatch. Sync to the real value after mount.
  const [permission, setPermission] = useState<NotificationPermissionState>("default");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPermission(readNotificationPermission());
  }, []);

  const subscribe = useCallback(async (): Promise<boolean> => {
    setError(null);
    // ── 1. Permission ─────────────────────────────────────────────
    setState("asking");
    let nextPermission: NotificationPermissionState = readNotificationPermission();
    if (nextPermission === "default") {
      nextPermission = await requestNotificationPermission();
    }
    setPermission(nextPermission);
    if (nextPermission !== "granted") {
      setState("idle");
      if (nextPermission === "denied") {
        setError(
          "Notifications are blocked. Enable them in browser settings to receive reminders.",
        );
      } else if (nextPermission === "unsupported") {
        setError("This browser does not support notifications.");
      }
      return false;
    }

    // ── 2. SW registration + subscription ─────────────────────────
    setState("subscribing");
    if (!("serviceWorker" in navigator)) {
      setState("error");
      setError("Service worker unsupported");
      return false;
    }
    const registration = await navigator.serviceWorker.ready;
    let subscription: PushSubscription;
    try {
      subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          // Cast narrows the TS4+ Uint8Array<ArrayBufferLike> to the
          // ArrayBufferView<ArrayBuffer> shape Push API typings want.
          // Runtime Uint8Array is exactly what the spec accepts.
          applicationServerKey: urlBase64ToUint8Array(
            env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
          ) as unknown as BufferSource,
        }));
    } catch (err) {
      setState("error");
      setError(err instanceof Error ? err.message : "subscribe failed");
      return false;
    }

    // ── 3. Register with the server ───────────────────────────────
    setState("registering");
    try {
      const payload = toSubscribePayload(subscription);
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`server rejected subscription (${res.status})`);
    } catch (err) {
      setState("error");
      setError(err instanceof Error ? err.message : "server register failed");
      // Tear down the browser-level subscription so a retry can
      // re-issue a fresh one — otherwise pushManager.subscribe would
      // return the same object but our server wouldn't know about it.
      subscription.unsubscribe().catch(() => {});
      return false;
    }
    setState("idle");
    return true;
  }, []);

  const unsubscribe = useCallback(async () => {
    if (!("serviceWorker" in navigator)) return;
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return;
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpoint }),
    }).catch(() => {});
  }, []);

  return { state, permission, error, subscribe, unsubscribe };
}
