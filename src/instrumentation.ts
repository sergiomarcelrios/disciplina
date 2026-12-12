/*
 * Next.js instrumentation hook. Runs once per runtime (Node, Edge) at startup.
 * Routes Sentry init to the right config file based on NEXT_RUNTIME.
 * Also a place to hook up other observability (OpenTelemetry, logging) later.
 */

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("../sentry.server.config");
    // Emit the resolved Claude model mapping once at boot (D15 task 4.2).
    // Lands in Vercel build logs and Sentry context for every event so we
    // can correlate "what model was active" with deploys + errors.
    // Node-only — Edge runtime doesn't import the @sentry/nextjs Sentry
    // setContext helper that logResolvedModels reaches for.
    const { logResolvedModels } = await import("./lib/claude/models");
    await logResolvedModels();
  }
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("../sentry.edge.config");
  }
}

/*
 * Captures any uncaught errors from server/edge request handlers.
 * Sentry v10+ expects this export.
 */
export { captureRequestError as onRequestError } from "@sentry/nextjs";
