// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { useSkipHabit } from "./useSkipHabit";
import type { ApiEnvelope } from "@/lib/api/envelope";
import type { TodayData } from "@/lib/schemas/api-today";

const TODAY_KEY = ["today"] as const;

const seedEnvelope = (logs: TodayData["logs"] = []): ApiEnvelope<TodayData> => ({
  generatedAt: "2026-04-17T15:00:00.000Z",
  todayKey: "2026-04-17",
  weekKey: "2026-04-13",
  timezone: "America/Los_Angeles",
  data: { habits: [], logs },
});

function buildClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function wrap(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

const okResponse = (envelope: object) =>
  new Response(JSON.stringify(envelope), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const okEnvelopeFor = (log: object | null): ApiEnvelope<{ log: object | null }> => ({
  generatedAt: "2026-04-17T15:00:01.000Z",
  todayKey: "2026-04-17",
  weekKey: "2026-04-13",
  timezone: "America/Los_Angeles",
  data: { log },
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useSkipHabit", () => {
  it("posts the reason to the skip endpoint", async () => {
    const client = buildClient();
    client.setQueryData(TODAY_KEY, seedEnvelope([]));
    const fetchMock = vi.fn().mockResolvedValue(
      okResponse(
        okEnvelopeFor({
          id: "log_1",
          habitId: "h1",
          dateKey: "2026-04-17",
          ts: "2026-04-17T15:00:01.000Z",
          completed: false,
          quantity: null,
          frictionReason: "no_time",
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useSkipHabit(), { wrapper: wrap(client) });
    result.current.mutate({ habitId: "h1", reason: "no_time" });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/habits/h1/skip",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ reason: "no_time" }),
      }),
    );
  });

  it("optimistically writes a skipped log into the cache", async () => {
    const client = buildClient();
    client.setQueryData(TODAY_KEY, seedEnvelope([]));
    let resolveFetch: (r: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = resolve;
          }),
      ),
    );

    const { result } = renderHook(() => useSkipHabit(), { wrapper: wrap(client) });
    result.current.mutate({ habitId: "h1", reason: "forgot" });

    await waitFor(() => {
      const cache = client.getQueryData<ApiEnvelope<TodayData>>(TODAY_KEY);
      expect(cache?.data.logs).toHaveLength(1);
      expect(cache?.data.logs[0]).toMatchObject({
        habitId: "h1",
        completed: false,
        frictionReason: "forgot",
      });
    });

    resolveFetch!(okResponse(okEnvelopeFor(null)));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  it("rolls back the cache on error", async () => {
    const client = buildClient();
    const original = seedEnvelope([]);
    client.setQueryData(TODAY_KEY, original);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("boom", { status: 500 })));

    const { result } = renderHook(() => useSkipHabit(), { wrapper: wrap(client) });
    result.current.mutate({ habitId: "h1", reason: "forgot" });

    await waitFor(() => expect(result.current.isError).toBe(true));
    const cache = client.getQueryData<ApiEnvelope<TodayData>>(TODAY_KEY);
    expect(cache?.data.logs).toEqual(original.data.logs);
  });
});
