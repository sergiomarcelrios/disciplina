// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { Header } from "./Header";

describe("Header", () => {
  it("renders the app chrome and the formatted date in the given timezone", () => {
    render(<Header timezone="America/Los_Angeles" />);
    expect(screen.getByText("DISCIPLINA")).toBeInTheDocument();
    // The date text is locale-formatted, so just assert a weekday name appears.
    expect(
      screen.getByText(/\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/),
    ).toBeInTheDocument();
  });

  it("exposes a Settings link to the settings hub", () => {
    render(<Header timezone="America/Los_Angeles" />);
    const link = screen.getByRole("link", { name: /settings/i });
    expect(link).toHaveAttribute("href", "/settings");
  });
});
