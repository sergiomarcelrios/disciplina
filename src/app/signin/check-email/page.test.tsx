// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// `vi.mock` is hoisted above all imports, so factory-scope values must be
// declared via `vi.hoisted` to be in scope when the factory runs.
const { redirectMock } = vi.hoisted(() => ({
  redirectMock: vi.fn((path: string) => {
    // Match Next's real behavior: redirect throws, short-circuiting the caller.
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

import CheckEmail from "./page";

function makeParams(email: string | undefined) {
  return Promise.resolve(email === undefined ? {} : { email });
}

describe("CheckEmail page", () => {
  it("redirects back to /signin when no email is supplied", async () => {
    await expect(CheckEmail({ searchParams: makeParams(undefined) })).rejects.toThrow(
      "NEXT_REDIRECT:/signin",
    );
    expect(redirectMock).toHaveBeenCalledWith("/signin");
  });

  it("renders an OTP form that submits to the NextAuth resend callback", async () => {
    redirectMock.mockClear();
    const ui = await CheckEmail({ searchParams: makeParams("user@example.com") });
    render(ui);

    const form = screen.getByRole("textbox", { name: /code/i }).closest("form");
    expect(form).not.toBeNull();
    expect(form).toHaveAttribute("action", "/api/auth/callback/resend");
    expect(form).toHaveAttribute("method", "get");

    // Hidden inputs carry email + callbackUrl through to the callback.
    const hidden = form!.querySelectorAll("input[type=hidden]");
    const hiddenMap = new Map<string, string>();
    hidden.forEach((el) => {
      const input = el as HTMLInputElement;
      hiddenMap.set(input.name, input.value);
    });
    expect(hiddenMap.get("email")).toBe("user@example.com");
    expect(hiddenMap.get("callbackUrl")).toBe("/today");

    // OTP input should be 8 numeric characters.
    const code = screen.getByRole("textbox", { name: /code/i }) as HTMLInputElement;
    expect(code).toHaveAttribute("name", "token");
    expect(code).toHaveAttribute("inputMode", "numeric");
    expect(code).toHaveAttribute("pattern", "[0-9]{8}");
    expect(code).toHaveAttribute("maxLength", "8");
    expect(code).toBeRequired();
  });

  it("normalises the email to lowercase and trims whitespace", async () => {
    redirectMock.mockClear();
    const ui = await CheckEmail({ searchParams: makeParams("  USER@Example.com  ") });
    render(ui);

    const form = screen.getByRole("textbox", { name: /code/i }).closest("form")!;
    const emailInput = form.querySelector('input[name="email"]') as HTMLInputElement;
    expect(emailInput.value).toBe("user@example.com");
  });
});
