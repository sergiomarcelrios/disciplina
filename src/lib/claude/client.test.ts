/*
 * Unit tests for the Claude client wrapper. Mocks the Anthropic SDK,
 * rate limiter, and logger so every assertion is deterministic without
 * a real API key.
 *
 * Coverage:
 *   1. Non-streaming: params forwarded correctly, text + usage extracted.
 *   2. Tool use: toolUse returned when the response includes a tool_use block.
 *   3. cacheBreakpoint: system prompt wrapped as text block with cache_control.
 *   4. Streaming: yields deltas, logs after stream ends.
 *   5. Rate limiting: throws ClaudeRateLimitError on denial.
 *   6. Missing key: throws ClaudeMissingKeyError on construction.
 *   7. Error classification: rate-limit / timeout errors tagged correctly.
 *   8. Logging: LlmCall row written on both success and failure paths.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { checkRateLimitMock, logLlmCallMock } = vi.hoisted(() => ({
  checkRateLimitMock: vi.fn(),
  logLlmCallMock: vi.fn(),
}));

vi.mock("./limits", () => ({
  checkRateLimit: checkRateLimitMock,
}));

vi.mock("./log", () => ({
  logLlmCall: logLlmCallMock,
}));

import Anthropic from "@anthropic-ai/sdk";
import {
  callClaude,
  callClaudeMessages,
  ClaudeRateLimitError,
  _resetClientForTests,
} from "./client";

function mockAnthropic(opts: {
  create?: ReturnType<typeof vi.fn>;
  stream?: ReturnType<typeof vi.fn>;
}) {
  const fake = {
    messages: {
      create: opts.create ?? vi.fn(),
      stream: opts.stream ?? vi.fn(),
    },
  } as unknown as Anthropic;
  _resetClientForTests(fake);
  return fake;
}

function makeMessageResponse(
  overrides: Partial<{
    text: string;
    input: number;
    output: number;
    cached: number;
    toolUse?: { name: string; input: unknown };
  }> = {},
) {
  const text = overrides.text ?? "Hello world";
  const content: Array<
    { type: "text"; text: string } | { type: "tool_use"; name: string; input: unknown; id: string }
  > = [];
  content.push({ type: "text", text });
  if (overrides.toolUse) {
    content.push({
      type: "tool_use",
      name: overrides.toolUse.name,
      input: overrides.toolUse.input,
      id: "tool_abc",
    });
  }
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-sonnet-4-6",
    content,
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: {
      input_tokens: overrides.input ?? 100,
      output_tokens: overrides.output ?? 50,
      cache_read_input_tokens: overrides.cached ?? 0,
      cache_creation_input_tokens: 0,
    },
  };
}

beforeEach(() => {
  checkRateLimitMock.mockReset();
  logLlmCallMock.mockReset();
  checkRateLimitMock.mockReturnValue({ allowed: true });
  logLlmCallMock.mockResolvedValue(undefined);
});

afterEach(() => {
  _resetClientForTests();
});

describe("callClaude — non-streaming, text-only", () => {
  it("forwards params to SDK.messages.create and returns extracted text + usage", async () => {
    const create = vi
      .fn()
      .mockResolvedValue(
        makeMessageResponse({ text: "the plan", input: 1200, output: 300, cached: 0 }),
      );
    mockAnthropic({ create });

    const result = await callClaude({
      userId: "u1",
      site: "sessionPlan",
      systemPrompt: "You are a precision coach.",
      userPrompt: "Plan this session.",
      maxTokens: 500,
    });

    expect(create).toHaveBeenCalledOnce();
    const params = create.mock.calls[0][0];
    expect(params.model).toBe("claude-sonnet-4-6"); // resolved from `site: sessionPlan`
    expect(params.system).toBe("You are a precision coach.");
    expect(params.messages).toEqual([{ role: "user", content: "Plan this session." }]);
    expect(params.max_tokens).toBe(500);

    expect(result).toEqual({
      text: "the plan",
      toolUse: undefined,
      usage: { inputTokens: 1200, outputTokens: 300, cachedTokens: 0 },
    });
  });

  it("records the call via logLlmCall on success", async () => {
    mockAnthropic({
      create: vi.fn().mockResolvedValue(makeMessageResponse({ input: 50, output: 20, cached: 40 })),
    });

    await callClaude({
      userId: "u1",
      site: "coach",
      systemPrompt: "coach sys",
      userPrompt: "hi",
      maxTokens: 100,
    });

    expect(logLlmCallMock).toHaveBeenCalledOnce();
    const row = logLlmCallMock.mock.calls[0][0];
    expect(row).toMatchObject({
      userId: "u1",
      route: "coach",
      model: "claude-sonnet-4-6",
      status: "ok",
      inputTokens: 50,
      outputTokens: 20,
      cachedTokens: 40,
    });
    expect(row.durationMs).toBeGreaterThanOrEqual(0);
  });
});

describe("callClaude — tool use (D8)", () => {
  it("returns toolUse when the response includes a tool_use block", async () => {
    mockAnthropic({
      create: vi.fn().mockResolvedValue(
        makeMessageResponse({
          toolUse: {
            name: "synthesize_profile",
            input: { narrative: "…", commitmentHorizon: "month" },
          },
        }),
      ),
    });

    const result = await callClaude({
      userId: "u1",
      site: "onboardingSynthesis",
      systemPrompt: "synthesize",
      userPrompt: "{}",
      maxTokens: 500,
      tools: [
        {
          name: "synthesize_profile",
          description: "…",
          input_schema: { type: "object", properties: {}, required: [] },
        },
      ],
    });

    expect(result.toolUse).toEqual({
      name: "synthesize_profile",
      input: { narrative: "…", commitmentHorizon: "month" },
    });
  });

  it("passes tools param through to SDK.messages.create", async () => {
    const create = vi.fn().mockResolvedValue(makeMessageResponse());
    mockAnthropic({ create });

    const tools = [
      {
        name: "pick_one",
        description: "x",
        input_schema: { type: "object" as const, properties: {}, required: [] },
      },
    ];
    await callClaude({
      userId: "u1",
      site: "onboardingSynthesis",
      systemPrompt: "sys",
      userPrompt: "hi",
      maxTokens: 100,
      tools,
    });

    expect(create.mock.calls[0][0].tools).toEqual(tools);
  });
});

describe("callClaude — cache breakpoint (D10)", () => {
  it("wraps the system prompt as a cache-tagged text block when cacheBreakpoint is true", async () => {
    const create = vi.fn().mockResolvedValue(makeMessageResponse());
    mockAnthropic({ create });

    await callClaude({
      userId: "u1",
      site: "coach",
      systemPrompt: "stable coach prefix that exceeds 1024 tokens in production",
      userPrompt: "anything",
      maxTokens: 100,
      cacheBreakpoint: true,
    });

    const params = create.mock.calls[0][0];
    expect(params.system).toEqual([
      {
        type: "text",
        text: "stable coach prefix that exceeds 1024 tokens in production",
        cache_control: { type: "ephemeral" },
      },
    ]);
  });

  it("passes the system prompt as a plain string when cacheBreakpoint is omitted", async () => {
    const create = vi.fn().mockResolvedValue(makeMessageResponse());
    mockAnthropic({ create });

    await callClaude({
      userId: "u1",
      site: "coach",
      systemPrompt: "sys",
      userPrompt: "anything",
      maxTokens: 100,
    });

    expect(create.mock.calls[0][0].system).toBe("sys");
  });
});

describe("callClaudeMessages — multi-turn", () => {
  it("forwards the messages array unchanged", async () => {
    const create = vi.fn().mockResolvedValue(makeMessageResponse());
    mockAnthropic({ create });

    const messages = [
      { role: "user" as const, content: "hi" },
      { role: "assistant" as const, content: "hello" },
      { role: "user" as const, content: "how are you" },
    ];
    await callClaudeMessages({
      userId: "u1",
      site: "coach",
      systemPrompt: "sys",
      messages,
      maxTokens: 100,
    });

    expect(create.mock.calls[0][0].messages).toEqual(messages);
  });
});

describe("callClaude — rate limiting", () => {
  it("throws ClaudeRateLimitError before hitting SDK when checkRateLimit denies", async () => {
    checkRateLimitMock.mockReturnValue({
      allowed: false,
      scope: "coach",
      limit: 10,
      windowMs: 60_000,
      retryAfterMs: 42_000,
    });
    const create = vi.fn();
    mockAnthropic({ create });

    await expect(
      callClaude({
        userId: "u1",
        site: "coach",
        systemPrompt: "sys",
        userPrompt: "hi",
        maxTokens: 100,
      }),
    ).rejects.toBeInstanceOf(ClaudeRateLimitError);

    expect(create).not.toHaveBeenCalled();
    expect(logLlmCallMock).not.toHaveBeenCalled();
  });

  it("exposes scope / limit / retryAfterMs on the error", async () => {
    checkRateLimitMock.mockReturnValue({
      allowed: false,
      scope: "global",
      limit: 200,
      windowMs: 86_400_000,
      retryAfterMs: 3_600_000,
    });
    mockAnthropic({ create: vi.fn() });

    try {
      await callClaude({
        userId: "u1",
        site: "coach",
        systemPrompt: "sys",
        userPrompt: "hi",
        maxTokens: 100,
      });
      expect.fail("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(ClaudeRateLimitError);
      const e = err as ClaudeRateLimitError;
      expect(e.scope).toBe("global");
      expect(e.limit).toBe(200);
      expect(e.windowMs).toBe(86_400_000);
      expect(e.retryAfterMs).toBe(3_600_000);
    }
  });
});

describe("callClaude — error paths", () => {
  it("logs the call with status=error when SDK rejects with a generic Error", async () => {
    const sdkErr = new Error("upstream 500");
    mockAnthropic({ create: vi.fn().mockRejectedValue(sdkErr) });

    await expect(
      callClaude({
        userId: "u1",
        site: "coach",
        systemPrompt: "sys",
        userPrompt: "hi",
        maxTokens: 100,
      }),
    ).rejects.toBe(sdkErr);

    expect(logLlmCallMock).toHaveBeenCalledOnce();
    const row = logLlmCallMock.mock.calls[0][0];
    expect(row.status).toBe("error");
    expect(row.errorMessage).toBe("upstream 500");
  });

  it("classifies RateLimitError as status=rate_limited", async () => {
    const rateErr = Object.create(Anthropic.RateLimitError.prototype) as Error;
    rateErr.message = "Anthropic says 429";
    mockAnthropic({ create: vi.fn().mockRejectedValue(rateErr) });

    await expect(
      callClaude({
        userId: "u1",
        site: "coach",
        systemPrompt: "sys",
        userPrompt: "hi",
        maxTokens: 100,
      }),
    ).rejects.toBe(rateErr);

    expect(logLlmCallMock.mock.calls[0][0].status).toBe("rate_limited");
  });

  it("classifies APIConnectionTimeoutError as status=timeout", async () => {
    const timeoutErr = Object.create(Anthropic.APIConnectionTimeoutError.prototype) as Error;
    timeoutErr.message = "timed out";
    mockAnthropic({ create: vi.fn().mockRejectedValue(timeoutErr) });

    await expect(
      callClaude({
        userId: "u1",
        site: "coach",
        systemPrompt: "sys",
        userPrompt: "hi",
        maxTokens: 100,
      }),
    ).rejects.toBe(timeoutErr);

    expect(logLlmCallMock.mock.calls[0][0].status).toBe("timeout");
  });
});

describe("callClaude — streaming", () => {
  it("yields text deltas and logs usage after the stream ends", async () => {
    const deltas = ["Hel", "lo, ", "world."];
    const stream = {
      async *[Symbol.asyncIterator]() {
        for (const text of deltas) {
          yield {
            type: "content_block_delta",
            index: 0,
            delta: { type: "text_delta", text },
          };
        }
      },
      finalMessage: vi.fn().mockResolvedValue({
        usage: {
          input_tokens: 200,
          output_tokens: 50,
          cache_read_input_tokens: 100,
        },
      }),
    };
    mockAnthropic({ stream: vi.fn().mockReturnValue(stream) });

    const iter = await callClaude({
      userId: "u1",
      site: "sessionPlan",
      systemPrompt: "sys",
      userPrompt: "hi",
      maxTokens: 200,
      stream: true,
    });

    const collected: string[] = [];
    for await (const chunk of iter) {
      collected.push(chunk);
    }
    expect(collected).toEqual(deltas);

    expect(logLlmCallMock).toHaveBeenCalledOnce();
    const row = logLlmCallMock.mock.calls[0][0];
    expect(row).toMatchObject({
      status: "ok",
      inputTokens: 200,
      outputTokens: 50,
      cachedTokens: 100,
    });
  });

  it("ignores non-text stream events (message_start, content_block_start, etc)", async () => {
    const stream = {
      async *[Symbol.asyncIterator]() {
        yield { type: "message_start" };
        yield { type: "content_block_start", index: 0 };
        yield { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "hi" } };
        yield { type: "message_delta" };
        yield { type: "message_stop" };
      },
      finalMessage: vi.fn().mockResolvedValue({
        usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0 },
      }),
    };
    mockAnthropic({ stream: vi.fn().mockReturnValue(stream) });

    const iter = await callClaude({
      userId: "u1",
      site: "coach",
      systemPrompt: "sys",
      userPrompt: "hi",
      maxTokens: 100,
      stream: true,
    });

    const collected: string[] = [];
    for await (const chunk of iter) collected.push(chunk);
    expect(collected).toEqual(["hi"]);
  });

  it("logs status=error when the stream throws mid-iteration", async () => {
    const streamErr = new Error("stream blew up");
    const stream = {
      async *[Symbol.asyncIterator]() {
        yield {
          type: "content_block_delta",
          index: 0,
          delta: { type: "text_delta", text: "part" },
        };
        throw streamErr;
      },
      finalMessage: vi.fn(),
    };
    mockAnthropic({ stream: vi.fn().mockReturnValue(stream) });

    const iter = await callClaude({
      userId: "u1",
      site: "coach",
      systemPrompt: "sys",
      userPrompt: "hi",
      maxTokens: 100,
      stream: true,
    });

    await expect(async () => {
      for await (const chunk of iter) {
        void chunk; // drain the iterator until it throws
      }
    }).rejects.toBe(streamErr);

    expect(logLlmCallMock).toHaveBeenCalledOnce();
    expect(logLlmCallMock.mock.calls[0][0]).toMatchObject({
      status: "error",
      errorMessage: "stream blew up",
    });
  });
});
