// @vitest-environment jsdom
/*
 * IdentitiesView render tests. Mirrors TodayView.test.tsx fixture pattern
 * (build a fully-formed `ApiEnvelope<BecomingData>` and feed it as
 * `initialData` so TanStack Query hydrates synchronously).
 *
 * The view's responsibilities under test:
 *   - One section per identity (empty groups still render so the user can
 *     act on them).
 *   - Habits appear under EVERY identity that carries them; secondary
 *     identities show an "also: X" badge.
 *   - Zero-identities case shows the begin-here empty state.
 *   - "+ name another identity" CTA respects the optional `onAddIdentity`
 *     prop (disabled when not provided).
 *   - Edit click opens EditHabitModal mounted at the view level.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { IdentitiesView } from "./IdentitiesView";
import type { ApiEnvelope } from "@/lib/api/envelope";
import type { BecomingData } from "@/lib/schemas/api-becoming";
import type { HabitDto } from "@/lib/schemas/api-today";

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

const baseHabit = (overrides: Partial<HabitDto> & Pick<HabitDto, "id" | "name">): HabitDto => ({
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
  ...overrides,
});

const envelope = (
  identities: BecomingData["identities"],
  habits: HabitDto[] = [],
  logs: BecomingData["logs"] = [],
  tz = "UTC",
): ApiEnvelope<BecomingData> => ({
  generatedAt: "2026-04-19T12:00:00.000Z",
  todayKey: "2026-04-19",
  weekKey: "2026-04-13",
  timezone: tz,
  data: { identities, habits, logs },
});

function renderView(initial: ApiEnvelope<BecomingData>, opts: { onAddIdentity?: () => void } = {}) {
  const client = buildClient();
  return {
    client,
    ...render(<IdentitiesView initialData={initial} onAddIdentity={opts.onAddIdentity} />, {
      wrapper: wrap(client),
    }),
  };
}

describe("IdentitiesView — empty state", () => {
  it("renders the begin-here empty state when zero identities exist", () => {
    renderView(envelope([], [], []));
    expect(screen.getByText(/become who you want to be/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /name an identity/i })).toBeInTheDocument();
  });

  it("disables the empty-state CTA when no onAddIdentity is provided", () => {
    renderView(envelope([], [], []));
    expect(screen.getByRole("button", { name: /name an identity/i })).toBeDisabled();
  });

  it("calls onAddIdentity when the empty-state CTA is clicked", async () => {
    const onAdd = vi.fn();
    renderView(envelope([], [], []), { onAddIdentity: onAdd });
    await userEvent.click(screen.getByRole("button", { name: /name an identity/i }));
    expect(onAdd).toHaveBeenCalledOnce();
  });
});

describe("IdentitiesView — identity sections", () => {
  it("renders one section per identity, including identities with no habits", () => {
    const initial = envelope(
      [
        { id: "id_a", name: "The student" },
        { id: "id_b", name: "The person who moves" },
      ],
      [
        baseHabit({
          id: "h1",
          name: "Read",
          identities: [{ id: "id_a", name: "The student", isPrimary: true }],
        }),
      ],
    );
    renderView(initial);

    expect(screen.getByRole("heading", { name: "The student" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "The person who moves" })).toBeInTheDocument();
  });

  it("shows the no-habits-yet message under empty identity sections", () => {
    const initial = envelope([{ id: "id_b", name: "The person who moves" }], []);
    renderView(initial);

    const moverSection = screen
      .getByRole("heading", { name: "The person who moves" })
      .closest("section")!;
    expect(within(moverSection).getByText(/no habits yet for this identity/i)).toBeInTheDocument();
  });

  it("places a habit under EVERY identity it carries (primary AND secondary)", () => {
    // Cross-training serves both Mover (primary) and Student (secondary).
    // Under each identity section, the row should appear; the section
    // OPPOSITE the primary should show the "also: X" badge.
    const initial = envelope(
      [
        { id: "id_mover", name: "The person who moves" },
        { id: "id_student", name: "The student" },
      ],
      [
        baseHabit({
          id: "h1",
          name: "Cross-training",
          identities: [
            { id: "id_mover", name: "The person who moves", isPrimary: true },
            { id: "id_student", name: "The student", isPrimary: false },
          ],
        }),
      ],
    );
    renderView(initial);

    const moverSection = screen
      .getByRole("heading", { name: "The person who moves" })
      .closest("section")!;
    const studentSection = screen.getByRole("heading", { name: "The student" }).closest("section")!;

    // Habit name appears in both sections.
    expect(within(moverSection).getByText("Cross-training")).toBeInTheDocument();
    expect(within(studentSection).getByText("Cross-training")).toBeInTheDocument();

    // "also: X" badge surfaces the *other* identity in each section.
    expect(within(moverSection).getByText("also: The student")).toBeInTheDocument();
    expect(within(studentSection).getByText("also: The person who moves")).toBeInTheDocument();
  });
});

describe("IdentitiesView — consistency pill + paused state", () => {
  it("renders 0% consistency when there are no logs in the window", () => {
    const initial = envelope(
      [{ id: "id_a", name: "The student" }],
      [baseHabit({ id: "h1", name: "Read" })],
      [],
    );
    renderView(initial);
    expect(screen.getByText("0%")).toBeInTheDocument();
    expect(screen.getByText("30d")).toBeInTheDocument();
  });

  it("dims paused habits and surfaces the paused tag", () => {
    const initial = envelope(
      [{ id: "id_a", name: "The student" }],
      [
        baseHabit({
          id: "h1",
          name: "Read",
          pausedAt: "2026-04-01T00:00:00.000Z",
        }),
      ],
    );
    renderView(initial);
    expect(screen.getByText("paused")).toBeInTheDocument();
    // Paused habits show "Resume" instead of "Pause".
    expect(screen.getByRole("button", { name: /resume/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^pause$/i })).not.toBeInTheDocument();
  });
});

describe("IdentitiesView — edit modal mount", () => {
  it("clicking Edit on a habit opens the EditHabitModal", async () => {
    const initial = envelope(
      [{ id: "id_a", name: "The student" }],
      [baseHabit({ id: "h1", name: "Read" })],
    );
    renderView(initial);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^edit$/i }));
    // EditHabitModal is loaded via next/dynamic — findByRole awaits the
    // dynamic import + Suspense resolution.
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });
});

describe("IdentitiesView — name another identity CTA", () => {
  it("renders the secondary CTA when at least one identity exists", () => {
    const initial = envelope([{ id: "id_a", name: "The student" }], []);
    renderView(initial);
    expect(screen.getByRole("button", { name: /name another identity/i })).toBeInTheDocument();
  });

  it("calls onAddIdentity from the secondary CTA", async () => {
    const onAdd = vi.fn();
    const initial = envelope([{ id: "id_a", name: "The student" }], []);
    renderView(initial, { onAddIdentity: onAdd });
    await userEvent.click(screen.getByRole("button", { name: /name another identity/i }));
    expect(onAdd).toHaveBeenCalledOnce();
  });
});
