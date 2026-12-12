import type { Tool } from "@anthropic-ai/sdk/resources/messages";
import { z } from "zod";

import { PROTOCOL_TYPES, PROTOCOL_TYPE_IDS } from "@/lib/constants/protocol";
import { TIMINGS } from "./stack-design";

/*
 * Protocol-design prompt + tool-use schema (task 9.6).
 *
 * Protocols are time-bounded, deliberate interventions — sleep-debt
 * recovery, jet-lag, a deep-work sprint — distinct from the open-ended
 * supplement stack. Claude returns a full structure: principles,
 * phases, success signals, and optional protocol-specific supplement
 * additions (NOT a replacement for the foundational stack).
 */

// ── Output validation ──────────────────────────────────────────────────

const phaseSchema = z.object({
  name: z.string().min(1).max(80),
  /** Day range as a "start-end" or single-day string, e.g. "1-3" or "4". */
  days: z.string().min(1).max(16),
  practices: z.array(z.string().min(1).max(400)).min(1).max(10),
  avoid: z.array(z.string().min(1).max(400)).max(10).default([]),
});

export const supplementAdditionSchema = z.object({
  name: z.string().min(1).max(100),
  dose: z.string().min(1).max(80),
  timing: z.enum(TIMINGS),
  purpose: z.string().min(1).max(400),
});

export const protocolDesignResponseSchema = z.object({
  title: z.string().min(1).max(120),
  principles: z.array(z.string().min(1).max(500)).min(1).max(6),
  phases: z.array(phaseSchema).min(1).max(8),
  successSignals: z.array(z.string().min(1).max(300)).min(1).max(6),
  supplementAdditions: z.array(supplementAdditionSchema).max(6).default([]),
});

export type ProtocolPhase = z.infer<typeof phaseSchema>;
export type SupplementAddition = z.infer<typeof supplementAdditionSchema>;
export type ProtocolDesignResponse = z.infer<typeof protocolDesignResponseSchema>;

// ── Tool definition ────────────────────────────────────────────────────

export const DESIGN_PROTOCOL_TOOL: Tool = {
  name: "design_protocol",
  description:
    "Design a time-bounded protocol. Structure: title, 3-5 principles, phased practices covering the full duration, success signals, and 2-4 protocol-specific supplement additions (temporary, distinct from foundational stack).",
  input_schema: {
    type: "object",
    properties: {
      title: {
        type: "string",
        description: "Specific elegant title — not a restatement of the protocol type.",
      },
      principles: {
        type: "array",
        minItems: 1,
        maxItems: 6,
        items: { type: "string" },
        description: "3-5 short sentences that name the protocol's mechanism of action.",
      },
      phases: {
        type: "array",
        minItems: 1,
        maxItems: 8,
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            days: {
              type: "string",
              description: "Day range as 'start-end' (e.g. '1-3') or single-day (e.g. '4').",
            },
            practices: {
              type: "array",
              minItems: 1,
              maxItems: 10,
              items: { type: "string" },
              description: "3-6 concrete practices for the phase.",
            },
            avoid: {
              type: "array",
              maxItems: 10,
              items: { type: "string" },
              description: "1-3 things to avoid during the phase. Optional.",
            },
          },
          required: ["name", "days", "practices"],
        },
      },
      successSignals: {
        type: "array",
        minItems: 1,
        maxItems: 6,
        items: { type: "string" },
        description: "2-4 observable signals that the protocol is working.",
      },
      supplementAdditions: {
        type: "array",
        maxItems: 6,
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            dose: { type: "string" },
            timing: {
              type: "string",
              enum: TIMINGS as unknown as string[],
            },
            purpose: {
              type: "string",
              description: "Why THIS supplement for THIS protocol. Specific.",
            },
          },
          required: ["name", "dose", "timing", "purpose"],
        },
        description: "2-4 protocol-specific additions. Empty array when none apply.",
      },
    },
    required: ["title", "principles", "phases", "successSignals"],
  },
};

// ── Prompts ────────────────────────────────────────────────────────────

export interface ProtocolPromptArgs {
  typeId: string;
  durationDays: number;
  situation?: string;
}

export function protocolDesignSystemPrompt(): string {
  return [
    "You are a precision coach in human performance, sleep science, and evidence-based supplementation.",
    "Protocols are time-bounded, deliberate interventions — always finite, always specific.",
    "Reply ONLY by invoking the design_protocol tool. Do not preface with prose.",
  ].join(" ");
}

export function protocolDesignUserPrompt(args: ProtocolPromptArgs): string {
  const def = PROTOCOL_TYPES.find((p) => p.id === args.typeId);
  const label = def?.label ?? args.typeId;

  const lines: string[] = [
    `Design a ${label.toLowerCase()} protocol.`,
    `Duration: ${args.durationDays} days.`,
    "",
  ];

  if (args.situation && args.situation.trim().length > 0) {
    lines.push(`Context: ${args.situation.trim()}`, "");
  }

  lines.push(
    "Include 2-4 protocol-specific supplement additions when they serve THIS protocol specifically (temporary additions, not foundational supplements). Examples: apigenin + magnesium for sleep debt; melatonin timed for jet lag; L-theanine for deep work; ashwagandha for burnout. Only include supplements with strong evidence for the specific protocol purpose. Leave empty when nothing applies.",
    "",
    "Phases must cover the full duration. Be specific. Now invoke design_protocol.",
  );
  return lines.join("\n");
}

export function isValidProtocolTypeId(id: string): boolean {
  return PROTOCOL_TYPE_IDS.includes(id);
}
