"use client";

import { useSyncExternalStore, type ReactNode } from "react";

/*
 * Defers rendering until after hydration. Wrap any component that reads
 * window / document / navigator / localStorage at render time, or that
 * relies on a browser-only API (SpeechRecognition, Notification, canvas).
 *
 * The server and first-hydration render use `fallback` (null by default).
 * After hydration, React reconciles the snapshot difference and swaps in
 * the children.
 *
 * Implemented with `useSyncExternalStore` rather than the older
 * `useState(false) + useEffect(() => setMounted(true))` pattern — React 19
 * flags the latter as a cascading-render anti-pattern, and
 * useSyncExternalStore is the designed primitive for SSR-sensitive flags.
 *
 * Per docs/design/rsc-posture.md §<ClientOnly>. Primary consumers in
 * later phases: FocusRunner, RoutineRunner, OnboardingFlow, VoiceInput.
 */

const subscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export function ClientOnly({
  children,
  fallback = null,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const isClient = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);
  return <>{isClient ? children : fallback}</>;
}
