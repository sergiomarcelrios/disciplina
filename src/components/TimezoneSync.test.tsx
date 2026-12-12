// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";

import { TimezoneSync } from "./TimezoneSync";

const STORAGE_KEY = "disciplina:timezone-synced-v1";

// This jsdom build doesn't ship a working localStorage implementation,
// so we install a tiny in-memory one on the window before each test.
// Tests that want to seed a value call `store.setItem(...)` directly.
let store: Storage;

function makeMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
    clear: () => {
      map.clear();
    },
    key: (i) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
  } satisfies Storage;
}

function stubTimezone(zone: string) {
  vi.spyOn(Intl, "DateTimeFormat").mockImplementation(
    () =>
      ({
        resolvedOptions: () => ({ timeZone: zone }) as Intl.ResolvedDateTimeFormatOptions,
      }) as Intl.DateTimeFormat,
  );
}

beforeEach(() => {
  store = makeMemoryStorage();
  Object.defineProperty(window, "localStorage", {
    value: store,
    writable: true,
    configurable: true,
  });
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("TimezoneSync", () => {
  it("POSTs the detected timezone when it differs from the stored value", async () => {
    stubTimezone("America/New_York");
    const fetchMock = vi
      .spyOn(global, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    render(<TimezoneSync storedTimezone="America/Los_Angeles" />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const [, init] = fetchMock.mock.calls[0]!;
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/user/timezone");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({ timezone: "America/New_York" });
  });

  it("does nothing when the detected timezone matches the stored value", async () => {
    stubTimezone("America/New_York");
    const fetchMock = vi
      .spyOn(global, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    render(<TimezoneSync storedTimezone="America/New_York" />);

    // Give the effect a microtask tick to (not) fire.
    await new Promise((r) => setTimeout(r, 0));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("skips the POST when localStorage says this zone was already synced", async () => {
    store.setItem(STORAGE_KEY, "America/New_York");
    stubTimezone("America/New_York");
    const fetchMock = vi
      .spyOn(global, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    render(<TimezoneSync storedTimezone="America/Los_Angeles" />);

    await new Promise((r) => setTimeout(r, 0));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("records the zone in localStorage after a successful POST so a second mount is a no-op", async () => {
    stubTimezone("America/New_York");
    const fetchMock = vi
      .spyOn(global, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    const first = render(<TimezoneSync storedTimezone="America/Los_Angeles" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    await waitFor(() => expect(window.localStorage.getItem(STORAGE_KEY)).toBe("America/New_York"));

    first.unmount();
    render(<TimezoneSync storedTimezone="America/Los_Angeles" />);
    await new Promise((r) => setTimeout(r, 0));
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("does not persist to localStorage when the POST fails", async () => {
    stubTimezone("America/New_York");
    vi.spyOn(global, "fetch").mockResolvedValue(new Response("", { status: 500 }));

    render(<TimezoneSync storedTimezone="America/Los_Angeles" />);

    await new Promise((r) => setTimeout(r, 0));
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});
