/*
 * Browser-side push helpers (Phase 8).
 *
 * Thin wrappers around the Push API that sites call from React. We
 * isolate the platform quirks here — VAPID-key encoding, the
 * permission-state machine, the `pushManager.subscribe` argument
 * shape — so callers can stay declarative.
 *
 * Never imported from the server: this file assumes window + Service
 * Worker + Notification APIs. A wrong import would crash at build
 * time rather than ship, because `window` typing is jsdom/browser.
 */

/**
 * The `applicationServerKey` option on `pushManager.subscribe` expects
 * a raw Uint8Array, but we ship the VAPID public key as url-safe
 * base64 (the Inngest dashboard / our env var shape). Convert here.
 */
export function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(normalized);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

export interface PushSubscribePayload {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

/**
 * Extract the { endpoint, keys } shape our server expects from a
 * `PushSubscription` returned by `pushManager.subscribe`. The native
 * object's `toJSON()` returns the same shape, but we narrow here so
 * the contract stays explicit at the callsite.
 */
export function toSubscribePayload(subscription: PushSubscription): PushSubscribePayload {
  const json = subscription.toJSON();
  const keys = (json.keys ?? {}) as Record<string, string | undefined>;
  const p256dh = keys.p256dh;
  const auth = keys.auth;
  if (!json.endpoint || !p256dh || !auth) {
    throw new Error("PushSubscription.toJSON() missing endpoint or keys");
  }
  return {
    endpoint: json.endpoint,
    keys: { p256dh, auth },
  };
}

export type NotificationPermissionState = "default" | "granted" | "denied" | "unsupported";

export function readNotificationPermission(): NotificationPermissionState {
  if (typeof window === "undefined" || typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

/**
 * Ask the browser for permission. Returns the updated state. Chrome
 * auto-denies silently when the site was previously denied; we
 * surface the denied state so callers can route the user to an
 * "enable in browser settings" copy path.
 */
export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === "undefined" || typeof Notification === "undefined") return "unsupported";
  const result = await Notification.requestPermission();
  return result;
}
