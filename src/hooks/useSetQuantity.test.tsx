// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { useSetQuantity } from "./useSetQuantity";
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

describe("useSetQuantity", () => {
  it("posts the quantity to the right endpoint", async () => {
    const client = buildClient();
    client.setQueryData(TODAY_KEY, seedEnvelope([]));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse(okEnvelopeFor(null))));

    const { result } = renderHook(() => useSetQuantity(), {
      wrapper: wrap(client),
    });
    result.current.mutate({ habitId: "h1", quantity: 30 });

    await waitFor(() =>
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/api/habits/h1/quantity",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ quantity: 30 }),
        }),
      ),
    );
  });

  it("optimistically writes a completed log with the quantity", async () => {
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

    const { result } = renderHook(() => useSetQuantity(), {
      wrapper: wrap(client),
    });
    result.current.mutate({ habitId: "h1", quantity: 45 });

    await waitFor(() => {
      const cache = client.getQueryData<ApiEnvelope<TodayData>>(TODAY_KEY);
      expect(cache?.data.logs).toHaveLength(1);
      expect(cache?.data.logs[0]).toMatchObject({
        habitId: "h1",
        completed: true,
        quantity: 45,
      });
    });

    resolveFetch!(okResponse(okEnvelopeFor(null)));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  it("optimistically removes the log when quantity = 0", async () => {
    const client = buildClient();
    client.setQueryData(
      TODAY_KEY,
      seedEnvelope([
        {
          id: "log_1",
          habitId: "h1",
          dateKey: "2026-04-17",
          ts: "2026-04-17T14:00:00.000Z",
          completed: true,
          quantity: 30,
          frictionReason: null,
        },
      ]),
    );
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

    const { result } = renderHook(() => useSetQuantity(), {
      wrapper: wrap(client),
    });
    result.current.mutate({ habitId: "h1", quantity: 0 });

    await waitFor(() => {
      const cache = client.getQueryData<ApiEnvelope<TodayData>>(TODAY_KEY);
      expect(cache?.data.logs).toEqual([]);
    });

    resolveFetch!(okResponse(okEnvelopeFor(null)));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  it("rolls back on error", async () => {
    const client = buildClient();
    const original = seedEnvelope([]);
    client.setQueryData(TODAY_KEY, original);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("boom", { status: 500 })));

    const { result } = renderHook(() => useSetQuantity(), {
      wrapper: wrap(client),
    });
    result.current.mutate({ habitId: "h1", quantity: 30 });

    await waitFor(() => expect(result.current.isError).toBe(true));
    const cache = client.getQueryData<ApiEnvelope<TodayData>>(TODAY_KEY);
    expect(cache?.data.logs).toEqual(original.data.logs);
  });
});
