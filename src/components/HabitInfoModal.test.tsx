// @vitest-environment jsdom
/*
 * Read-only modal — small surface, small tests. Verifies the three
 * sections render only when their respective field is non-empty,
 * the empty-state fallback fires when all three are blank, and
 * Close calls the onClose callback.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { HabitInfoModal } from "./HabitInfoModal";
import type { HabitDto } from "@/lib/schemas/api-today";

const BASE: HabitDto = {
  id: "h1",
  name: "Morning walk",
  type: "boolean",
  unit: null,
  target: null,
  frequency: { type: "daily" },
  scheduledTime: null,
  scheduledTimeByDay: null,
  durationMinutes: null,
  pausedAt: null,
  identities: [{ id: "id_a", name: "The student", isPrimary: true }],
  why: "",
  howToStart: "",
  keepGoing: "",
  sessionPlan: null,
};

describe("HabitInfoModal — section visibility", () => {
  it("renders all three sections when each field is populated", () => {
    render(
      <HabitInfoModal
        habit={{
          ...BASE,
          why: "Sun on skin before screens.",
          howToStart: "Shoes by the door.",
          keepGoing: "Notice the air.",
        }}
        onClose={() => {}}
      />,
    );
    expect(screen.getByText("Why this habit")).toBeInTheDocument();
    expect(screen.getByText("How to start")).toBeInTheDocument();
    expect(screen.getByText("Keep it alive")).toBeInTheDocument();
    expect(screen.getByText("Sun on skin before screens.")).toBeInTheDocument();
  });

  it("hides sections whose field is empty", () => {
    render(
      <HabitInfoModal habit={{ ...BASE, why: "Sun on skin before screens." }} onClose={() => {}} />,
    );
    expect(screen.getByText("Why this habit")).toBeInTheDocument();
    expect(screen.queryByText("How to start")).not.toBeInTheDocument();
    expect(screen.queryByText("Keep it alive")).not.toBeInTheDocument();
  });

  it("shows the empty-state fallback when all three fields are blank", () => {
    render(<HabitInfoModal habit={BASE} onClose={() => {}} />);
    expect(screen.queryByText("Why this habit")).not.toBeInTheDocument();
    expect(screen.getByText(/Nothing written yet/)).toBeInTheDocument();
  });
});

describe("HabitInfoModal — close", () => {
  it("invokes onClose when Close is clicked", async () => {
    const onClose = vi.fn();
    render(<HabitInfoModal habit={BASE} onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
