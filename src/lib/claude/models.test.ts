/*
 * Unit tests for the model resolver's three-tier precedence (per task 4.2
 * done-when). Tests the pure `resolveModels(envLike)` function so we don't
 * have to monkey-patch `process.env` to validate behavior.
 */
import { describe, expect, it } from "vitest";
import { resolveModels, type ModelEnv } from "./models";

describe("resolveModels — tier 3 (hard-coded defaults)", () => {
  it("with all env vars unset, coach resolves to the pinned sonnet default", () => {
    const env: ModelEnv = {};
    expect(resolveModels(env).coach).toBe("claude-sonnet-4-6");
  });

  it("with all env vars unset, passage resolves to the pinned haiku default", () => {
    const env: ModelEnv = {};
    expect(resolveModels(env).passage).toBe("claude-haiku-4-5-20251001");
  });

  it("with all env vars unset, onboardingSynthesis resolves to the pinned opus default", () => {
    const env: ModelEnv = {};
    expect(resolveModels(env).onboardingSynthesis).toBe("claude-opus-4-7");
  });
});

describe("resolveModels — tier 2 (CLAUDE_MODEL_DEFAULT global override)", () => {
  it("sets every route that lacks its own override", () => {
    const env: ModelEnv = { CLAUDE_MODEL_DEFAULT: "claude-sonnet-4-7" };
    const models = resolveModels(env);
    expect(models.coach).toBe("claude-sonnet-4-7");
    expect(models.sessionPlan).toBe("claude-sonnet-4-7");
    expect(models.weeklyEssay).toBe("claude-sonnet-4-7");
    // Even the non-sonnet defaults get overridden by the global.
    expect(models.onboardingSynthesis).toBe("claude-sonnet-4-7");
    expect(models.passage).toBe("claude-sonnet-4-7");
  });
});

describe("resolveModels — tier 1 (per-route env var)", () => {
  it("a per-route override beats the default", () => {
    const env: ModelEnv = { CLAUDE_MODEL_COACH: "claude-opus-4-7" };
    expect(resolveModels(env).coach).toBe("claude-opus-4-7");
  });

  it("a per-route override beats the global CLAUDE_MODEL_DEFAULT", () => {
    const env: ModelEnv = {
      CLAUDE_MODEL_DEFAULT: "claude-sonnet-4-7",
      CLAUDE_MODEL_COACH: "claude-opus-4-7",
    };
    const models = resolveModels(env);
    expect(models.coach).toBe("claude-opus-4-7"); // per-route wins
    expect(models.sessionPlan).toBe("claude-sonnet-4-7"); // falls through to global
    expect(models.passage).toBe("claude-sonnet-4-7"); // falls through to global
  });

  it("per-route overrides work independently across call sites", () => {
    const env: ModelEnv = {
      CLAUDE_MODEL_COACH: "claude-opus-4-7",
      CLAUDE_MODEL_PASSAGE: "claude-haiku-4-5-20251001",
      CLAUDE_MODEL_WEEKLY_ESSAY: "claude-opus-4-7",
    };
    const models = resolveModels(env);
    expect(models.coach).toBe("claude-opus-4-7");
    expect(models.passage).toBe("claude-haiku-4-5-20251001");
    expect(models.weeklyEssay).toBe("claude-opus-4-7");
    // Sites without a per-route override still resolve to their default.
    expect(models.sessionPlan).toBe("claude-sonnet-4-6");
  });
});

describe("resolveModels — edge cases", () => {
  it("treats empty-string env vars as unset (Vercel surfaces blank values this way)", () => {
    const env: ModelEnv = {
      CLAUDE_MODEL_COACH: "",
      CLAUDE_MODEL_DEFAULT: "",
    };
    // Both empty → fall through to DEFAULTS.
    expect(resolveModels(env).coach).toBe("claude-sonnet-4-6");
  });

  it("an empty per-route var with a set global still falls through to the global", () => {
    const env: ModelEnv = {
      CLAUDE_MODEL_COACH: "",
      CLAUDE_MODEL_DEFAULT: "claude-sonnet-4-7",
    };
    expect(resolveModels(env).coach).toBe("claude-sonnet-4-7");
  });

  it("returns a complete mapping — every CallSite is resolved to a non-empty string", () => {
    const models = resolveModels({});
    for (const [site, model] of Object.entries(models)) {
      expect(model, `call site ${site} resolved to empty/undefined`).toBeTruthy();
      expect(typeof model).toBe("string");
    }
  });
});
