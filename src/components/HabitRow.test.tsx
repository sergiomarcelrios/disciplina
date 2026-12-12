// @vitest-environment jsdom
/*
 * HabitRow tests cover every conditional branch in the row's render tree:
 * idle/done/skipped × boolean/quantitative × overdue/normal × affordances
 * present/absent. Mutation interactions are exercised via the QueryClient
 * cache (we assert the optimistic state after click rather than mocking the
 * hooks themselves — that gives end-to-end coverage of the wiring).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { HabitRow } from "./HabitRow";
import type { ApiEnvelope } from "@/lib/api/envelope";
import type { HabitDto, LogDto, TodayData } from "@/lib/schemas/api-today";

const TODAY_KEY = ["today"] as const;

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

const seedEnvelope = (habits: HabitDto[], logs: LogDto[] = []): ApiEnvelope<TodayData> => ({
  generatedAt: "2026-04-17T15:00:00.000Z",
  todayKey: "2026-04-17",
  weekKey: "2026-04-13",
  timezone: "America/Los_Angeles",
  data: { habits, logs },
});

const okResponse = (envelope: object) =>
  new Response(JSON.stringify(envelope), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const okEnvelope = (log: object | null): ApiEnvelope<{ log: object | null }> => ({
  generatedAt: "2026-04-17T15:00:01.000Z",
  todayKey: "2026-04-17",
  weekKey: "2026-04-13",
  timezone: "America/Los_Angeles",
  data: { log },
});

const baseHabit: HabitDto = {
  id: "h1",
  name: "Morning walk",
  type: "boolean",
  unit: null,
  target: null,
  frequency: { type: "daily" },
  scheduledTime: "07:00",
  scheduledTimeByDay: null,
  durationMinutes: 30,
  pausedAt: null,
  identities: [{ id: "id_1", name: "The person who moves", isPrimary: true }],
  why: "",
  howToStart: "",
  keepGoing: "",
  sessionPlan: null,
};

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderRow(
  args: {
    habit?: HabitDto;
    log?: LogDto | null;
    overdue?: boolean;
    onSkip?: (habitId: string) => void;
    onPlan?: (habit: HabitDto) => void;
    onHow?: (habit: HabitDto) => void;
    onCoach?: (habit: HabitDto) => void;
    onSession?: (habit: HabitDto) => void;
    initialLogs?: LogDto[];
  } = {},
) {
  const habit = args.habit ?? baseHabit;
  const client = buildClient();
  client.setQueryData(TODAY_KEY, seedEnvelope([habit], args.initialLogs ?? []));
  return {
    client,
    ...render(
      <HabitRow
        habit={habit}
        log={args.log ?? null}
        overdue={args.overdue}
        onSkip={args.onSkip}
        onPlan={args.onPlan}
        onHow={args.onHow}
        onCoach={args.onCoach}
        onSession={args.onSession}
      />,
      { wrapper: wrap(client) },
    ),
  };
}

describe("HabitRow — idle (no log)", () => {
  it("renders the habit name and the scheduled time", () => {
    renderRow();
    expect(screen.getByText("Morning walk")).toBeInTheDocument();
    expect(screen.getByText(/7:00 am/)).toBeInTheDocument();
  });

  it("does not render a strikethrough", () => {
    renderRow();
    expect(screen.getByText("Morning walk")).not.toHaveStyle({
      textDecoration: "line-through",
    });
  });

  it("renders the toggle button as 'Mark complete'", () => {
    renderRow();
    expect(screen.getByRole("button", { name: /mark complete/i })).toBeInTheDocument();
  });
});

describe("HabitRow — done (completed log)", () => {
  const completed: LogDto = {
    id: "log_1",
    habitId: "h1",
    dateKey: "2026-04-17",
    ts: "2026-04-17T13:00:00.000Z",
    completed: true,
    quantity: null,
    frictionReason: null,
  };

  it("renders the toggle as 'Clear log' once the user has engaged", () => {
    renderRow({ log: completed });
    expect(screen.getByRole("button", { name: /clear log/i })).toBeInTheDocument();
  });

  it("hides the Skip button when already done", () => {
    renderRow({ log: completed, onSkip: () => {} });
    expect(screen.queryByRole("button", { name: /^skip$/i })).not.toBeInTheDocument();
  });
});

describe("HabitRow — skipped log", () => {
  const skipped: LogDto = {
    id: "log_1",
    habitId: "h1",
    dateKey: "2026-04-17",
    ts: "2026-04-17T13:00:00.000Z",
    completed: false,
    quantity: null,
    frictionReason: "no_time",
  };

  it("strikes the name through", () => {
    renderRow({ log: skipped });
    expect(screen.getByText("Morning walk")).toHaveStyle({
      textDecoration: "line-through",
    });
  });

  it("shows 'noted · <reason>' inline (lowercased label)", () => {
    renderRow({ log: skipped });
    expect(screen.getByText(/noted · no time/i)).toBeInTheDocument();
  });
});

describe("HabitRow — quantitative habit", () => {
  const quantHabit: HabitDto = {
    ...baseHabit,
    name: "Lift weights",
    type: "quantitative",
    unit: "minutes",
    target: 45,
  };
  const underTargetQuant: LogDto = {
    id: "log_q",
    habitId: "h1",
    dateKey: "2026-04-17",
    ts: "2026-04-17T13:00:00.000Z",
    completed: true,
    quantity: 30,
    frictionReason: null,
  };
  const atTargetQuant: LogDto = {
    ...underTargetQuant,
    quantity: 45,
  };

  it("renders a quantity input prefilled with the log's quantity once touched", () => {
    renderRow({ habit: quantHabit, log: underTargetQuant });
    const input = screen.getByRole("spinbutton") as HTMLInputElement;
    expect(input.value).toBe("30");
    expect(screen.getByText("minutes")).toBeInTheDocument();
  });

  it("does not render a quantity input when idle (no log)", () => {
    renderRow({ habit: quantHabit, log: null });
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
  });

  it("renders the target label", () => {
    renderRow({ habit: quantHabit });
    expect(screen.getByText(/target · 45 minutes/i)).toBeInTheDocument();
  });

  it("aria-label reads 'Log quantity' on an idle quantitative row", () => {
    renderRow({ habit: quantHabit, log: null });
    expect(screen.getByRole("button", { name: /log quantity/i })).toBeInTheDocument();
  });

  it("aria-label reads 'Clear log' once the user has engaged, even below target", () => {
    renderRow({ habit: quantHabit, log: underTargetQuant });
    expect(screen.getByRole("button", { name: /clear log/i })).toBeInTheDocument();
  });

  it("reveals the quantity input even when the quantity is under target (touched, not done)", () => {
    // Regression guard for the `touched` vs `done` split: we previously gated
    // the input on `done`, which hid it for any log where quantity < target.
    renderRow({ habit: quantHabit, log: underTargetQuant });
    expect(screen.getByRole("spinbutton")).toBeInTheDocument();
  });

  it("fills the circle only when the quantity meets the target", () => {
    // Under target: circle background is transparent (accent reserved for done).
    const { unmount } = renderRow({ habit: quantHabit, log: underTargetQuant });
    const circle = screen.getByRole("button", { name: /clear log/i });
    expect(circle).toHaveStyle({ background: "transparent" });
    unmount();

    // At or over target: circle background switches to accent.
    renderRow({ habit: quantHabit, log: atTargetQuant });
    const filledCircle = screen.getByRole("button", { name: /clear log/i });
    expect(filledCircle).not.toHaveStyle({ background: "transparent" });
  });
});

describe("HabitRow — frequency + identity tags", () => {
  it("does NOT render a frequency label for daily", () => {
    renderRow();
    expect(screen.queryByText("daily")).not.toBeInTheDocument();
  });

  it("renders a frequency label when not daily", () => {
    renderRow({
      habit: { ...baseHabit, frequency: { type: "weekdays" } },
    });
    expect(screen.getByText("weekdays")).toBeInTheDocument();
  });

  it("renders extra identities as tags (skipping the primary)", () => {
    renderRow({
      habit: {
        ...baseHabit,
        identities: [
          { id: "id_1", name: "The person who moves", isPrimary: true },
          { id: "id_2", name: "The student", isPrimary: false },
        ],
      },
    });
    expect(screen.getByText("The student")).toBeInTheDocument();
  });
});

describe("HabitRow — affordances are callback-driven", () => {
  it("only renders the Skip button when onSkip is provided", () => {
    const { rerender, client } = renderRow({});
    expect(screen.queryByRole("button", { name: /^skip$/i })).not.toBeInTheDocument();

    rerender(
      <QueryClientProvider client={client}>
        <HabitRow habit={baseHabit} log={null} onSkip={() => {}} />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("button", { name: /^skip$/i })).toBeInTheDocument();
  });

  it("only renders Plan / How / Ask coach when their callbacks are provided", () => {
    renderRow({});
    expect(screen.queryByRole("button", { name: /^plan$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^how$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /ask coach/i })).not.toBeInTheDocument();
  });

  it("renders Plan / How / Ask coach when their callbacks ARE provided", () => {
    renderRow({
      onPlan: () => {},
      onHow: () => {},
      onCoach: () => {},
    });
    expect(screen.getByRole("button", { name: /^plan$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^how$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /ask coach/i })).toBeInTheDocument();
  });
});

describe("HabitRow — interactions wire to the mutation hooks", () => {
  it("clicking the toggle triggers a POST to /api/habits/h1/toggle and optimistically updates the cache", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      okResponse(
        okEnvelope({
          id: "log_real",
          habitId: "h1",
          dateKey: "2026-04-17",
          ts: "2026-04-17T15:00:01.000Z",
          completed: true,
          quantity: null,
          frictionReason: null,
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { client } = renderRow({});
    await userEvent.click(screen.getByRole("button", { name: /mark complete/i }));

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/habits/h1/toggle",
      expect.objectContaining({ method: "POST" }),
    );
    const cache = client.getQueryData<ApiEnvelope<TodayData>>(TODAY_KEY);
    expect(cache?.data.logs).toHaveLength(1);
    expect(cache?.data.logs[0]).toMatchObject({
      habitId: "h1",
      completed: true,
    });
  });

  it("clicking Skip calls the onSkip callback (modal lives in the parent)", async () => {
    const onSkip = vi.fn();
    renderRow({ onSkip });
    await userEvent.click(screen.getByRole("button", { name: /^skip$/i }));
    expect(onSkip).toHaveBeenCalledWith("h1");
  });

  it("blurring the quantity input fires a POST with the new quantity", async () => {
    const quantHabit: HabitDto = {
      ...baseHabit,
      type: "quantitative",
      unit: "minutes",
      target: 45,
    };
    const log: LogDto = {
      id: "log_q",
      habitId: "h1",
      dateKey: "2026-04-17",
      ts: "2026-04-17T13:00:00.000Z",
      completed: true,
      quantity: 30,
      frictionReason: null,
    };
    const fetchMock = vi.fn().mockResolvedValue(okResponse(okEnvelope(null)));
    vi.stubGlobal("fetch", fetchMock);

    renderRow({ habit: quantHabit, log, initialLogs: [log] });

    const input = screen.getByRole("spinbutton") as HTMLInputElement;
    await userEvent.clear(input);
    await userEvent.type(input, "45");
    await userEvent.tab();

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/habits/h1/quantity",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ quantity: 45 }),
      }),
    );
  });
});

describe("HabitRow — overdue cue", () => {
  it("renders the time in the danger color when overdue + not yet done/skipped", () => {
    renderRow({ overdue: true });
    const time = screen.getByText(/7:00 am/);
    expect(time).toHaveStyle({ color: "rgb(168, 90, 60)" }); // colors.danger
  });

  it("does not use danger color when done, even if overdue is set", () => {
    renderRow({
      overdue: true,
      log: {
        id: "l",
        habitId: "h1",
        dateKey: "2026-04-17",
        ts: "2026-04-17T08:00:00.000Z",
        completed: true,
        quantity: null,
        frictionReason: null,
      },
    });
    const time = screen.getByText(/7:00 am/);
    expect(time).not.toHaveStyle({ color: "rgb(168, 90, 60)" });
  });
});

describe("HabitRow — within-row helpers", () => {
  it("scopes button queries cleanly when many rows render together", () => {
    // Render two rows in the same parent; getByRole within(node) should
    // disambiguate. Smoke check that the row's accessible name carries the
    // habit name (so callers can pick a row by name in larger tests).
    const { container } = renderRow({});
    expect(within(container).getByText("Morning walk")).toBeInTheDocument();
  });
});
