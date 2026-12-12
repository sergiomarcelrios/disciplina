/*
 * Edge-runtime middleware. Intentionally does NOT use `NextAuth(authConfig).auth`.
 *
 * Why: we use database sessions (`session.strategy: "database"` in `auth.ts`),
 * which means the session cookie is an opaque session ID, not a JWE. NextAuth's
 * Edge middleware tries to JWE-decrypt the cookie and throws JWEInvalid for DB
 * sessions, then silently treats the user as unauthenticated.
 *
 * Instead: middleware does a presence-only cookie check + public-path allowlist
 * to short-circuit obvious unauth traffic to /signin. The (app) layout calls
 * `auth()` in Node where Prisma is available, doing the authoritative session
 * lookup. A spoofed cookie therefore reaches the layout and gets caught there
 * — middleware is a UX optimization, not the security boundary.
 *
 * Locked decision: docs/design/decisions.md — database sessions over JWT for
 * server-side revocation.
 */
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = new Set<string>(["/", "/account/delete-confirmed"]);
const PUBLIC_PREFIXES = ["/signin", "/api/auth", "/api/account/delete-confirm"];

// NextAuth v5 default cookie names. Dev uses the unprefixed name (HTTP);
// production over HTTPS uses the `__Secure-` prefix because the cookie is set
// with the Secure flag.
const SESSION_COOKIE_NAMES = ["authjs.session-token", "__Secure-authjs.session-token"];

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) return true;
  if (pathname.startsWith("/api/")) return true;
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

export default function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isPublicPath(pathname)) return NextResponse.next();

  const hasSessionCookie = SESSION_COOKIE_NAMES.some((name) => request.cookies.get(name));
  if (hasSessionCookie) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = "/signin";
  url.searchParams.set("callbackUrl", request.nextUrl.toString());
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/((?!api/auth|_next/static|_next/image|monitoring|favicon.ico|icon|apple-icon|opengraph-image|manifest.webmanifest).*)",
  ],
};
