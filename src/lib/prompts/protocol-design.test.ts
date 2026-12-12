import { describe, expect, it } from "vitest";

import {
  isValidProtocolTypeId,
  protocolDesignResponseSchema,
  protocolDesignSystemPrompt,
  protocolDesignUserPrompt,
} from "./protocol-design";

describe("protocol-design prompts", () => {
  it("includes the canonical type label + duration in the user prompt", () => {
    const prompt = protocolDesignUserPrompt({
      typeId: "sleep_debt",
      durationDays: 7,
    });
    expect(prompt).toMatch(/sleep debt recovery/i);
    expect(prompt).toMatch(/7 days/);
  });

  it("includes context when provided", () => {
    const prompt = protocolDesignUserPrompt({
      typeId: "jet_lag",
      durationDays: 4,
      situation: "Flying east SFO → LHR on Thursday",
    });
    expect(prompt).toMatch(/Context: Flying east SFO → LHR on Thursday/);
  });

  it("omits context line when situation is empty", () => {
    const prompt = protocolDesignUserPrompt({
      typeId: "fat_loss",
      durationDays: 60,
      situation: "   ",
    });
    expect(prompt).not.toMatch(/Context:/);
  });

  it("system prompt names the tool + forbids prose preface", () => {
    const sys = protocolDesignSystemPrompt();
    expect(sys).toMatch(/design_protocol tool/);
    expect(sys).toMatch(/do not preface/i);
  });
});

describe("isValidProtocolTypeId", () => {
  it("accepts known protocol types", () => {
    expect(isValidProtocolTypeId("sleep_debt")).toBe(true);
    expect(isValidProtocolTypeId("jet_lag")).toBe(true);
    expect(isValidProtocolTypeId("foundational")).toBe(true);
  });

  it("rejects unknown types", () => {
    expect(isValidProtocolTypeId("cryotherapy_sprint")).toBe(false);
  });
});

describe("protocolDesignResponseSchema", () => {
  const valid = {
    title: "Light-first sleep debt recovery",
    principles: [
      "Circadian entrainment beats supplementation for sleep-debt recovery.",
      "Early bright light + low-light evenings compresses the window back to baseline.",
    ],
    phases: [
      {
        name: "Reset",
        days: "1-3",
        practices: [
          "10-minute outdoor light within 30 min of waking",
          "Hard stop on screens 60 min before target bedtime",
        ],
        avoid: ["Late caffeine past noon"],
      },
    ],
    successSignals: [
      "Natural sleep onset within 15 min of lights-out",
      "Waking without alarm most mornings by day 5",
    ],
    supplementAdditions: [
      {
        name: "Magnesium glycinate",
        dose: "300mg",
        timing: "evening" as const,
        purpose: "Supports deeper sleep during the recovery window.",
      },
    ],
  };

  it("accepts a well-formed protocol", () => {
    const parsed = protocolDesignResponseSchema.safeParse(valid);
    expect(parsed.success).toBe(true);
  });

  it("defaults supplementAdditions to [] when omitted", () => {
    const { supplementAdditions: _, ...minusSuppl } = valid;
    void _;
    const parsed = protocolDesignResponseSchema.safeParse(minusSuppl);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.supplementAdditions).toEqual([]);
  });

  it("rejects an empty phases array", () => {
    const parsed = protocolDesignResponseSchema.safeParse({
      ...valid,
      phases: [],
    });
    expect(parsed.success).toBe(false);
  });
});
