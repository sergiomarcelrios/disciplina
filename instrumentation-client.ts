/*
 * Sentry — client (browser) runtime init.
 * Next.js 15+ picks up this file automatically. Runs before React hydrates.
 */
import * as Sentry from "@sentry/nextjs";
import { redactEvent } from "@/lib/sentry/redact";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 0,
  debug: false,
  beforeSend: (event) => redactEvent(event),
  beforeSendTransaction: (event) => redactEvent(event),
  enabled: !!process.env.NEXT_PUBLIC_SENTRY_DSN,
});

/**
 * Hook into App Router navigations so Sentry traces them.
 */
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
