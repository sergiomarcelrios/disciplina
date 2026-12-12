import { z } from "zod";

/*
 * Wire + persistence schemas for onboarding (tasks 5.7 + 5.8 + 5.13).
 *
 * Conversation shape mirrors the prototype's `{ role, text, ts }`
 * triple. The Anthropic API uses `{ role, content }`; we translate at
 * the route boundary so the persisted transcript stays in our
 * vocabulary and a future model swap doesn't ripple into the DB shape.
 */

export const onboardingMessageRoleSchema = z.enum(["user", "assistant"]);

export const onboardingMessageSchema = z.object({
  role: onboardingMessageRoleSchema,
  text: z.string().min(1).max(5000),
  /** Unix ms timestamp; the server stamps it before persisting. */
  ts: z.number().int().positive(),
});

export const onboardingConversationSchema = z.array(onboardingMessageSchema).max(50);

/**
 * Hard ceiling on USER turns. Past this, the route refuses further
 * messages and the UI nudges the user toward the wrap-up step. The
 * 15-turn cap is per the TASKS spec for 5.7 — chosen so that even an
 * exceptionally chatty interview stays bounded in cost (each turn
 * triggers a streamed Claude reply with growing context).
 */
export const ONBOARDING_USER_TURN_CAP = 15;

export type OnboardingMessage = z.infer<typeof onboardingMessageSchema>;
export type OnboardingConversation = z.infer<typeof onboardingConversationSchema>;
