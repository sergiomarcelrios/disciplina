// @vitest-environment jsdom
/*
 * NewIdentityModal: covers the four-step state machine (input → generating
 * → review → error) and the multi-write commit path. Stubs `fetch` for
 * both /api/claude/new-identity-habits and /api/identities + /api/habits
 * so the modal exercises the real mutation hooks end-to-end without
 * hitting the network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { NewIdentityModal } from "./NewIdentityModal";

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

interface FetchHandlers {
  suggest?: () => Response | Promise<Response>;
  createIdentity?: () => Response | Promise<Response>;
  createHabit?: () => Response | Promise<Response>;
}

function installFetch(handlers: FetchHandlers) {
  const original = globalThis.fetch;
  const fn = vi.fn(async (url: string | Request | URL, init?: RequestInit) => {
    const u = typeof url === "string" ? url : url.toString();
    if (u.includes("/api/claude/new-identity-habits") && handlers.suggest) {
      return handlers.suggest();
    }
    if (u.includes("/api/identities") && handlers.createIdentity) {
      return handlers.createIdentity();
    }
    if (u.includes("/api/habits") && handlers.createHabit) {
      return handlers.createHabit();
    }
    void init;
    return new Response("not handled", { status: 500 });
  });
  Object.defineProperty(globalThis, "fetch", {
    value: fn,
    configurable: true,
    writable: true,
  });
  return { fn, restore: () => Object.defineProperty(globalThis, "fetch", { value: original }) };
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

const SUGGESTED_HABITS = [
  {
    name: "Read 20 pages",
    type: "boolean",
    unit: null,
    target: null,
    frequency: { type: "daily" },
    durationMinutes: 25,
    why: "Compound knowledge.",
    howToStart: "Pages on the bedside. Phone in another room.",
    keepGoing: "Track on paper, not screen.",
  },
  {
    name: "Journal at night",
    type: "boolean",
    unit: null,
    target: null,
    frequency: { type: "daily" },
    durationMinutes: 10,
    why: "Make sense of the day.",
    howToStart: "Notebook open on the desk before dinner.",
    keepGoing: "One page max — no perfectionism.",
  },
];

let restoreFetch: () => void;
afterEach(() => {
  restoreFetch?.();
});
beforeEach(() => {
  restoreFetch = () => {};
});

function renderModal(onClose = vi.fn()) {
  const client = buildClient();
  return {
    onClose,
    client,
    ...render(<NewIdentityModal onClose={onClose} />, { wrapper: wrap(client) }),
  };
}

describe("NewIdentityModal — input step", () => {
  it("renders the prompt headline + input field, focused", () => {
    renderModal();
    expect(screen.getByText(/become who you want to be/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Identity name")).toHaveFocus();
  });

  it("disables 'Shape the path' until a name is entered", async () => {
    renderModal();
    expect(screen.getByRole("button", { name: /shape the path/i })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Identity name"), "The student");
    expect(screen.getByRole("button", { name: /shape the path/i })).toBeEnabled();
  });
});

describe("NewIdentityModal — generate → review", () => {
  it("calls the suggest API and lists every returned habit, all checked", async () => {
    const { fn, restore } = installFetch({
      suggest: () => json(envelope({ habits: SUGGESTED_HABITS })),
    });
    restoreFetch = restore;

    renderModal();
    await userEvent.type(screen.getByLabelText("Identity name"), "The student");
    await userEvent.click(screen.getByRole("button", { name: /shape the path/i }));

    // After resolution, the review step shows up with both habits.
    await waitFor(() => {
      expect(screen.getByText("Read 20 pages")).toBeInTheDocument();
    });
    expect(screen.getByText("Journal at night")).toBeInTheDocument();

    // Both checkboxes default to checked.
    const adopt1 = screen.getByLabelText("Adopt Read 20 pages") as HTMLInputElement;
    const adopt2 = screen.getByLabelText("Adopt Journal at night") as HTMLInputElement;
    expect(adopt1.checked).toBe(true);
    expect(adopt2.checked).toBe(true);

    // The suggest endpoint was hit exactly once with the trimmed identity name.
    expect(fn).toHaveBeenCalledTimes(1);
    const firstCall = fn.mock.calls[0];
    const body = JSON.parse((firstCall[1] as RequestInit).body as string);
    expect(body).toEqual({ identityName: "The student" });
  });

  it("flips to error step + shows a recoverable message when suggest fails", async () => {
    const { restore } = installFetch({
      suggest: () => json({ error: "rate_limited" }, 429),
    });
    restoreFetch = restore;

    renderModal();
    await userEvent.type(screen.getByLabelText("Identity name"), "X");
    await userEvent.click(screen.getByRole("button", { name: /shape the path/i }));

    await waitFor(() => {
      expect(screen.getByText(/Something went wrong/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/hourly allowance/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
  });
});

describe("NewIdentityModal — review step interactions", () => {
  async function getToReview() {
    const { restore, fn } = installFetch({
      suggest: () => json(envelope({ habits: SUGGESTED_HABITS })),
      createIdentity: () => json(envelope({ identity: { id: "id_new", name: "The student" } })),
      createHabit: () =>
        json(
          envelope({
            habit: {
              id: "h_new",
              name: "x",
              type: "boolean",
              unit: null,
              target: null,
              frequency: { type: "daily" },
              scheduledTime: null,
              scheduledTimeByDay: null,
              durationMinutes: null,
              pausedAt: null,
              identities: [{ id: "id_new", name: "The student", isPrimary: true }],
              why: "x",
              howToStart: "x",
              keepGoing: "x",
              sessionPlan: null,
            },
          }),
        ),
    });
    restoreFetch = restore;

    const result = renderModal();
    await userEvent.type(screen.getByLabelText("Identity name"), "The student");
    await userEvent.click(screen.getByRole("button", { name: /shape the path/i }));
    await waitFor(() => expect(screen.getByText("Read 20 pages")).toBeInTheDocument());
    return { ...result, fetchFn: fn };
  }

  it("toggling a checkbox updates the 'Adopt N habits' counter", async () => {
    await getToReview();
    expect(screen.getByRole("button", { name: /adopt 2 habits/i })).toBeInTheDocument();

    await userEvent.click(screen.getByLabelText("Adopt Journal at night"));

    expect(screen.getByRole("button", { name: /adopt 1 habit\b/i })).toBeInTheDocument();
  });

  it("disables the adopt CTA when zero habits are selected", async () => {
    await getToReview();
    await userEvent.click(screen.getByLabelText("Adopt Read 20 pages"));
    await userEvent.click(screen.getByLabelText("Adopt Journal at night"));
    expect(screen.getByRole("button", { name: /adopt 0 habits/i })).toBeDisabled();
  });

  it("commit calls createIdentity, then a createHabit per selected suggestion, then closes", async () => {
    const { onClose, fetchFn } = await getToReview();

    await userEvent.click(screen.getByRole("button", { name: /adopt 2 habits/i }));

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());

    const urls = fetchFn.mock.calls.map((c) => c[0] as string);
    // suggest + createIdentity + 2x createHabit
    expect(urls).toEqual([
      expect.stringContaining("/api/claude/new-identity-habits"),
      expect.stringContaining("/api/identities"),
      expect.stringContaining("/api/habits"),
      expect.stringContaining("/api/habits"),
    ]);

    // Each createHabit body should carry identityIds=["id_new"] from the
    // freshly-created identity.
    const habitBodies = fetchFn.mock.calls
      .filter((c) => (c[0] as string).endsWith("/api/habits"))
      .map((c) => JSON.parse((c[1] as RequestInit).body as string));
    expect(habitBodies[0].identityIds).toEqual(["id_new"]);
    expect(habitBodies[1].identityIds).toEqual(["id_new"]);
  });

  it("flips to error step on partial habit-creation failure (identity created, some habits failed)", async () => {
    let habitCallCount = 0;
    const { restore } = installFetch({
      suggest: () => json(envelope({ habits: SUGGESTED_HABITS })),
      createIdentity: () => json(envelope({ identity: { id: "id_new", name: "The student" } })),
      createHabit: () => {
        habitCallCount++;
        if (habitCallCount === 1) {
          return json(
            envelope({
              habit: {
                id: "h_ok",
                name: "x",
                type: "boolean",
                unit: null,
                target: null,
                frequency: { type: "daily" },
                scheduledTime: null,
                scheduledTimeByDay: null,
                durationMinutes: null,
                pausedAt: null,
                identities: [{ id: "id_new", name: "The student", isPrimary: true }],
                why: "x",
                howToStart: "x",
                keepGoing: "x",
                sessionPlan: null,
              },
            }),
          );
        }
        return json({ error: "validation" }, 400);
      },
    });
    restoreFetch = restore;

    const onClose = vi.fn();
    const client = buildClient();
    render(<NewIdentityModal onClose={onClose} />, { wrapper: wrap(client) });

    await userEvent.type(screen.getByLabelText("Identity name"), "The student");
    await userEvent.click(screen.getByRole("button", { name: /shape the path/i }));
    await waitFor(() => expect(screen.getByText("Read 20 pages")).toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: /adopt 2 habits/i }));

    await waitFor(() => expect(screen.getByText(/saved 1 of 2 habits/i)).toBeInTheDocument());
    expect(onClose).not.toHaveBeenCalled();
  });
});
