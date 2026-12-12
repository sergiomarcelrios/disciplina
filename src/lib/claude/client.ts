/*
 * Claude client wrapper (task 4.3). The single place every AI call in
 * the app passes through. Composes:
 *   - Model resolution (`models.ts`, D15)
 *   - Rate limiting (`limits.ts`)
 *   - LlmCall persistence (`log.ts`)
 *   - Prompt caching via cache_control (D10)
 *   - Streaming / non-streaming + tool-use variants (D8, D9)
 *
 * Design:
 *   - Callers pass `site: CallSite` rather than `model: string`. The
 *     call-site is the semantically meaningful identifier; the model
 *     is a resolved implementation detail. This makes routes unable
 *     to accidentally hit the wrong default and makes model swaps
 *     env-var-only. Deviation from the TASKS 4.3 signature documented
 *     and justified in PROGRESS.md Phase 4 log.
 *   - `callClaude` is the convenience single-turn entry; `callClaudeMessages`
 *     handles multi-turn (coach conversations, onboarding turns) and is
 *     the real workhorse. The single-turn version composes the messages
 *     param and forwards.
 *   - Streaming is opt-in via `stream: true`. Returns an `AsyncIterable<string>`
 *     that yields text chunks as they arrive. Usage + status are recorded
 *     in an `LlmCall` row after the stream ends (success, error, or abort).
 *   - Tool use (D8) returns the structured input as `toolUse`. Tool use +
 *     streaming is supported by the SDK but intentionally unused per D9
 *     (parsing partial JSON is fiddly for little UX gain).
 *
 * Runtime: Node only (not Edge) — imports Prisma via `log.ts`.
 */

import Anthropic from "@anthropic-ai/sdk";
import type {
  Message,
  MessageParam,
  TextBlockParam,
  Tool,
} from "@anthropic-ai/sdk/resources/messages";

import { env } from "@/lib/env";
import { checkRateLimit } from "./limits";
import { logLlmCall, type LlmCallStatus } from "./log";
import { getModel, type CallSite } from "./models";

// ── Error types ─────────────────────────────────────────────────────────

/**
 * Thrown when the user has exceeded a Claude rate limit. Route handlers
 * should map this to HTTP 429 with a Retry-After header derived from
 * `retryAfterMs`.
 */
export class ClaudeRateLimitError extends Error {
  constructor(
    message: string,
    public readonly scope: CallSite | "global",
    public readonly limit: number,
    public readonly windowMs: number,
    public readonly retryAfterMs: number,
  ) {
    super(message);
    this.name = "ClaudeRateLimitError";
  }
}

/** Thrown when `ANTHROPIC_API_KEY` is absent at call time. */
export class ClaudeMissingKeyError extends Error {
  constructor() {
    super(
      "ANTHROPIC_API_KEY is not set. Configure it in `.env.local` for dev, and in Vercel envs for production/preview before any Claude route is invoked.",
    );
    this.name = "ClaudeMissingKeyError";
  }
}

// ── Client construction ─────────────────────────────────────────────────

/**
 * Lazy singleton. Constructed on first call so that importing this
 * module has no side effects; test harnesses can `vi.mock` it before
 * any call happens. Throws a typed error if the key is absent at
 * construction time — better than Anthropic's SDK producing an
 * auth-failed 401 deep inside a streaming iterator.
 */
let _client: Anthropic | null = null;
function getClient(): Anthropic {
  if (_client) return _client;
  if (!env.ANTHROPIC_API_KEY) throw new ClaudeMissingKeyError();
  _client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  return _client;
}

/** For tests: reset the memoized client. */
export function _resetClientForTests(next?: Anthropic): void {
  _client = next ?? null;
}

// ── Public API ──────────────────────────────────────────────────────────

export interface CallClaudeBaseArgs {
  userId: string;
  site: CallSite;
  /**
   * System prompt. When `cacheBreakpoint: true`, a `cache_control: ephemeral`
   * marker is applied to the system block so the prefix gets cached.
   */
  systemPrompt: string;
  maxTokens: number;
  tools?: Tool[];
  /** Apply Anthropic prompt caching on the system prompt (D10). */
  cacheBreakpoint?: boolean;
  /** Temperature override (defaults to SDK default of 1). */
  temperature?: number;
}

export interface CallClaudeArgs extends CallClaudeBaseArgs {
  userPrompt: string;
}

export interface CallClaudeMessagesArgs extends CallClaudeBaseArgs {
  messages: MessageParam[];
}

export interface CallClaudeResult {
  /** Concatenated text content from all text blocks. Empty when tool-use-only. */
  text: string;
  /**
   * Structured output from a tool_use block (D8). Undefined when `tools`
   * wasn't provided or Claude chose not to invoke a tool.
   */
  toolUse?: { name: string; input: unknown };
  /** Token accounting from Anthropic's `usage` response field. */
  usage: { inputTokens: number; outputTokens: number; cachedTokens: number };
}

/**
 * Single-turn call. Convenience wrapper over `callClaudeMessages` that
 * composes a 1-element `messages` array. Streaming variant returns
 * `AsyncIterable<string>`; non-streaming returns the full result.
 */
