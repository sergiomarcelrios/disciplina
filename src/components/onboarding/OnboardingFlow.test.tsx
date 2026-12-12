// @vitest-environment jsdom
/*
 * OnboardingFlow renders the four-phase state machine. These tests
 * cover the deterministic transitions (intro → conversing on Begin;
 * conversing → synthesizing on Wrap up; intro → /today on Skip) +
 * the resume-from-persisted-conversation path. SSE behavior is owned
 * by useOnboardingTurn and tested separately.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const pushMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

import { OnboardingFlow } from "./OnboardingFlow";
import { ONBOARDING_OPENING } from "@/lib/prompts/onboarding";
import type { OnboardingMessage } from "@/lib/schemas/onboarding";

afterEach(() => {
  pushMock.mockReset();
  vi.unstubAllGlobals();
});

// OnboardingFlow uses TanStack Query mutations for synthesis + commit;
// every test render needs a QueryClient in scope. retry:false so error
// tests fail fast.
function renderWithClient(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("OnboardingFlow — initial render", () => {
  it("renders the intro when initialConversation is empty", () => {
    renderWithClient(<OnboardingFlow initialConversation={[]} />);
    expect(screen.getByText(/there are things worth asking/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /begin/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /skip for now/i })).toBeInTheDocument();
  });

  it("resumes mid-conversation when initialConversation has messages", () => {
    const initial: OnboardingMessage[] = [
      { role: "assistant", text: "What name do you go by?", ts: 1 },
      { role: "user", text: "Sam.", ts: 2 },
    ];
    renderWithClient(<OnboardingFlow initialConversation={initial} />);
    // Intro is skipped; the conversation surface (Conversation header)
    // is shown directly.
    expect(screen.getByText("Conversation")).toBeInTheDocument();
    expect(screen.getByText("Sam.")).toBeInTheDocument();
    expect(screen.queryByText(/there are things worth asking/i)).not.toBeInTheDocument();
  });
});

describe("OnboardingFlow — intro → conversing", () => {
  it("seeds the hardcoded opening message + transitions on 'Begin'", async () => {
    renderWithClient(<OnboardingFlow initialConversation={[]} />);
    await userEvent.click(screen.getByRole("button", { name: /begin/i }));

    expect(screen.getByText("Conversation")).toBeInTheDocument();
    // The seeded opening must be visible before any Claude call lands.
    expect(screen.getByText(ONBOARDING_OPENING)).toBeInTheDocument();
  });
});

describe("OnboardingFlow — skip path", () => {
  it("posts to /api/onboarding/skip and routes to /today on success", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { skipped: true } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderWithClient(<OnboardingFlow initialConversation={[]} />);
    await userEvent.click(screen.getByRole("button", { name: /skip for now/i }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/today"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/onboarding/skip",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("surfaces an error message on skip failure (returns to intro)", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("nope", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    renderWithClient(<OnboardingFlow initialConversation={[]} />);
    await userEvent.click(screen.getByRole("button", { name: /skip for now/i }));

    await waitFor(() => expect(screen.getByText(/skip failed/i)).toBeInTheDocument());
    expect(pushMock).not.toHaveBeenCalled();
    // Still on intro so user can try again.
    expect(screen.getByRole("button", { name: /begin/i })).toBeInTheDocument();
  });
});

describe("OnboardingFlow — wrap-up affordance", () => {
  it("hides 'Wrap up' until 3 user turns have been sent", () => {
    const initial: OnboardingMessage[] = [
      { role: "assistant", text: "Q1", ts: 1 },
      { role: "user", text: "A1", ts: 2 },
      { role: "assistant", text: "Q2", ts: 3 },
      { role: "user", text: "A2", ts: 4 },
    ];
    renderWithClient(<OnboardingFlow initialConversation={initial} />);
    expect(screen.queryByRole("button", { name: /wrap up/i })).not.toBeInTheDocument();
  });

  it("shows 'Wrap up' once user has sent ≥ 3 turns", () => {
    const initial: OnboardingMessage[] = [
      { role: "assistant", text: "Q1", ts: 1 },
      { role: "user", text: "A1", ts: 2 },
      { role: "assistant", text: "Q2", ts: 3 },
      { role: "user", text: "A2", ts: 4 },
      { role: "assistant", text: "Q3", ts: 5 },
      { role: "user", text: "A3", ts: 6 },
    ];
    renderWithClient(<OnboardingFlow initialConversation={initial} />);
    expect(screen.getByRole("button", { name: /wrap up/i })).toBeInTheDocument();
  });

  it("transitions to the synthesizing UI on Wrap up click (stays there while the synthesis call is pending)", async () => {
    // Stub fetch with a never-resolving promise so we can observe the
    // synthesizing phase. Without this, the unmocked fetch throws and
    // OnboardingFlow's catch fires immediately, snapping back to
    // 'conversing' before the assertion runs.
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );

    const initial: OnboardingMessage[] = [
      { role: "assistant", text: "Q1", ts: 1 },
      { role: "user", text: "A1", ts: 2 },
      { role: "assistant", text: "Q2", ts: 3 },
      { role: "user", text: "A2", ts: 4 },
      { role: "assistant", text: "Q3", ts: 5 },
      { role: "user", text: "A3", ts: 6 },
    ];
    renderWithClient(<OnboardingFlow initialConversation={initial} />);
    await userEvent.click(screen.getByRole("button", { name: /wrap up/i }));

    expect(screen.getByText(/listening back…/i)).toBeInTheDocument();
  });
});
