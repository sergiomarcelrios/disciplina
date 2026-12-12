// @vitest-environment jsdom
/*
 * ProfileEditModal pre-fills from the profile, lets the user edit each
 * field, and emits the final values via onSave. Pure component — no
 * fetch mocking needed.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ProfileEditModal } from "./ProfileEditModal";
import type { ProfileSummary } from "./ProfileSection";

const COMMITTED: ProfileSummary = {
  name: "Anya",
  narrative: "Anya is rebuilding a writing practice.",
  coachingTone: "balanced",
  coachingNote: "Responds to specificity.",
  commitmentHorizon: "month",
  completedAt: new Date("2026-04-19T00:00:00Z"),
  skipped: false,
};

describe("ProfileEditModal — pre-fill", () => {
  it("pre-fills name, narrative, tone, note, horizon from the profile", () => {
    render(<ProfileEditModal profile={COMMITTED} onClose={vi.fn()} onSave={vi.fn()} />);
    expect(screen.getByLabelText("Name")).toHaveValue("Anya");
    expect(screen.getByLabelText("Narrative")).toHaveValue(
      "Anya is rebuilding a writing practice.",
    );
    expect(screen.getByLabelText("Coaching note")).toHaveValue("Responds to specificity.");
    expect(screen.getByRole("button", { name: "balanced" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "month" })).toHaveAttribute("aria-pressed", "true");
  });

  it("falls back to balanced/unclear when profile has no tone or horizon set", () => {
    render(
      <ProfileEditModal
        profile={{
          ...COMMITTED,
          coachingTone: null,
          commitmentHorizon: null,
        }}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "balanced" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "unclear" })).toHaveAttribute("aria-pressed", "true");
  });

  it("renders empty fields when profile is null (first-edit path)", () => {
    render(<ProfileEditModal profile={null} onClose={vi.fn()} onSave={vi.fn()} />);
    expect(screen.getByLabelText("Name")).toHaveValue("");
    expect(screen.getByLabelText("Narrative")).toHaveValue("");
  });
});

describe("ProfileEditModal — save", () => {
  it("emits the edited values on Save click", async () => {
    const onSave = vi.fn();
    render(<ProfileEditModal profile={COMMITTED} onClose={vi.fn()} onSave={onSave} />);

    const name = screen.getByLabelText("Name");
    await userEvent.clear(name);
    await userEvent.type(name, "Sam");

    await userEvent.click(screen.getByRole("button", { name: "direct" }));

    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    expect(onSave).toHaveBeenCalledOnce();
    expect(onSave.mock.calls[0][0]).toMatchObject({
      name: "Sam",
      coachingTone: "direct",
      narrative: "Anya is rebuilding a writing practice.",
    });
  });

  it("disables the Save button + shows 'Saving…' when busy", () => {
    render(<ProfileEditModal profile={COMMITTED} busy onClose={vi.fn()} onSave={vi.fn()} />);
    const btn = screen.getByRole("button", { name: /saving/i });
    expect(btn).toBeDisabled();
  });

  it("close button calls onClose without saving", async () => {
    const onClose = vi.fn();
    const onSave = vi.fn();
    render(<ProfileEditModal profile={COMMITTED} onClose={onClose} onSave={onSave} />);

    await userEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onSave).not.toHaveBeenCalled();
  });
});
