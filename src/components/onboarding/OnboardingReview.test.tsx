// @vitest-environment jsdom
/*
 * OnboardingReview tests cover the validation-driven commit gating
 * + the editing affordances (rename identity, remove identity, remove
 * habit, change tone/horizon). The component is pure (commit happens
 * in the parent) so no fetch mocking needed.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { OnboardingReview } from "./OnboardingReview";
import type { SynthesizedProfile } from "@/lib/prompts/onboarding-synthesis";

const HABIT = (name = "Morning page") => ({
  name,
  type: "boolean" as const,
  frequency: { type: "daily" as const },
  durationMinutes: 10,
  why: "Externalize the noise so the day starts clean.",
  howToStart: "Notebook on the bedside, pen capped beside it.",
  keepGoing: "One page only — perfectionism is the trap.",
});

const VALID_SYNTHESIS: SynthesizedProfile = {
  name: "Anya",
  narrative: "Anya is rebuilding a writing practice that lapsed during a difficult quarter.",
  coachingTone: "balanced",
  coachingNote: "Responds best to specificity over encouragement.",
  commitmentHorizon: "month",
  identities: [
    {
      name: "someone who writes every morning",
      origin: "She mentioned the journal she stopped opening.",
      habits: [HABIT(), HABIT("Read before bed")],
    },
    {
      name: "someone who walks daily",
      origin: "She brought up the afternoon energy crash.",
      habits: [HABIT("Afternoon walk")],
    },
  ],
};

describe("OnboardingReview — initial render", () => {
  it("pre-fills name, narrative, tone, horizon, and identity cards", () => {
    render(<OnboardingReview synthesis={VALID_SYNTHESIS} onCommit={vi.fn()} onBack={vi.fn()} />);

    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Anya");
    expect((screen.getByLabelText("Narrative") as HTMLTextAreaElement).value).toContain(
      "rebuilding a writing practice",
    );
    expect(screen.getByRole("button", { name: "balanced" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "month" })).toHaveAttribute("aria-pressed", "true");
    // Both identity cards rendered.
    expect(screen.getByDisplayValue("someone who writes every morning")).toBeInTheDocument();
    expect(screen.getByDisplayValue("someone who walks daily")).toBeInTheDocument();
  });

  it("Commit button is enabled when the synthesis is valid", () => {
    render(<OnboardingReview synthesis={VALID_SYNTHESIS} onCommit={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByRole("button", { name: /commit/i })).toBeEnabled();
  });
});

describe("OnboardingReview — editing", () => {
  it("flipping coachingTone via chip group updates the committed value", async () => {
    const onCommit = vi.fn();
    render(<OnboardingReview synthesis={VALID_SYNTHESIS} onCommit={onCommit} onBack={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: "direct" }));
    await userEvent.click(screen.getByRole("button", { name: /commit/i }));

    expect(onCommit).toHaveBeenCalledOnce();
    expect(onCommit.mock.calls[0][0]).toMatchObject({ coachingTone: "direct" });
  });

  it("editing the narrative textarea is reflected on commit", async () => {
    const onCommit = vi.fn();
    render(<OnboardingReview synthesis={VALID_SYNTHESIS} onCommit={onCommit} onBack={vi.fn()} />);

    const narrative = screen.getByLabelText("Narrative") as HTMLTextAreaElement;
    await userEvent.clear(narrative);
    await userEvent.type(narrative, "She is the careful one in the room.");
    await userEvent.click(screen.getByRole("button", { name: /commit/i }));

    expect(onCommit.mock.calls[0][0].narrative).toBe("She is the careful one in the room.");
  });

  it("removing an identity reduces the committed identities array", async () => {
    const onCommit = vi.fn();
    const threeIdentities: SynthesizedProfile = {
      ...VALID_SYNTHESIS,
      identities: [
        VALID_SYNTHESIS.identities[0],
        VALID_SYNTHESIS.identities[1],
        {
          name: "someone who reads serious books",
          origin: "She mentioned the book she keeps starting over.",
          habits: [HABIT("Read 20 pages")],
        },
      ],
    };
    render(<OnboardingReview synthesis={threeIdentities} onCommit={onCommit} onBack={vi.fn()} />);

    await userEvent.click(
      screen.getByRole("button", { name: /remove identity someone who reads serious books/i }),
    );
    await userEvent.click(screen.getByRole("button", { name: /commit/i }));

    const submitted = onCommit.mock.calls[0][0] as SynthesizedProfile;
    expect(submitted.identities).toHaveLength(2);
    expect(submitted.identities.some((i) => i.name === "someone who reads serious books")).toBe(
      false,
    );
  });

  it("removing every habit from an identity surfaces the validation hint + disables Commit", async () => {
    render(<OnboardingReview synthesis={VALID_SYNTHESIS} onCommit={vi.fn()} onBack={vi.fn()} />);

    // The first identity has 2 habits — strip both.
    const remove1 = screen.getByRole("button", { name: /remove practice morning page/i });
    await userEvent.click(remove1);
    const remove2 = screen.getByRole("button", { name: /remove practice read before bed/i });
    await userEvent.click(remove2);

    expect(screen.getByText(/every identity needs at least one practice/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /commit/i })).toBeDisabled();
  });
});

describe("OnboardingReview — validation gate", () => {
  it("disables Commit when only one identity remains (schema requires ≥ 2)", async () => {
    render(<OnboardingReview synthesis={VALID_SYNTHESIS} onCommit={vi.fn()} onBack={vi.fn()} />);

    await userEvent.click(
      screen.getByRole("button", { name: /remove identity someone who walks daily/i }),
    );

    expect(screen.getByText(/need at least 2 identities/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /commit/i })).toBeDisabled();
  });

  it("disables Commit when an identity has an empty name", async () => {
    render(<OnboardingReview synthesis={VALID_SYNTHESIS} onCommit={vi.fn()} onBack={vi.fn()} />);

    const nameInput = screen.getByDisplayValue("someone who writes every morning");
    await userEvent.clear(nameInput);

    expect(screen.getByText(/every identity needs a name/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /commit/i })).toBeDisabled();
  });
});

describe("OnboardingReview — back button", () => {
  it("calls onBack when the 'more questions' link is clicked", async () => {
    const onBack = vi.fn();
    render(<OnboardingReview synthesis={VALID_SYNTHESIS} onCommit={vi.fn()} onBack={onBack} />);

    await userEvent.click(screen.getByRole("button", { name: /more questions/i }));
    expect(onBack).toHaveBeenCalledOnce();
  });
});

describe("OnboardingReview — busy state", () => {
  it("disables Commit + shows 'Saving…' while busy", () => {
    render(
      <OnboardingReview synthesis={VALID_SYNTHESIS} busy onCommit={vi.fn()} onBack={vi.fn()} />,
    );
    const btn = screen.getByRole("button", { name: /saving/i });
    expect(btn).toBeDisabled();
  });
});

describe("OnboardingReview — IdentityEditor structure", () => {
  it("each identity card scopes its inputs (changing one doesn't leak)", async () => {
    const onCommit = vi.fn();
    render(<OnboardingReview synthesis={VALID_SYNTHESIS} onCommit={onCommit} onBack={vi.fn()} />);

    // Find the first identity's card by its name input, then change just that.
    const writerInput = screen.getByDisplayValue("someone who writes every morning");
    await userEvent.clear(writerInput);
    await userEvent.type(writerInput, "someone who shows up to the page");

    await userEvent.click(screen.getByRole("button", { name: /commit/i }));

    const submitted = onCommit.mock.calls[0][0] as SynthesizedProfile;
    expect(submitted.identities[0].name).toBe("someone who shows up to the page");
    // The other identity wasn't touched.
    expect(submitted.identities[1].name).toBe("someone who walks daily");

    // Sanity check: getByDisplayValue would throw if duplicate names exist.
    expect(within(document.body).getByDisplayValue("someone who walks daily")).toBeInTheDocument();
  });
});
