/*
 * Sentry event redaction hook.
 *
 * Runs on every Sentry event before it's sent. Strips content that could leak
 * private user data (review text, photo URLs, coach messages, bloodwork values,
 * etc.). Preserves structural metadata (userId, route, status).
 *
 * Full threat model: docs/security/witness-threat-model.md §2.
 *
 * This is the minimum-viable hook for Phase 0. Expanded as each phase surfaces
 * real PII paths.
 */

/**
 * Keys known to never carry user content.
 * Everything else in request/response payloads gets redacted.
 */
const ALLOWLIST_KEYS = new Set([
  "userId",
  "route",
  "statusCode",
  "durationMs",
  "eventType",
  "method",
  "path",
  "id",
]);

/**
 * Field names whose values must be redacted regardless of context.
 */
const REDACT_KEYS = new Set([
  "didWell",
  "fellShort",
  "tomorrow",
  "answers",
  "note",
  "narrative",
  "coachingNote",
  "content",
  "text",
  "values",
  "storageKey",
  "email",
  "handle",
]);

const REDACTED = "<redacted>";

function redactObject(value: unknown, depth = 0): unknown {
  if (depth > 6 || value == null) return value;
  if (typeof value === "string") {
    // Strings > 120 chars are presumed to be prose — redact aggressively.
    return value.length > 120 ? REDACTED : value;
  }
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => redactObject(v, depth + 1));

  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (REDACT_KEYS.has(k)) {
      result[k] = REDACTED;
    } else if (ALLOWLIST_KEYS.has(k)) {
      result[k] = v;
    } else {
      result[k] = redactObject(v, depth + 1);
    }
  }
  return result;
}

interface RedactableEvent {
  request?: { data?: unknown; query_string?: unknown; cookies?: unknown };
  extra?: unknown;
  contexts?: unknown;
  breadcrumbs?: Array<{ data?: unknown; message?: unknown }> | null;
}

/**
 * Mutates + returns the event. Kept generic so it satisfies both
 * `beforeSend` (ErrorEvent) and `beforeSendTransaction` (TransactionEvent)
 * signatures without importing Sentry-internal types.
 */
export function redactEvent<T extends RedactableEvent>(event: T): T {
  if (event.request) {
    if (event.request.data != null) event.request.data = REDACTED;
    if (event.request.query_string != null) event.request.query_string = REDACTED;
    if (event.request.cookies != null) event.request.cookies = REDACTED;
  }

  if (event.extra != null) event.extra = redactObject(event.extra) as typeof event.extra;
  if (event.contexts != null) {
    event.contexts = redactObject(event.contexts) as typeof event.contexts;
  }

  if (Array.isArray(event.breadcrumbs)) {
    event.breadcrumbs = event.breadcrumbs.map((b) => ({
      ...b,
      data: b.data != null ? (redactObject(b.data) as typeof b.data) : b.data,
      message: typeof b.message === "string" && b.message.length > 120 ? REDACTED : b.message,
    }));
  }

  return event;
}
