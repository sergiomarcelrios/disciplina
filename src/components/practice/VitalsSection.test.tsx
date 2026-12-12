// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { VitalsSection } from "./VitalsSection";

const envelope = (data: unknown) => ({
  generatedAt: "2026-04-20T17:00:00.000Z",
  todayKey: "2026-04-20",
  weekKey: "2026-04-20",
  timezone: "America/New_York",
  data,
});

function client() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function wrap(qc: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  };
}

beforeEach(() => {
  // Pin the clock to the fixture day so "today's data" stays today.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-04-20T17:00:00.000Z"));
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("VitalsSection", () => {
  it("shows the empty state with a Connect CTA when no providers are connected", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify(envelope({ providers: [], metrics: {} })), { status: 200 }),
    );

    render(<VitalsSection />, { wrapper: wrap(client()) });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /connect a device/i })).toBeInTheDocument(),
    );
    expect(screen.getByText(/less anecdote, more pattern/i)).toBeInTheDocument();
  });

  it("renders the four vitals when a provider is connected with today's data", async () => {
    const today = "2026-04-20";
    const yesterday = "2026-04-19";
    const threeDaysAgo = "2026-04-17";
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify(
          envelope({
            providers: [
              {
                id: "hp-1",
                providerId: "oura",
                name: "Oura",
                blurb: "sleep, readiness, temperature",
                metrics: ["sleepHours", "readiness", "hrv", "recoveryScore"],
                connected: true,
                connectedAt: "2026-04-20T17:00:00.000Z",
                lastSyncAt: "2026-04-20T17:00:00.000Z",
              },
            ],
            metrics: {
              [threeDaysAgo]: {
                readiness: 70,
                hrv: 55,
                sleepHours: 7,
                recoveryScore: 60,
                sources: {
                  readiness: "oura",
                  hrv: "oura",
                  sleepHours: "oura",
                  recoveryScore: "oura",
                },
              },
              [yesterday]: {
                readiness: 72,
                hrv: 58,
                sleepHours: 7.2,
                recoveryScore: 65,
                sources: {
                  readiness: "oura",
                  hrv: "oura",
                  sleepHours: "oura",
                  recoveryScore: "oura",
                },
              },
              [today]: {
                readiness: 80,
                hrv: 65,
                sleepHours: 7.8,
                recoveryScore: 75,
                sources: {
                  readiness: "oura",
                  hrv: "oura",
                  sleepHours: "oura",
                  recoveryScore: "oura",
                },
              },
            },
          }),
        ),
        { status: 200 },
      ),
    );

    render(<VitalsSection />, { wrapper: wrap(client()) });

    // All four vitals show their label + value.
    await waitFor(() => expect(screen.getByText("Readiness")).toBeInTheDocument());
    expect(screen.getByText("HRV")).toBeInTheDocument();
    expect(screen.getByText("Sleep")).toBeInTheDocument();
    expect(screen.getByText("Recovery")).toBeInTheDocument();
    // Today's readiness 80 is displayed.
    expect(screen.getByText("80")).toBeInTheDocument();
    // Manage CTA, not Connect CTA.
    expect(screen.getByRole("button", { name: /manage/i })).toBeInTheDocument();
  });
});
