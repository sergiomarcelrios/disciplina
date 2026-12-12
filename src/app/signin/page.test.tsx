// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// The signin page imports `@/auth`, which pulls in Prisma. The server action
// is never invoked in these render-only tests, but the module graph still
// loads — stub both @/auth and next/navigation so the page can be rendered
// in a node/jsdom test.
vi.mock("@/auth", () => ({
  signIn: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

import SignIn from "./page";

function makeSearch(params: Record<string, string> = {}) {
  return Promise.resolve(params);
}

describe("SignIn page", () => {
  it("renders the bare form when no ?error is set", async () => {
    const ui = await SignIn({ searchParams: makeSearch() });
    render(ui);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
  });

  it("shows the Configuration-specific banner when Resend/NextAuth rejected the send", async () => {
    const ui = await SignIn({ searchParams: makeSearch({ error: "Configuration" }) });
    render(ui);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/sandbox|rejected/i);
  });

  it("falls back to a generic banner for unknown error slugs", async () => {
    const ui = await SignIn({ searchParams: makeSearch({ error: "SomethingWeird" }) });
    render(ui);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/something went wrong/i);
  });
});
