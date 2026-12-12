/*
 * Sentry — Edge runtime init (middleware, edge route handlers).
 * Loaded by src/instrumentation.ts when NEXT_RUNTIME === 'edge'.
 */
import * as Sentry from "@sentry/nextjs";
import { redactEvent } from "@/lib/sentry/redact";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,
  debug: false,
  beforeSend: (event) => redactEvent(event),
  beforeSendTransaction: (event) => redactEvent(event),
  enabled: !!process.env.SENTRY_DSN,
});
