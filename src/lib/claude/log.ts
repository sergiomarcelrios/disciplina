/*
 * Claude call logging — writes one `LlmCall` row per call.
 *
 * Task 4.4. Composed by `src/lib/claude/client.ts` (Phase 4.3), which
 * measures duration, captures token counts from the Anthropic response,
 * and invokes `logLlmCall()` on both success and error paths.
 *
 * Intentionally swallows-and-reports-to-Sentry any DB insert failure:
 * observability must never corrupt the user-visible response. A Claude
 * call that succeeded but whose log write failed should still return
 * cleanly to the caller; the missing row is a telemetry gap, not a
 * product bug.
 */

import { prisma } from "@/lib/db/prisma";
import type { CallSite } from "./models";

export type LlmCallStatus = "ok" | "error" | "rate_limited" | "timeout";

export interface LlmCallRecord {
  userId: string;
  route: CallSite;
  model: string;
  status: LlmCallStatus;
  inputTokens: number;
  outputTokens: number;
  /** cache_read_input_tokens from Anthropic's usage response. 0 when no cache hit. */
  cachedTokens?: number;
  durationMs: number;
  /** Free-form; truncated at ~500 chars to avoid bloating the row. */
  errorMessage?: string;
}

const ERROR_MESSAGE_MAX_LEN = 500;

/**
 * Persist a single Claude call to the `LlmCall` table.
 *
 * Never throws. On insert failure, reports to Sentry and returns
 * normally — callers treat this as fire-and-forget.
 */
export async function logLlmCall(record: LlmCallRecord): Promise<void> {
  try {
    await prisma.llmCall.create({
      data: {
        userId: record.userId,
        route: record.route,
        model: record.model,
        status: record.status,
        inputTokens: record.inputTokens,
        outputTokens: record.outputTokens,
        cachedTokens: record.cachedTokens ?? 0,
        durationMs: record.durationMs,
        errorMessage: record.errorMessage
          ? record.errorMessage.slice(0, ERROR_MESSAGE_MAX_LEN)
          : null,
      },
    });
  } catch (err) {
    // Telemetry failure — report but don't propagate.
    try {
      const Sentry = await import("@sentry/nextjs");
      Sentry.captureException(err, {
        tags: { feature: "claude-logging" },
        extra: {
          route: record.route,
          model: record.model,
          status: record.status,
        },
      });
    } catch {
      // Sentry itself failed or isn't installed — last-resort console.
      console.error("[claude] logLlmCall failed:", err);
    }
  }
}
