import "server-only";

import { callClaudeMessages } from "@/lib/claude/client";
import { prisma } from "@/lib/db/prisma";

import { inngest } from "../client";

/*
 * Nightly coach conversation summarizer (task 6.4, D7 retention).
 *
 * Contract:
 *   - Runs at 03:00 UTC daily.
 *   - For each CoachConversation with messages older than 90 days,
 *     produce a rolling summary via Claude and delete the summarized
 *     messages.
 *   - `CoachConversation.summary` is prepended into the system prompt
 *     by buildCoachSystemPrompt — pre-90d history remains accessible
 *     to the coach, but as a compressed paragraph instead of raw
 *     message rows.
 *
 * Why nightly vs on-demand:
 *   - Cost: summarization is rare; a daily cron amortizes Claude
 *     calls across all active users rather than blocking any one
 *     coach turn.
 *   - Idempotence: if a day is missed, tomorrow's run catches up —
 *     each run is a no-op on conversations that have nothing over
 *     90d old.
 *
 * Step boundaries:
 *   - `identify` — one SELECT for conversations needing work. Cheap.
 *   - `summarize` — one Claude call per conversation, stepped so
 *     Inngest retries it in isolation on failure without re-running
 *     the identify step.
 *   - `persist` — one transaction per conversation (update summary,
 *     delete old messages). Stepped separately so a DB blip doesn't
 *     lose the summary we just paid Claude to produce.
 */

const OLD_MESSAGE_THRESHOLD_DAYS = 90;
const SUMMARIZE_MAX_MESSAGES = 200; // guardrail against runaway conversations

export const nightlyCoachSummarize = inngest.createFunction(
  {
    id: "coach-nightly-summarize",
    // A single concurrent instance — the job iterates users itself.
    // Keeps the cron predictable and avoids N parallel Claude calls.
    concurrency: 1,
    triggers: [{ cron: "TZ=UTC 0 3 * * *" }],
  },
  async ({ step, logger }) => {
    const now = new Date();
    const threshold = new Date(now.getTime() - OLD_MESSAGE_THRESHOLD_DAYS * 24 * 60 * 60 * 1000);

    const conversationIds = await step.run("identify-candidates", async () => {
      const rows = await prisma.coachConversation.findMany({
        where: {
          messages: {
            some: { ts: { lt: threshold } },
          },
        },
        select: { id: true },
      });
      return rows.map((r) => r.id);
    });

    logger.info(`[nightly-coach-summarize] candidate conversations: ${conversationIds.length}`);

    let summarized = 0;
    for (const conversationId of conversationIds) {
      try {
        // ── load state for this one conversation ──────────────
        const snapshot = await step.run(`load-${conversationId}`, async () => {
          const conversation = await prisma.coachConversation.findUnique({
            where: { id: conversationId },
            select: { id: true, userId: true, summary: true },
          });
          if (!conversation) return null;
          const oldMessages = await prisma.coachMessage.findMany({
            where: {
              conversationId,
              ts: { lt: threshold },
            },
            orderBy: { ts: "asc" },
            take: SUMMARIZE_MAX_MESSAGES,
            select: { role: true, content: true, ts: true },
          });
          if (oldMessages.length === 0) return null;
          return { conversation, oldMessages };
        });
        if (!snapshot) continue;

        // ── Claude call ──────────────────────────────────────
        const newSummary = await step.run(`summarize-${conversationId}`, async () => {
          const transcript = snapshot.oldMessages
            .map((m: { role: string; content: string }) => `${m.role}: ${m.content}`)
            .join("\n\n");
          const systemPrompt = [
            "You are maintaining a rolling summary of a coaching conversation older than 90 days.",
            "Summarize the transcript in 4-8 sentences, preserving identities, patterns, and commitments that the coach should remember.",
            "If a prior summary is provided, merge it with the new transcript — keep facts that still matter, drop details that the new transcript supersedes.",
            "Write in plain prose. No headers, no bullets. Third person about the user.",
          ].join(" ");
          const userPrompt = [
            snapshot.conversation.summary
              ? `Prior summary:\n${snapshot.conversation.summary}\n\nNew transcript (oldest → newest):`
              : "Transcript (oldest → newest):",
            "",
            transcript,
            "",
            "Write the new rolling summary.",
          ].join("\n");

          const result = await callClaudeMessages({
            userId: snapshot.conversation.userId,
            site: "coach",
            systemPrompt,
            messages: [{ role: "user", content: userPrompt }],
            maxTokens: 500,
            cacheBreakpoint: false,
          });
          return result.text.trim();
        });

        // ── persist: update summary, delete old messages ──────
        await step.run(`persist-${conversationId}`, async () => {
          const deleteCutoff = snapshot.oldMessages[snapshot.oldMessages.length - 1].ts;
          await prisma.$transaction([
            prisma.coachConversation.update({
              where: { id: conversationId },
              data: { summary: newSummary },
            }),
            prisma.coachMessage.deleteMany({
              where: {
                conversationId,
                ts: { lte: deleteCutoff },
              },
            }),
          ]);
        });

        summarized++;
      } catch (err) {
        // Log + continue — don't let one bad conversation kill the run.
        logger.error(`[nightly-coach-summarize] conversation ${conversationId} failed`, err);
      }
    }

    return {
      threshold: threshold.toISOString(),
      candidates: conversationIds.length,
      summarized,
    };
  },
);
