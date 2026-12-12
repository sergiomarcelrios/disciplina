/*
 * Claude model-per-call-site mapping (D15).
 *
 * Why: every Claude call site has a preferred default (Sonnet for most,
 * Opus for onboarding synthesis where quality justifies the cost, Haiku
 * for the lightweight daily passage). Defaults are pinned in code; every
 * default is overridable per-environment via env vars so a model swap
 * doesn't require a code change or rebuild — just a Vercel env edit +
 * redeploy.
 *
 * Resolution order (highest precedence first):
 *   1. Per-route env var (e.g. `CLAUDE_MODEL_COACH=claude-opus-4-7`).
 *   2. Global env var (`CLAUDE_MODEL_DEFAULT=claude-sonnet-4-7`) —
 *      flips every route that hasn't set a per-route override.
 *   3. Hard-coded `DEFAULTS`.
 *
 * The resolver is a pure function taking an env-shaped object, so tests
 * can exercise all three tiers without mutating `process.env`. `MODELS`
 * is the production-resolved snapshot, computed once at module load
 * against the validated `env`. Changes require a restart (locally) or
 * a redeploy (Vercel) — documented expectation.
 */

import { env } from "@/lib/env";

const DEFAULTS = {
  coach: "claude-sonnet-4-6", // D7 + D9 + D10 (cached prefix)
  sessionPlan: "claude-sonnet-4-6", // D9 streaming
  onboardingTurn: "claude-sonnet-4-6", // conversational character matters
  onboardingSynthesis: "claude-opus-4-7", // one-shot, rare, highest value call
  newIdentityHabits: "claude-sonnet-4-6", // D8 tool use
  routineDesign: "claude-sonnet-4-6", // D8
  stackDesign: "claude-sonnet-4-6", // D8
  protocolDesign: "claude-sonnet-4-6", // D8
  weeklyEssay: "claude-sonnet-4-6", // D9 prose
  patternSynthesis: "claude-sonnet-4-6", // D9 + D10
  passage: "claude-haiku-4-5-20251001", // ~300 tokens, daily per user
} as const;

export type CallSite = keyof typeof DEFAULTS;

/**
 * Shape of the env-like object consumed by `resolveModels`. Matches the
 * subset of validated `env` this module needs. Kept structural so tests
 * can pass a plain object literal without importing the full `env`.
 */
export type ModelEnv = {
  readonly CLAUDE_MODEL_DEFAULT?: string;
  readonly CLAUDE_MODEL_COACH?: string;
  readonly CLAUDE_MODEL_SESSION_PLAN?: string;
  readonly CLAUDE_MODEL_ONBOARDING_TURN?: string;
  readonly CLAUDE_MODEL_ONBOARDING_SYNTHESIS?: string;
  readonly CLAUDE_MODEL_NEW_IDENTITY_HABITS?: string;
  readonly CLAUDE_MODEL_ROUTINE_DESIGN?: string;
  readonly CLAUDE_MODEL_STACK_DESIGN?: string;
  readonly CLAUDE_MODEL_PROTOCOL_DESIGN?: string;
  readonly CLAUDE_MODEL_WEEKLY_ESSAY?: string;
  readonly CLAUDE_MODEL_PATTERN_SYNTHESIS?: string;
  readonly CLAUDE_MODEL_PASSAGE?: string;
};

// Map each CallSite to its per-route env var name. Keeps the resolver
// a single data-driven loop instead of 11 hand-spelled ternaries — and
// the table is the authoritative link between a CallSite key and its
// env var name, so misspellings are caught by TypeScript.
const ENV_VAR_BY_SITE: Record<CallSite, keyof ModelEnv> = {
  coach: "CLAUDE_MODEL_COACH",
  sessionPlan: "CLAUDE_MODEL_SESSION_PLAN",
  onboardingTurn: "CLAUDE_MODEL_ONBOARDING_TURN",
  onboardingSynthesis: "CLAUDE_MODEL_ONBOARDING_SYNTHESIS",
  newIdentityHabits: "CLAUDE_MODEL_NEW_IDENTITY_HABITS",
  routineDesign: "CLAUDE_MODEL_ROUTINE_DESIGN",
  stackDesign: "CLAUDE_MODEL_STACK_DESIGN",
  protocolDesign: "CLAUDE_MODEL_PROTOCOL_DESIGN",
  weeklyEssay: "CLAUDE_MODEL_WEEKLY_ESSAY",
  patternSynthesis: "CLAUDE_MODEL_PATTERN_SYNTHESIS",
  passage: "CLAUDE_MODEL_PASSAGE",
};

/**
 * Pure resolver — exported for testing. Given an env-shaped object,
 * return the resolved model ID for every call site.
 *
 * Precedence: `env[ENV_VAR_BY_SITE[site]]` → `env.CLAUDE_MODEL_DEFAULT`
 * → `DEFAULTS[site]`. An empty-string env var counts as "unset" —
 * protects against `CLAUDE_MODEL_COACH=""` accidentally resolving to
 * the empty string.
 */
export function resolveModels(envLike: ModelEnv): Record<CallSite, string> {
  const globalOverride = nonEmpty(envLike.CLAUDE_MODEL_DEFAULT);

  const out = {} as Record<CallSite, string>;
  for (const site of Object.keys(DEFAULTS) as CallSite[]) {
    const routeOverride = nonEmpty(envLike[ENV_VAR_BY_SITE[site]]);
    out[site] = routeOverride ?? globalOverride ?? DEFAULTS[site];
  }
  return out;
}

function nonEmpty(value: string | undefined): string | undefined {
  return value && value.length > 0 ? value : undefined;
}

/**
 * Production-resolved mapping. Computed once at module load against the
 * validated `env`. Import and use this throughout the codebase; only
 * reach for `resolveModels` directly in tests.
 */
export const MODELS: Readonly<Record<CallSite, string>> = resolveModels(env);

/** Convenience getter for callers that already know the call site. */
export const getModel = (site: CallSite): string => MODELS[site];

/**
 * Emit the resolved mapping to stdout + Sentry context. Call once from
 * a startup hook (e.g. `instrumentation.ts`) so it lands in every
 * Vercel build log and shows up on Sentry events as top-level context.
 * Kept as an exported function rather than a module-load side effect so
 * tests and tools that import `models.ts` don't spam logs.
 */
export async function logResolvedModels(): Promise<void> {
  // Dynamic import: Sentry is optional at boot (see env.ts — SENTRY_DSN
  // is `.optional()`), and we don't want to force-load it in contexts
  // where it's not configured. This also keeps Edge runtime happy if
  // ever called from middleware.
  const payload = { ...MODELS };
  console.log("[claude] resolved models:", payload);
  try {
    const Sentry = await import("@sentry/nextjs");
    Sentry.setContext("claudeModels", payload);
  } catch {
    // Sentry not installed or not yet initialized — safe to ignore.
  }
}
