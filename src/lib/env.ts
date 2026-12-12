/*
 * Runtime environment validation.
 * Per docs/design/decisions.md — fail-fast at boot when required env vars
 * are missing. Also declares optional Claude model overrides per D15 so every
 * route's model is swappable without a code change.
 *
 * Imported at the top of next.config.ts so validation runs at build time too.
 */
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const env = createEnv({
  /*
   * Server-only. Never exposed to the client bundle.
   */
  server: {
    // Database
    DATABASE_URL: z.string().url(),
    // Optional — Prisma's direct (unpooled) connection, used for migrations
    // only. Required when running `prisma migrate` against Neon; not needed
    // at app runtime.
    DIRECT_URL: z.string().url().optional(),

    // Auth (NextAuth v5 + Resend magic-link)
    NEXTAUTH_SECRET: z.string().min(32),
    // NEXTAUTH_URL is optional. On Vercel, NextAuth v5 auto-detects the
    // request host from VERCEL_URL when this is unset (combined with
    // trustHost: true in auth.ts). That makes preview deploys "just
    // work" — every preview branch generates magic links to its own
    // URL without needing per-branch env config. Production should
    // still set this explicitly to a stable canonical URL so prod
    // links don't randomly use the auto-detected Vercel hostname.
    NEXTAUTH_URL: z.string().url().optional(),
    RESEND_API_KEY: z.string().min(1),
    EMAIL_FROM: z.string().min(1),

    // Claude — required as of Phase 4 Session A close. Live smoke verified
    // 2026-04-19 via `pnpm tsx scripts/claude-smoke.ts`. Missing key now
    // fails fast at boot (Vercel build, `pnpm dev`, `pnpm test`) instead of
    // surfacing as a mysterious 500 deep inside the first AI route.
    ANTHROPIC_API_KEY: z.string().min(1, "Real Anthropic API key required since Phase 4."),

    // Claude model overrides (D15).
    // None required. Resolution order per src/lib/claude/models.ts:
    //   per-route env → CLAUDE_MODEL_DEFAULT → hard-coded DEFAULTS.
    CLAUDE_MODEL_DEFAULT: z.string().optional(),
    CLAUDE_MODEL_COACH: z.string().optional(),
    CLAUDE_MODEL_SESSION_PLAN: z.string().optional(),
    CLAUDE_MODEL_ONBOARDING_TURN: z.string().optional(),
    CLAUDE_MODEL_ONBOARDING_SYNTHESIS: z.string().optional(),
    CLAUDE_MODEL_NEW_IDENTITY_HABITS: z.string().optional(),
    CLAUDE_MODEL_ROUTINE_DESIGN: z.string().optional(),
    CLAUDE_MODEL_STACK_DESIGN: z.string().optional(),
    CLAUDE_MODEL_PROTOCOL_DESIGN: z.string().optional(),
    CLAUDE_MODEL_WEEKLY_ESSAY: z.string().optional(),
    CLAUDE_MODEL_PATTERN_SYNTHESIS: z.string().optional(),
    CLAUDE_MODEL_PASSAGE: z.string().optional(),

    // Observability
    SENTRY_DSN: z.string().optional(),
    SENTRY_AUTH_TOKEN: z.string().optional(),

    // Cloudflare R2 (Phase 6 Session C — photo storage). All four values
    // are required together: the S3 client needs the account-scoped
    // endpoint (R2_ACCOUNT_ID), the credentials, and the bucket name.
    // Missing any one fails the boot — no photo features can partially
    // function.
    R2_ACCOUNT_ID: z.string().min(1, "Cloudflare R2 account id required for photo storage."),
    R2_ACCESS_KEY_ID: z.string().min(1),
    R2_SECRET_ACCESS_KEY: z.string().min(1),
    R2_BUCKET_NAME: z.string().min(1),

    // Inngest (Phase 6 Session D — background jobs). Both keys required
    // together. EVENT_KEY = our app → Inngest (send events).
    // SIGNING_KEY = Inngest → our app (verify webhook callbacks).
    // Missing either one means jobs can't round-trip; fail fast at
    // boot rather than surface as a mysterious 401 from a cron tick.
    INNGEST_EVENT_KEY: z.string().min(1, "Inngest event key required for background jobs."),
    INNGEST_SIGNING_KEY: z.string().min(1),

    // Web Push (Phase 8 — VAPID). Private key signs the Authorization
    // JWT in the outbound push request. Subject identifies the app
    // per the VAPID spec — most commonly a mailto: URL. Public key
    // lives in NEXT_PUBLIC_* (below) so the client subscribe call can
    // reach it.
    VAPID_PRIVATE_KEY: z.string().min(1, "VAPID private key required for web push."),
    VAPID_SUBJECT: z
      .string()
      .min(1)
      .refine((v) => v.startsWith("mailto:") || v.startsWith("https:"), {
        message: "VAPID_SUBJECT must be a mailto: or https: URL per the VAPID spec.",
      }),

    // Node env (provided automatically)
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  },

  /*
   * Client-safe. Must start with NEXT_PUBLIC_.
   */
  client: {
    NEXT_PUBLIC_SENTRY_DSN: z.string().optional(),
    /**
     * VAPID public key exposed to the browser. The service worker
     * subscribe call (`pushManager.subscribe({ applicationServerKey })`)
     * needs this to bind the subscription to our origin. Must match
     * the private key on the server.
     */
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: z.string().min(1, "VAPID public key required for web push."),
  },

  /*
   * Next.js App Router requires explicit runtimeEnv for edge compatibility.
   */
  runtimeEnv: {
    DATABASE_URL: process.env.DATABASE_URL,
    DIRECT_URL: process.env.DIRECT_URL,
    NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
    NEXTAUTH_URL: process.env.NEXTAUTH_URL,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    CLAUDE_MODEL_DEFAULT: process.env.CLAUDE_MODEL_DEFAULT,
    CLAUDE_MODEL_COACH: process.env.CLAUDE_MODEL_COACH,
    CLAUDE_MODEL_SESSION_PLAN: process.env.CLAUDE_MODEL_SESSION_PLAN,
    CLAUDE_MODEL_ONBOARDING_TURN: process.env.CLAUDE_MODEL_ONBOARDING_TURN,
    CLAUDE_MODEL_ONBOARDING_SYNTHESIS: process.env.CLAUDE_MODEL_ONBOARDING_SYNTHESIS,
    CLAUDE_MODEL_NEW_IDENTITY_HABITS: process.env.CLAUDE_MODEL_NEW_IDENTITY_HABITS,
    CLAUDE_MODEL_ROUTINE_DESIGN: process.env.CLAUDE_MODEL_ROUTINE_DESIGN,
    CLAUDE_MODEL_STACK_DESIGN: process.env.CLAUDE_MODEL_STACK_DESIGN,
    CLAUDE_MODEL_PROTOCOL_DESIGN: process.env.CLAUDE_MODEL_PROTOCOL_DESIGN,
    CLAUDE_MODEL_WEEKLY_ESSAY: process.env.CLAUDE_MODEL_WEEKLY_ESSAY,
    CLAUDE_MODEL_PATTERN_SYNTHESIS: process.env.CLAUDE_MODEL_PATTERN_SYNTHESIS,
    CLAUDE_MODEL_PASSAGE: process.env.CLAUDE_MODEL_PASSAGE,
    SENTRY_DSN: process.env.SENTRY_DSN,
    SENTRY_AUTH_TOKEN: process.env.SENTRY_AUTH_TOKEN,
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
    INNGEST_EVENT_KEY: process.env.INNGEST_EVENT_KEY,
    INNGEST_SIGNING_KEY: process.env.INNGEST_SIGNING_KEY,
    VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
    VAPID_SUBJECT: process.env.VAPID_SUBJECT,
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
  },

  /*
   * Skip validation during linting, Docker builds, etc.
   * Build-time validation still runs via the import in next.config.ts.
   */
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  emptyStringAsUndefined: true,
});
