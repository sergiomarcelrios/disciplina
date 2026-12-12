// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ArchiveSection, type ArchiveWeek } from "./ArchiveSection";

const BASE_WEEK: ArchiveWeek = {
  weekKey: "2026-04-13",
  review: {
    answers: {
      "What did I build this week?": "A morning walking routine.",
      "Where did I drift from who I want to become?": "",
      "What pattern is worth naming?": "Mondays set the whole week.",
    },
  },
  essay: {
    text: "A week with a quiet shape — the walk stayed.",
    createdAt: "2026-04-20T00:00:00.000Z",
  },
};

describe("ArchiveSection", () => {
  it("renders nothing (no section) when weeks is empty", () => {
    const { container } = render(<ArchiveSection weeks={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("shows a row per week with the 'reviewed · essay' label when both exist", () => {
    render(<ArchiveSection weeks={[BASE_WEEK]} />);
    expect(screen.getByText(/week of april 13/i)).toBeInTheDocument();
    expect(screen.getByText(/reviewed · essay/)).toBeInTheDocument();
  });

  it("shows only 'reviewed' when the essay is absent", () => {
    const onlyReview: ArchiveWeek = { ...BASE_WEEK, essay: null };
    render(<ArchiveSection weeks={[onlyReview]} />);
    expect(screen.getByText(/^reviewed$/i)).toBeInTheDocument();
  });

  it("expands on click and shows non-empty review answers in WEEKLY_PROMPTS order", async () => {
    const user = userEvent.setup();
    render(<ArchiveSection weeks={[BASE_WEEK]} />);
    await user.click(screen.getByRole("button", { name: /week of april 13/i }));

    // Non-empty answers are visible.
    expect(screen.getByText("A morning walking routine.")).toBeInTheDocument();
    expect(screen.getByText("Mondays set the whole week.")).toBeInTheDocument();
    // Empty answer is skipped (its question heading should not be rendered).
    expect(
      screen.queryByText("Where did I drift from who I want to become?"),
    ).not.toBeInTheDocument();
  });

  it("shows the essay when expanded, labeled 'Letter from Claude'", async () => {
    const user = userEvent.setup();
    render(<ArchiveSection weeks={[BASE_WEEK]} />);
    await user.click(screen.getByRole("button", { name: /week of april 13/i }));

    expect(screen.getByText(/letter from claude/i)).toBeInTheDocument();
    expect(screen.getByText(BASE_WEEK.essay!.text)).toBeInTheDocument();
  });

  it("collapses on a second click", async () => {
    const user = userEvent.setup();
    render(<ArchiveSection weeks={[BASE_WEEK]} />);
    const toggle = screen.getByRole("button", { name: /week of april 13/i });
    await user.click(toggle);
    expect(screen.getByText(BASE_WEEK.essay!.text)).toBeInTheDocument();
    await user.click(toggle);
    expect(screen.queryByText(BASE_WEEK.essay!.text)).not.toBeInTheDocument();
  });
});
