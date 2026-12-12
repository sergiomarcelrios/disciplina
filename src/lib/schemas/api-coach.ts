import { z } from "zod";

/*
 * Wire contracts for /api/coach/conversations (task 6.3).
 *
 * Conversation summary (list view) carries just the metadata the
 * sidebar needs — title, lastMessageAt, focusHabit name when the
 * conversation is scoped to one. Full message history is fetched
 * separately via GET /api/coach/conversations/[id].
 */

const ISO_TS = z.string().datetime({ offset: false });

export const coachConversationSummarySchema = z.object({
  id: z.string().min(1),
  title: z.string().nullable(),
  /** When non-null, the conversation was opened scoped to this habit. */
  focusHabit: z
    .object({
      id: z.string().min(1),
      name: z.string().min(1),
    })
    .nullable(),
  createdAt: ISO_TS,
  lastMessageAt: ISO_TS,
});

export const coachMessageDtoSchema = z.object({
  id: z.string().min(1),
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1),
  ts: ISO_TS,
});

export const coachConversationDetailSchema = coachConversationSummarySchema.extend({
  /** Rolling Claude-generated summary of pre-90d messages, or null. */
  summary: z.string().nullable(),
  messages: z.array(coachMessageDtoSchema),
});

export type CoachConversationSummary = z.infer<typeof coachConversationSummarySchema>;
export type CoachMessageDto = z.infer<typeof coachMessageDtoSchema>;
export type CoachConversationDetail = z.infer<typeof coachConversationDetailSchema>;
