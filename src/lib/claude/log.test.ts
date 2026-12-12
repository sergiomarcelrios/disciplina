/*
 * Unit tests for `logLlmCall`. Mock Prisma to verify:
 *   1. The row shape matches the LlmCallRecord input.
 *   2. `cachedTokens` defaults to 0 when omitted.
 *   3. `errorMessage` truncates at the max length.
 *   4. Insert failures are swallowed (no throw propagation).
 *   5. Insert failures report to Sentry with the right tags + context.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// `vi.mock` hoists to the top of the file, so any mocks they reference must
// also be hoisted. `vi.hoisted` runs these before the mock factories.
const { createMock, captureExceptionMock } = vi.hoisted(() => ({
  createMock: vi.fn(),
  captureExceptionMock: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    llmCall: { create: createMock },
  },
}));

vi.mock("@sentry/nextjs", () => ({
  captureException: captureExceptionMock,
}));

import { logLlmCall } from "./log";

beforeEach(() => {
  createMock.mockReset();
  captureExceptionMock.mockReset();
  createMock.mockResolvedValue({ id: "llm_test" });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("logLlmCall — happy path", () => {
  it("writes a row with every field from the record", async () => {
    await logLlmCall({
      userId: "user_123",
      route: "coach",
      model: "claude-sonnet-4-6",
      status: "ok",
      inputTokens: 1200,
      outputTokens: 450,
      cachedTokens: 900,
      durationMs: 1800,
    });

    expect(createMock).toHaveBeenCalledOnce();
    expect(createMock).toHaveBeenCalledWith({
      data: {
        userId: "user_123",
        route: "coach",
        model: "claude-sonnet-4-6",
        status: "ok",
        inputTokens: 1200,
        outputTokens: 450,
        cachedTokens: 900,
        durationMs: 1800,
        errorMessage: null,
      },
    });
  });

  it("defaults cachedTokens to 0 when omitted", async () => {
    await logLlmCall({
      userId: "user_123",
      route: "passage",
      model: "claude-haiku-4-5-20251001",
      status: "ok",
      inputTokens: 200,
      outputTokens: 120,
      durationMs: 450,
    });

    const call = createMock.mock.calls[0][0];
    expect(call.data.cachedTokens).toBe(0);
  });

  it("passes null for errorMessage when not provided", async () => {
    await logLlmCall({
      userId: "user_1",
      route: "coach",
      model: "claude-sonnet-4-6",
      status: "ok",
      inputTokens: 100,
      outputTokens: 50,
      durationMs: 200,
    });

    expect(createMock.mock.calls[0][0].data.errorMessage).toBeNull();
  });
});

describe("logLlmCall — errorMessage truncation", () => {
  it("truncates errorMessage longer than the max length", async () => {
    const longMessage = "x".repeat(1000);
    await logLlmCall({
      userId: "user_1",
      route: "coach",
      model: "claude-sonnet-4-6",
      status: "error",
      inputTokens: 0,
      outputTokens: 0,
      durationMs: 100,
      errorMessage: longMessage,
    });

    const written = createMock.mock.calls[0][0].data.errorMessage as string;
    expect(written.length).toBe(500);
    expect(written).toBe("x".repeat(500));
  });

  it("leaves short errorMessages intact", async () => {
    await logLlmCall({
      userId: "user_1",
      route: "coach",
      model: "claude-sonnet-4-6",
      status: "error",
      inputTokens: 0,
      outputTokens: 0,
      durationMs: 100,
      errorMessage: "rate_limited",
    });

    expect(createMock.mock.calls[0][0].data.errorMessage).toBe("rate_limited");
  });
});

describe("logLlmCall — failure swallowing", () => {
  it("does not throw when Prisma.create rejects", async () => {
    createMock.mockRejectedValue(new Error("DB connection lost"));

    await expect(
      logLlmCall({
        userId: "user_1",
        route: "coach",
        model: "claude-sonnet-4-6",
        status: "ok",
        inputTokens: 10,
        outputTokens: 5,
        durationMs: 100,
      }),
    ).resolves.toBeUndefined();
  });

  it("reports Prisma failures to Sentry with feature tag + call context", async () => {
    const dbErr = new Error("DB connection lost");
    createMock.mockRejectedValue(dbErr);

    await logLlmCall({
      userId: "user_1",
      route: "sessionPlan",
      model: "claude-sonnet-4-6",
      status: "error",
      inputTokens: 0,
      outputTokens: 0,
      durationMs: 200,
      errorMessage: "upstream 500",
    });

    expect(captureExceptionMock).toHaveBeenCalledOnce();
    const [capturedErr, captureOptions] = captureExceptionMock.mock.calls[0];
    expect(capturedErr).toBe(dbErr);
    expect(captureOptions).toMatchObject({
      tags: { feature: "claude-logging" },
      extra: {
        route: "sessionPlan",
        model: "claude-sonnet-4-6",
        status: "error",
      },
    });
  });
});
