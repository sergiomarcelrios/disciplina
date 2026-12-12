/*
 * Edge-safe auth config — pages + provider shell only.
 *
 * Imports here MUST work in the Edge runtime — no Prisma, no nodemailer,
 * no Node-only APIs. `auth.ts` extends this with the Prisma adapter +
 * Resend provider for use in route handlers and server components.
 *
 * Note on middleware: we used to wire `NextAuth(authConfig).auth` as the
 * middleware function with an `authorized` callback. That stopped working
 * once we adopted database sessions — the Edge runtime tried to JWE-decrypt
 * an opaque session ID and threw JWEInvalid, silently denying access.
 * Middleware now does a presence-only cookie check (see `src/middleware.ts`)
 * and the (app) layout enforces real auth via `auth()` in Node.
 */
import type { NextAuthConfig } from "next-auth";

export const authConfig = {
  pages: {
    signIn: "/signin",
    verifyRequest: "/signin/check-email",
    error: "/signin",
  },

  // Providers added in `auth.ts` (Resend needs the SDK + adapter context).
  providers: [],
} satisfies NextAuthConfig;
