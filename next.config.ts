import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

/*
 * Validate env at build time. This throws fast if a required env var is
 * missing — catches "forgot to add it in Vercel" before users hit a 500.
 * Skippable via SKIP_ENV_VALIDATION=1 for lint-only CI runs.
 */
import "./src/lib/env";

const nextConfig: NextConfig = {
  /* config options here */
};

/*
 * Wrap with Sentry for source-map upload at build, tunnel-route handling,
 * and automatic client/server instrumentation.
 * SENTRY_AUTH_TOKEN is only needed when uploading source maps (prod deploys).
 */
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  widenClientFileUpload: true,
  tunnelRoute: "/monitoring",
  telemetry: false,
});
