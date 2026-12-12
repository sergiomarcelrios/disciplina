// @vitest-environment jsdom
/*
 * ProfileSection has three load-bearing branches: no-profile,
 * skipped, and committed. These tests pin each branch + the
 * two-step redo-onboarding confirm flow.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ProfileSection, type ProfileSummary } from "./ProfileSection";

const COMMITTED: ProfileSummary = {
  name: "Anya",
  narrative: "Anya is rebuilding a writing practice after a difficult quarter.",
  coachingTone: "balanced",
  coachingNote: "Responds to specificity over encouragement.",
  commitmentHorizon: "month",
  completedAt: new Date("2026-04-19T00:00:00Z"),
  skipped: false,
};

describe("ProfileSection — empty / skipped state", () => {
  it("shows the 'shape a profile' CTA when no profile exists", () => {
    render(<ProfileSection profile={null} onEdit={vi.fn()} onRedo={vi.fn()} />);
    expect(screen.getByText(/profile was never shaped/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /shape a profile/i })).toBeInTheDocument();
  });

  it("shows the same CTA for a skipped profile (skipped users get the same prompt to reconsider)", () => {
    const skipped: ProfileSummary = {
      ...COMMITTED,
      skipped: true,
      // skipped users have completedAt set (5.7 marks both at once),
      // but the gate logic still treats them as "not committed" so
      // they see the soft nudge to do the conversation.
    };
    render(<ProfileSection profile={skipped} onEdit={vi.fn()} onRedo={vi.fn()} />);
    expect(screen.getByText(/profile was never shaped/i)).toBeInTheDocument();
  });

  it("calls onRedo when the empty-state CTA fires", async () => {
    const onRedo = vi.fn();
    render(<ProfileSection profile={null} onEdit={vi.fn()} onRedo={onRedo} />);
    await userEvent.click(screen.getByRole("button", { name: /shape a profile/i }));
    expect(onRedo).toHaveBeenCalledOnce();
  });
});

describe("ProfileSection — committed state", () => {
  it("renders name, narrative, tone, horizon, and coachingNote", () => {
    render(<ProfileSection profile={COMMITTED} onEdit={vi.fn()} onRedo={vi.fn()} />);
    expect(screen.getByText("Anya")).toBeInTheDocument();
    expect(screen.getByText(/rebuilding a writing practice/i)).toBeInTheDocument();
    expect(screen.getByText("balanced")).toBeInTheDocument();
    expect(screen.getByText("the month")).toBeInTheDocument();
    expect(screen.getByText(/specificity over encouragement/i)).toBeInTheDocument();
  });

  it("hides the horizon block when value is 'unclear' (not informative)", () => {
    render(
      <ProfileSection
        profile={{ ...COMMITTED, commitmentHorizon: "unclear" }}
        onEdit={vi.fn()}
        onRedo={vi.fn()}
      />,
    );
    expect(screen.queryByText("Horizon")).not.toBeInTheDocument();
  });

  it("calls onEdit when the Edit button fires", async () => {
    const onEdit = vi.fn();
    render(<ProfileSection profile={COMMITTED} onEdit={onEdit} onRedo={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /edit/i }));
    expect(onEdit).toHaveBeenCalledOnce();
  });
});

describe("ProfileSection — redo onboarding two-step confirm", () => {
  it("first click reveals confirm + cancel; only the second click calls onRedo", async () => {
    const onRedo = vi.fn();
    render(<ProfileSection profile={COMMITTED} onEdit={vi.fn()} onRedo={onRedo} />);

    await userEvent.click(screen.getByRole("button", { name: /redo onboarding/i }));
    expect(onRedo).not.toHaveBeenCalled();
    expect(screen.getByText(/start the conversation over/i)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /yes, redo/i }));
    expect(onRedo).toHaveBeenCalledOnce();
  });

  it("cancel returns to the un-confirmed state without firing onRedo", async () => {
    const onRedo = vi.fn();
    render(<ProfileSection profile={COMMITTED} onEdit={vi.fn()} onRedo={onRedo} />);

    await userEvent.click(screen.getByRole("button", { name: /redo onboarding/i }));
    await userEvent.click(screen.getByRole("button", { name: /cancel/i }));

    expect(onRedo).not.toHaveBeenCalled();
    expect(screen.queryByText(/start the conversation over/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /redo onboarding/i })).toBeInTheDocument();
  });
});
