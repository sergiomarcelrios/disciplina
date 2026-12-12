// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { PatternsSection, type PatternSynthesisSummary } from "./PatternsSection";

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

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const envelope = (data: unknown) => ({
  generatedAt: "2026-04-19T12:00:00.000Z",
  todayKey: "2026-04-19",
  weekKey: "2026-04-13",
  timezone: "UTC",
  data,
});

const SYNTHESIS_FIXTURE: PatternSynthesisSummary = {
  themes: ["Reading is the week's quiet anchor."],
  tensions: ["Intention to walk daily collapses on overcast mornings."],
  openings: ["Protect the hour before breakfast as writing time."],
  sourceWeekCount: 4,
  generatedAt: "2026-04-19T10:00:00.000Z",
};

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PatternsSection — gated state", () => {
  it("disables the button and explains the gate when weeklyReviewCount < 3", () => {
    render(<PatternsSection synthesis={null} weeklyReviewCount={1} />, {
      wrapper: wrap(buildClient()),
    });
    const button = screen.getByRole("button", { name: /look for patterns/i });
    expect(button).toBeDisabled();
    expect(
      screen.getByText(/pattern reading opens after 3 weekly reviews\. you have 1\./i),
    ).toBeInTheDocument();
  });
});

describe("PatternsSection — ready + empty", () => {
  it("renders the empty CTA copy and an enabled button at exactly 3 reviews", () => {
    render(<PatternsSection synthesis={null} weeklyReviewCount={3} />, {
      wrapper: wrap(buildClient()),
    });
    expect(screen.getByRole("button", { name: /look for patterns/i })).toBeEnabled();
    expect(
      screen.getByText(
        /Claude will read your recent weekly reviews and surface themes, tensions, and openings\./i,
      ),
    ).toBeInTheDocument();
  });

  it("triggers the POST and re-reads reflection on success", async () => {
    const fetchMock = vi.fn(async () =>
      json(
        envelope({
          synthesis: SYNTHESIS_FIXTURE,
          sourceWeekCount: 4,
          generatedAt: SYNTHESIS_FIXTURE.generatedAt,
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const client = buildClient();
    const invalidateSpy = vi.spyOn(client, "invalidateQueries");

    const user = userEvent.setup();
    render(<PatternsSection synthesis={null} weeklyReviewCount={5} />, { wrapper: wrap(client) });

    await user.click(screen.getByRole("button", { name: /look for patterns/i }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/claude/synthesize",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["reflection"] }));
  });

  it("surfaces the error message on a failed mutation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ error: "rate_limited" }, 429)),
    );

    const user = userEvent.setup();
    render(<PatternsSection synthesis={null} weeklyReviewCount={5} />, {
      wrapper: wrap(buildClient()),
    });
    await user.click(screen.getByRole("button", { name: /look for patterns/i }));
    expect(await screen.findByText("rate_limited")).toBeInTheDocument();
  });
});

describe("PatternsSection — ready + cached", () => {
  it("renders themes, tensions, and openings when a synthesis is present", () => {
    render(<PatternsSection synthesis={SYNTHESIS_FIXTURE} weeklyReviewCount={4} />, {
      wrapper: wrap(buildClient()),
    });
    expect(screen.getByText("Themes")).toBeInTheDocument();
    expect(screen.getByText(SYNTHESIS_FIXTURE.themes[0])).toBeInTheDocument();
    expect(screen.getByText("Tensions")).toBeInTheDocument();
    expect(screen.getByText(SYNTHESIS_FIXTURE.tensions[0])).toBeInTheDocument();
    expect(screen.getByText("Openings")).toBeInTheDocument();
    expect(screen.getByText(SYNTHESIS_FIXTURE.openings[0])).toBeInTheDocument();
  });

  it("swaps the CTA to Re-read and shows the source week count", () => {
    render(<PatternsSection synthesis={SYNTHESIS_FIXTURE} weeklyReviewCount={4} />, {
      wrapper: wrap(buildClient()),
    });
    expect(screen.getByRole("button", { name: /re-read/i })).toBeEnabled();
    expect(screen.getByText(/read across 4 weeks/i)).toBeInTheDocument();
  });

  it("omits a bucket block when its array is empty (matches prototype rule)", () => {
    const noTensions: PatternSynthesisSummary = { ...SYNTHESIS_FIXTURE, tensions: [] };
    render(<PatternsSection synthesis={noTensions} weeklyReviewCount={4} />, {
      wrapper: wrap(buildClient()),
    });
    expect(screen.queryByText("Tensions")).not.toBeInTheDocument();
    expect(screen.getByText("Themes")).toBeInTheDocument();
    expect(screen.getByText("Openings")).toBeInTheDocument();
  });
});
