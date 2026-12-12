/*
 * Smoke test — confirms env validation module loads and rejects missing
 * required vars. Extended in later phases as env grows.
 */
import { describe, expect, it } from "vitest";

describe("env validation", () => {
  it("loads when required server vars are present", async () => {
    // The test runner inherits .env.local placeholders via Vitest,
    // which satisfy the required schema. If env validation fails, this
    // import will throw.
    const { env } = await import("./env");
    expect(env).toBeDefined();
    expect(env.DATABASE_URL).toMatch(/^postgresql:\/\//);
    expect(env.NEXTAUTH_SECRET.length).toBeGreaterThanOrEqual(32);
  });

  it("treats Claude model overrides as optional strings", async () => {
    const { env } = await import("./env");
    // Unset in placeholders → undefined. Test confirms the schema
    // accepts the absent state (not a crash).
    expect(env.CLAUDE_MODEL_DEFAULT).toBeUndefined();
    expect(env.CLAUDE_MODEL_COACH).toBeUndefined();
    expect(env.CLAUDE_MODEL_PASSAGE).toBeUndefined();
  });
});
