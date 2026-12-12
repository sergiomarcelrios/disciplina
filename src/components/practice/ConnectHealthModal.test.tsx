// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { ConnectHealthModal } from "./ConnectHealthModal";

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
  vi.restoreAllMocks();
});

describe("ConnectHealthModal", () => {
  it("shows Connect buttons for all three providers when none are connected", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify(envelope({ providers: [], metrics: {} })), { status: 200 }),
    );

    render(<ConnectHealthModal onClose={() => {}} />, { wrapper: wrap(client()) });

    await waitFor(() => expect(screen.getByText("Whoop")).toBeInTheDocument());
    expect(screen.getByText("Oura")).toBeInTheDocument();
    expect(screen.getByText("Apple Health")).toBeInTheDocument();

    const connectBtns = screen.getAllByRole("button", { name: /^connect$/i });
    expect(connectBtns).toHaveLength(3);
  });

  it("shows Disconnect for a connected provider", async () => {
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
                metrics: ["sleepHours", "hrv"],
                connected: true,
                connectedAt: "2026-04-20T17:00:00.000Z",
                lastSyncAt: "2026-04-20T17:00:00.000Z",
              },
            ],
            metrics: {},
          }),
        ),
        { status: 200 },
      ),
    );

    render(<ConnectHealthModal onClose={() => {}} />, { wrapper: wrap(client()) });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /disconnect/i })).toBeInTheDocument(),
    );
    // Whoop + Apple still show Connect.
    expect(screen.getAllByRole("button", { name: /^connect$/i })).toHaveLength(2);
  });

  it("POSTs to /api/health when Connect is clicked", async () => {
    const fetchMock = vi.spyOn(global, "fetch");
    // First call: GET /api/health returns empty state.
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(envelope({ providers: [], metrics: {} })), { status: 200 }),
    );
    // Second call: POST /api/health returns connected oura.
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify(
          envelope({
            providers: [
              {
                id: "hp-1",
                providerId: "oura",
                name: "Oura",
                blurb: "sleep, readiness, temperature",
                metrics: ["sleepHours"],
                connected: true,
                connectedAt: "2026-04-20T17:00:00.000Z",
                lastSyncAt: "2026-04-20T17:00:00.000Z",
              },
            ],
            metrics: {},
          }),
        ),
        { status: 200 },
      ),
    );

    render(<ConnectHealthModal onClose={() => {}} />, { wrapper: wrap(client()) });

    // Wait for the GET to resolve so the Connect buttons aren't disabled
    // behind the query's isPending.
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: /^connect$/i })).toHaveLength(3),
    );
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: /^connect$/i })[0]).not.toBeDisabled(),
    );

    const user = userEvent.setup();
    // Navigate from the "Oura" heading to its sibling Connect button by
    // walking up to the row (the row is two levels up: text → wrapper →
    // row) then down to the button.
    const ouraLabel = screen.getByText("Oura");
    let row: HTMLElement | null = ouraLabel.parentElement;
    while (row && !row.querySelector("button")) row = row.parentElement;
    expect(row).not.toBeNull();
    const connectBtn = row!.querySelector("button")!;
    expect(connectBtn.textContent?.toLowerCase()).toContain("connect");
    await user.click(connectBtn);

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find((c) => c[1]?.method === "POST");
      expect(postCall).toBeDefined();
      expect(postCall![0]).toBe("/api/health");
      expect(JSON.parse(postCall![1]!.body as string)).toEqual({ providerId: "oura" });
    });
  });
});
