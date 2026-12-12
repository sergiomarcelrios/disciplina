// @vitest-environment jsdom
/*
 * Focused tests for EditHabitModal. Mocks fetch so the mutation hooks
 * land safely; verifies the modal switches between create and edit
 * modes correctly, the save button's disabled state tracks the
 * required-field invariants, and the request body matches the
 * createHabitSchema shape on submit.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { EditHabitModal } from "./EditHabitModal";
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

const IDENTITIES = [
  { id: "id_a", name: "The person who moves" },
  { id: "id_b", name: "The student" },
];

const EXISTING_HABIT: HabitDto = {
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
  identities: [{ id: "id_a", name: "The person who moves", isPrimary: true }],
  why: "",
  howToStart: "",
  keepGoing: "",
  sessionPlan: null,
};

function okResponse(data: unknown) {
  return new Response(
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      todayKey: "2026-04-19",
      weekKey: "2026-04-13",
      timezone: "UTC",
      data,
    }),
    {
      status: 200,
      headers: { "content-type": "application/json" },
    },
  );
}

function habitResponse(habit: Partial<HabitDto>): unknown {
  return { habit: { ...EXISTING_HABIT, ...habit } };
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("EditHabitModal — mode switching", () => {
  it("renders 'New habit' header in create mode (no habit prop)", () => {
    const client = buildClient();
    render(<EditHabitModal identities={IDENTITIES} onClose={() => {}} />, {
      wrapper: wrap(client),
    });
    expect(screen.getByText("New habit")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /pause|resume/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("renders 'Edit habit' header + Pause + Delete in edit mode", () => {
    const client = buildClient();
    render(<EditHabitModal habit={EXISTING_HABIT} identities={IDENTITIES} onClose={() => {}} />, {
      wrapper: wrap(client),
    });
    expect(screen.getByText("Edit habit")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("shows 'Resume' instead of 'Pause' when the habit is already paused", () => {
    const paused: HabitDto = { ...EXISTING_HABIT, pausedAt: "2026-04-15T00:00:00.000Z" };
    const client = buildClient();
    render(<EditHabitModal habit={paused} identities={IDENTITIES} onClose={() => {}} />, {
      wrapper: wrap(client),
    });
    expect(screen.getByRole("button", { name: "Resume" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pause" })).not.toBeInTheDocument();
  });
});

describe("EditHabitModal — save button gating", () => {
  it("disables Create when name is empty", () => {
    const client = buildClient();
    render(<EditHabitModal identities={IDENTITIES} onClose={() => {}} />, {
      wrapper: wrap(client),
    });
    expect(screen.getByRole("button", { name: /create/i })).toBeDisabled();
  });

  it("enables Create once name + identity are set", async () => {
    const client = buildClient();
    render(<EditHabitModal identities={IDENTITIES} onClose={() => {}} />, {
      wrapper: wrap(client),
    });
    await userEvent.type(screen.getByLabelText("Habit name"), "New thing");
    await userEvent.click(screen.getByRole("checkbox", { name: /the student/i }));
    expect(screen.getByRole("button", { name: /create/i })).toBeEnabled();
  });

  it("disables Save on a quantitative habit when unit or target is missing", async () => {
    const client = buildClient();
    render(<EditHabitModal identities={IDENTITIES} onClose={() => {}} />, {
      wrapper: wrap(client),
    });
    await userEvent.type(screen.getByLabelText("Habit name"), "Lift");
    await userEvent.click(screen.getByRole("checkbox", { name: /the student/i }));
    await userEvent.click(screen.getByRole("radio", { name: "With quantity" }));
    // Unit and target now required.
    expect(screen.getByRole("button", { name: /create/i })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Target"), { target: { value: "30" } });
    fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "min" } });
    expect(screen.getByRole("button", { name: /create/i })).toBeEnabled();
  });
});

describe("EditHabitModal — submit", () => {
  it("calls POST /api/habits with the schema-shaped payload on Create", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(okResponse(habitResponse({ id: "h_new", name: "New thing" })));
    vi.stubGlobal("fetch", fetchMock);
    const onSaved = vi.fn();
    const onClose = vi.fn();

    const client = buildClient();
    render(<EditHabitModal identities={IDENTITIES} onClose={onClose} onSaved={onSaved} />, {
      wrapper: wrap(client),
    });
    await userEvent.type(screen.getByLabelText("Habit name"), "New thing");
    await userEvent.click(screen.getByRole("checkbox", { name: /the student/i }));
    await userEvent.click(screen.getByRole("button", { name: /create/i }));

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/habits");
    expect(init).toMatchObject({ method: "POST" });
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({
      name: "New thing",
      type: "boolean",
      identityIds: ["id_b"],
      frequency: { type: "daily" },
    });
    expect(onClose).toHaveBeenCalledOnce();
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("calls PATCH /api/habits/[id] in edit mode", async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse(habitResponse({ name: "Renamed" })));
    vi.stubGlobal("fetch", fetchMock);

    const client = buildClient();
    render(<EditHabitModal habit={EXISTING_HABIT} identities={IDENTITIES} onClose={() => {}} />, {
      wrapper: wrap(client),
    });
    const nameInput = screen.getByLabelText("Habit name");
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Renamed");
    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`/api/habits/${EXISTING_HABIT.id}`);
    expect(init).toMatchObject({ method: "PATCH" });
  });

  it("calls DELETE /api/habits/[id] from the Delete button", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          generatedAt: new Date().toISOString(),
          todayKey: "2026-04-19",
          weekKey: "2026-04-13",
          timezone: "UTC",
          data: { deleted: true },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onDeleted = vi.fn();

    const client = buildClient();
    render(
      <EditHabitModal
        habit={EXISTING_HABIT}
        identities={IDENTITIES}
        onClose={() => {}}
        onDeleted={onDeleted}
      />,
      { wrapper: wrap(client) },
    );
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/habits/${EXISTING_HABIT.id}`);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "DELETE" });
    expect(onDeleted).toHaveBeenCalledOnce();
  });
});
