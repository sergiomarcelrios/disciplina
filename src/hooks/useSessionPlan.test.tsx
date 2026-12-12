// @vitest-environment jsdom
/*
 * Tests for the SSE consumer hook. Builds a fake ReadableStream that
 * emits chunks one at a time so we can verify the parser handles
 * multi-event payloads, partial events split across reads, the `done`
 * terminal event, and `error` events.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

import { useSessionPlan } from "./useSessionPlan";
import type { HabitDto } from "@/lib/schemas/api-today";

const HABIT: HabitDto = {
  id: "h1",
  name: "Lift weights",
  type: "boolean",
  unit: null,
  target: null,
  frequency: { type: "daily" },
  scheduledTime: null,
  scheduledTimeByDay: null,
  durationMinutes: null,
  pausedAt: null,
  identities: [{ id: "id_a", name: "The student", isPrimary: true }],
  why: "",
  howToStart: "",
  keepGoing: "",
  sessionPlan: null,
};

function sseStream(events: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const e of events) controller.enqueue(encoder.encode(e));
      controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useSessionPlan — happy path", () => {
  it("starts in idle with the cached plan, status=idle", () => {
    const cached: HabitDto = { ...HABIT, sessionPlan: "cached plan" };
    const { result } = renderHook(() => useSessionPlan(cached));
    expect(result.current.plan).toBe("cached plan");
    expect(result.current.status).toBe("idle");
    expect(result.current.error).toBeNull();
  });

  it("resets plan to '' when generate() runs, then accumulates deltas, then ends with status=done", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        sseStream(["data: Hello\n\n", "data:  world\n\n", "event: done\ndata: ok\n\n"]),
      );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useSessionPlan(HABIT));
    await act(async () => {
      await result.current.generate("generate");
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(result.current.plan).toBe("Hello world");
    expect(result.current.status).toBe("done");
  });

  it("handles events split across read() boundaries", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      sseStream([
        // First chunk has the start of an event but not the \n\n terminator.
        "data: Hel",
        "lo\n\ndata: world\n\n",
        "event: done\ndata: ok\n\n",
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useSessionPlan(HABIT));
    await act(async () => {
      await result.current.generate("generate");
    });
    expect(result.current.plan).toBe("Helloworld");
    expect(result.current.status).toBe("done");
  });
});

describe("useSessionPlan — request shape", () => {
  it("posts mode=generate without newContext", async () => {
    const fetchMock = vi.fn().mockResolvedValue(sseStream(["event: done\ndata: ok\n\n"]));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useSessionPlan(HABIT));
    await act(async () => {
      await result.current.generate("generate");
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/claude/session-plan");
    expect(init).toMatchObject({ method: "POST" });
    const body = JSON.parse(init.body as string);
    expect(body).toEqual({ habitId: HABIT.id, mode: "generate" });
  });

  it("posts mode=revise with newContext", async () => {
    const fetchMock = vi.fn().mockResolvedValue(sseStream(["event: done\ndata: ok\n\n"]));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useSessionPlan(HABIT));
    await act(async () => {
      await result.current.generate("revise", "tired today");
    });

    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body).toEqual({
      habitId: HABIT.id,
      mode: "revise",
      newContext: "tired today",
    });
  });
});

describe("useSessionPlan — error paths", () => {
  it("sets status=error + error message on non-2xx response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("nope", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useSessionPlan(HABIT));
    await act(async () => {
      await result.current.generate("generate");
    });

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/request failed/);
  });

  it("sets status=error + error message on a stream `event: error` payload", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        sseStream([
          "data: partial chunk\n\n",
          'event: error\ndata: {"message":"upstream blew up"}\n\n',
        ]),
      );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useSessionPlan(HABIT));
    await act(async () => {
      await result.current.generate("generate");
    });

    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error).toBe("upstream blew up");
    // Partial text before the error should still be in `plan`.
    expect(result.current.plan).toBe("partial chunk");
  });

  it("sets status=error on a network failure (fetch throws)", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useSessionPlan(HABIT));
    await act(async () => {
      await result.current.generate("generate");
    });

    expect(result.current.status).toBe("error");
    expect(result.current.error).toBe("offline");
  });
});

describe("useSessionPlan — setPlan escape hatch", () => {
  it("setPlan replaces the local plan outright (used by inline edit)", () => {
    const { result } = renderHook(() => useSessionPlan(HABIT));
    act(() => result.current.setPlan("manually edited"));
    expect(result.current.plan).toBe("manually edited");
  });
});

describe("useSessionPlan — cleanup", () => {
  it("passes an AbortSignal to fetch so consumers can cancel mid-stream", async () => {
    const fetchMock = vi.fn().mockResolvedValue(sseStream(["event: done\ndata: ok\n\n"]));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useSessionPlan(HABIT));
    await act(async () => {
      await result.current.generate("generate");
    });

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("aborts the in-flight controller when the consumer unmounts", async () => {
    // Stream that never closes — simulates a long-running real Anthropic
    // call that's still streaming when the consumer goes away.
    const neverClosing = new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("data: partial\n\n"));
          // Deliberately never call controller.close() — the consumer is
          // expected to abort to free the stream.
        },
      }),
      { status: 200, headers: { "content-type": "text/event-stream" } },
    );
    const fetchMock = vi.fn().mockResolvedValue(neverClosing);
    vi.stubGlobal("fetch", fetchMock);

    const { result, unmount } = renderHook(() => useSessionPlan(HABIT));
    // Kick off the generate but DON'T await — we want it pending when we unmount.
    void act(() => {
      void result.current.generate("generate");
    });

    const signal = (fetchMock.mock.calls[0][1] as RequestInit).signal as AbortSignal;
    expect(signal.aborted).toBe(false);

    unmount();
    expect(signal.aborted).toBe(true);
  });

  it("a second generate() call aborts the first in-flight stream", async () => {
    const firstStream = new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("data: first\n\n"));
          // Don't close — relies on abort to release.
        },
      }),
      { status: 200, headers: { "content-type": "text/event-stream" } },
    );
    const secondStream = sseStream(["data: second\n\n", "event: done\ndata: ok\n\n"]);

    let callCount = 0;
    const fetchMock = vi.fn().mockImplementation(() => {
      callCount++;
      return Promise.resolve(callCount === 1 ? firstStream : secondStream);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useSessionPlan(HABIT));
    void act(() => {
      void result.current.generate("generate");
    });
    // Capture the first signal before the second call replaces it.
    const firstSignal = (fetchMock.mock.calls[0][1] as RequestInit).signal as AbortSignal;

    await act(async () => {
      await result.current.generate("generate");
    });

    // First generate's controller should have been aborted by the second call.
    expect(firstSignal.aborted).toBe(true);
    // The second stream's content should be the final state.
    expect(result.current.plan).toBe("second");
    expect(result.current.status).toBe("done");
  });
});
