/*
 * Same-origin check for mutation routes.
 *
 * Compares `Origin` (browser-set, reflects the page that initiated the
 * request) against `Host` (set by the reverse proxy, reflects our server).
 * Any mismatch means the request wasn't initiated from our own UI.
 *
 * We deliberately compare against `Host` rather than `env.NEXTAUTH_URL` so
 * preview deployments (whose URL differs from production) don't fall foul
 * of a stale env var. The tradeoff: if the reverse-proxy chain forwards
 * `Host` incorrectly we'd accept cross-origin — in practice Vercel gets
 * this right, and the local dev server sets `Host` from the socket.
 *
 * Applied to POST/PUT/PATCH/DELETE mutation handlers. GET handlers don't
 * need it (they're read-only); token-gated GETs like /api/account/delete-
 * confirm rely on the token's single-use guarantee instead.
 */

export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
