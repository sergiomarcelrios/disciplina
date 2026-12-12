import { describe, expect, it } from "vitest";

import {
  stackDesignResponseSchema,
  stackDesignSystemPrompt,
  stackDesignUserPrompt,
  isValidGoalId,
} from "./stack-design";

describe("stack-design prompts", () => {
  it("includes all selected goal labels in the user prompt", () => {
    const prompt = stackDesignUserPrompt({ goalIds: ["cognition", "sleep"] });
    expect(prompt).toMatch(/Cognition & focus/);
    expect(prompt).toMatch(/Sleep quality/);
  });

  it("omits a bloodwork block when no values are provided", () => {
    const prompt = stackDesignUserPrompt({ goalIds: ["mood"] });
    expect(prompt).not.toMatch(/Bloodwork/);
  });

  it("includes bloodwork rows keyed by biomarker when values are supplied", () => {
    const prompt = stackDesignUserPrompt({
      goalIds: ["recovery"],
      bloodworkValues: { vit_d: 32 },
    });
    expect(prompt).toMatch(/Bloodwork/);
    expect(prompt).toMatch(/Vitamin D \(25-OH\): 32 ng\/mL/);
  });

  it("system prompt instructs Claude to invoke the tool without prose preface", () => {
    const sys = stackDesignSystemPrompt();
    expect(sys).toMatch(/design_stack tool/);
    expect(sys).toMatch(/do not preface/i);
  });
});

describe("isValidGoalId", () => {
  it("accepts all five canonical goals", () => {
    expect(isValidGoalId("cognition")).toBe(true);
    expect(isValidGoalId("sleep")).toBe(true);
    expect(isValidGoalId("recovery")).toBe(true);
    expect(isValidGoalId("mood")).toBe(true);
    expect(isValidGoalId("foundational")).toBe(true);
  });

  it("rejects unknown goals", () => {
    expect(isValidGoalId("longevity")).toBe(false);
  });
});

describe("stackDesignResponseSchema", () => {
  it("accepts a well-formed supplement list", () => {
    const parsed = stackDesignResponseSchema.safeParse({
      disclaimer: "Educational only.",
      supplements: [
        {
          name: "Magnesium glycinate",
          dose: "300mg",
          timing: "evening",
          purpose: "Improves sleep onset and depth.",
          evidence: "strong",
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects an unknown timing", () => {
    const parsed = stackDesignResponseSchema.safeParse({
      disclaimer: "x",
      supplements: [
        {
          name: "X",
          dose: "y",
          timing: "sometimes",
          purpose: "z",
          evidence: "strong",
        },
      ],
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects an empty supplements array", () => {
    const parsed = stackDesignResponseSchema.safeParse({
      disclaimer: "x",
      supplements: [],
    });
    expect(parsed.success).toBe(false);
  });
});
