import { describe, expect, it } from "vitest";

import { SYNTHESIZE_PATTERNS_TOOL, synthesizedPatternsSchema } from "./patterns-synthesis";

describe("SYNTHESIZE_PATTERNS_TOOL", () => {
  it("registers themes, tensions, and openings as required properties", () => {
    const schema = SYNTHESIZE_PATTERNS_TOOL.input_schema as {
      required?: readonly string[];
      properties: Record<string, unknown>;
    };
    expect(schema.required).toEqual(["themes", "tensions", "openings"]);
    expect(Object.keys(schema.properties)).toEqual(["themes", "tensions", "openings"]);
  });

  it("allows 0 tensions (empty array) while themes + openings require at least 1", () => {
    const schema = SYNTHESIZE_PATTERNS_TOOL.input_schema as {
      properties: Record<string, { minItems?: number; maxItems?: number }>;
    };
    expect(schema.properties.themes.minItems).toBe(1);
    expect(schema.properties.openings.minItems).toBe(1);
    expect(schema.properties.tensions.minItems).toBeUndefined();
    expect(schema.properties.tensions.maxItems).toBe(5);
  });
});

describe("synthesizedPatternsSchema", () => {
  it("accepts a well-formed payload with empty tensions", () => {
    const result = synthesizedPatternsSchema.safeParse({
      themes: ["Coming back to the reading habit every Monday."],
      tensions: [],
      openings: ["Name the one hour you already protect; protect another beside it."],
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty themes or empty openings", () => {
    expect(
      synthesizedPatternsSchema.safeParse({
        themes: [],
        tensions: [],
        openings: ["ok"],
      }).success,
    ).toBe(false);
    expect(
      synthesizedPatternsSchema.safeParse({
        themes: ["ok"],
        tensions: [],
        openings: [],
      }).success,
    ).toBe(false);
  });

  it("rejects overlong entries (> 400 chars) to prevent UI overflow", () => {
    const tooLong = "a".repeat(401);
    expect(
      synthesizedPatternsSchema.safeParse({
        themes: [tooLong],
        tensions: [],
        openings: ["ok"],
      }).success,
    ).toBe(false);
  });

  it("rejects more than 5 entries per bucket", () => {
    const six = Array.from({ length: 6 }, (_, i) => `theme ${i}`);
    expect(
      synthesizedPatternsSchema.safeParse({
        themes: six,
        tensions: [],
        openings: ["ok"],
      }).success,
    ).toBe(false);
  });
});
