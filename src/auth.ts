/*
 * Full NextAuth config. Imports the Edge-safe `authConfig` and adds the
 * Prisma adapter + Resend email provider. Route handlers and server
 * components import `auth`, `signIn`, `signOut`, `handlers` from here.
 *
 * NEVER import this file from middleware (it pulls in Prisma → breaks Edge).
 */
import NextAuth from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import Resend from "next-auth/providers/resend";

import { authConfig } from "./auth.config";
import { generateOtp } from "@/lib/auth/otp";
import { sendVerificationRequest } from "@/lib/auth/send-verification";
import { prisma } from "@/lib/db/prisma";
import { env } from "@/lib/env";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(prisma),
  // Database sessions per docs/design/decisions.md secondary (NextAuth section).
  // Lets us revoke server-side ("log out everywhere") if needed.
  session: { strategy: "database" },
  // Magic-link delivery via Resend. The provider name in the URL becomes
  // `/api/auth/signin/resend` and `/api/auth/callback/resend`.
  //
  // We override three Resend defaults:
  //  - `generateVerificationToken` produces an 8-digit OTP (see lib/auth/otp.ts
  //    for the security rationale) so iOS PWA users can type the code into
  //    /signin/check-email instead of having Mail punt them into Safari.
  //  - `sendVerificationRequest` formats an email that shows both the code and
  //    the fallback link.
  //  - `maxAge: 600` gives each code a 10-minute lifetime — matching the
  //    entropy budget of an 8-digit code and the user-facing copy.
  providers: [
    Resend({
      apiKey: env.RESEND_API_KEY,
      from: env.EMAIL_FROM,
      maxAge: 600,
      generateVerificationToken: generateOtp,
      sendVerificationRequest,
    }),
  ],
  // Trust the X-Forwarded-Host header on Vercel + preview deploys.
  trustHost: true,
});