export function callClaude(args: CallClaudeArgs & { stream: true }): Promise<AsyncIterable<string>>;
export function callClaude(args: CallClaudeArgs & { stream?: false }): Promise<CallClaudeResult>;
export function callClaude(
  args: CallClaudeArgs & { stream?: boolean },
): Promise<CallClaudeResult | AsyncIterable<string>> {
  const { userPrompt, ...rest } = args;
  const forwarded = {
    ...rest,
    messages: [{ role: "user" as const, content: userPrompt }],
    stream: args.stream,
  };
  // Cast needed because `forwarded.stream` is `boolean | undefined` which
  // doesn't match either overload signature of callClaudeMessages. Runtime
  // dispatch is handled inside callClaudeMessages via the truthy check.
  return callClaudeMessages(forwarded as Parameters<typeof callClaudeMessages>[0]);
}

export function callClaudeMessages(
  args: CallClaudeMessagesArgs & { stream: true },
): Promise<AsyncIterable<string>>;
export function callClaudeMessages(
  args: CallClaudeMessagesArgs & { stream?: false },
): Promise<CallClaudeResult>;
export async function callClaudeMessages(
  args: CallClaudeMessagesArgs & { stream?: boolean },
): Promise<CallClaudeResult | AsyncIterable<string>> {
  // Rate-limit gate — throws before any Anthropic API traffic.
  const rl = checkRateLimit(args.userId, args.site);
  if (!rl.allowed) {
    throw new ClaudeRateLimitError(
      `Rate limit exceeded for ${rl.scope} — ${rl.limit} calls per ${rl.windowMs}ms window. Retry in ${rl.retryAfterMs}ms.`,
      rl.scope,
      rl.limit,
      rl.windowMs,
      rl.retryAfterMs,
    );
  }

  const model = getModel(args.site);
  const system = buildSystemParam(args.systemPrompt, args.cacheBreakpoint ?? false);

  const start = Date.now();
  const logCtx = { userId: args.userId, route: args.site, model };

  if (args.stream) {
    return makeStreamingIterable({
      client: getClient(),
      params: {
        model,
        max_tokens: args.maxTokens,
        temperature: args.temperature,
        system,
        messages: args.messages,
        tools: args.tools,
      },
      start,
      logCtx,
    });
  }

  // Non-streaming path.
  try {
    const response = await getClient().messages.create({
      model,
      max_tokens: args.maxTokens,
      temperature: args.temperature,
      system,
      messages: args.messages,
      tools: args.tools,
    });

    const result = extractResult(response);
    await logLlmCall({
      ...logCtx,
      status: "ok",
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      cachedTokens: result.usage.cachedTokens,
      durationMs: Date.now() - start,
    });
    return result;
  } catch (err) {
    await logLlmCall({
      ...logCtx,
      status: classifyError(err),
      inputTokens: 0,
      outputTokens: 0,
      cachedTokens: 0,
      durationMs: Date.now() - start,
      errorMessage: messageOf(err),
    });
    throw err;
  }
}

// ── Internals ───────────────────────────────────────────────────────────

function buildSystemParam(
  systemPrompt: string,
  cacheBreakpoint: boolean,
): string | TextBlockParam[] {
  if (!cacheBreakpoint) return systemPrompt;
  // Anthropic requires an array of content blocks for cache_control. The
  // `ephemeral` type gets a 5-minute TTL — matches within-session
  // continuation per D10.
  return [
    {
      type: "text",
      text: systemPrompt,
      cache_control: { type: "ephemeral" },
    },
  ];
}

function extractResult(response: Message): CallClaudeResult {
  const text = response.content
    .filter((b): b is Extract<typeof b, { type: "text" }> => b.type === "text")
    .map((b) => b.text)
    .join("");

  const toolUseBlock = response.content.find(
    (b): b is Extract<typeof b, { type: "tool_use" }> => b.type === "tool_use",
  );

  return {
    text,
    toolUse: toolUseBlock ? { name: toolUseBlock.name, input: toolUseBlock.input } : undefined,
    usage: {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      cachedTokens: response.usage.cache_read_input_tokens ?? 0,
    },
  };
}

interface StreamingParams {
  client: Anthropic;
  params: Parameters<Anthropic["messages"]["stream"]>[0];
  start: number;
  logCtx: { userId: string; route: CallSite; model: string };
}

/**
 * Wrap the SDK's `messages.stream()` in an `AsyncIterable<string>` that
 * yields text chunks and writes a single `LlmCall` row after the stream
 * resolves or rejects. Uses `try/finally` so aborts still log.
 */
async function* makeStreamingIterable(ctx: StreamingParams): AsyncIterable<string> {
  const stream = ctx.client.messages.stream(ctx.params);
  let status: LlmCallStatus = "ok";
  let errorMessage: string | undefined;
  let inputTokens = 0;
  let outputTokens = 0;
  let cachedTokens = 0;

  try {
    for await (const event of stream) {
      // Text deltas — the only event type consumers need.
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        yield event.delta.text;
      }
    }
    // Capture usage after the stream resolves.
    const final = await stream.finalMessage();
    inputTokens = final.usage.input_tokens;
    outputTokens = final.usage.output_tokens;
    cachedTokens = final.usage.cache_read_input_tokens ?? 0;
  } catch (err) {
    status = classifyError(err);
    errorMessage = messageOf(err);
    throw err;
  } finally {
    await logLlmCall({
      ...ctx.logCtx,
      status,
      inputTokens,
      outputTokens,
      cachedTokens,
      durationMs: Date.now() - ctx.start,
      errorMessage,
    });
  }
}

function classifyError(err: unknown): LlmCallStatus {
  if (err instanceof Anthropic.RateLimitError) return "rate_limited";
  if (err instanceof Anthropic.APIConnectionTimeoutError) return "timeout";
  return "error";
}

function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
