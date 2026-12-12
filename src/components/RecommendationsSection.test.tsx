// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { RecommendationsSection } from "./RecommendationsSection";
import { BOOKS, PODCASTS } from "@/lib/constants/recommendations";

describe("RecommendationsSection", () => {
  it("renders the book title + author", () => {
    const book = BOOKS.find((b) => b.title === "Deep Work")!;
    const podcast = PODCASTS[0];
    render(<RecommendationsSection book={book} podcast={podcast} />);
    expect(screen.getByText("Deep Work")).toBeInTheDocument();
    expect(screen.getByText("Cal Newport")).toBeInTheDocument();
  });

  it("renders the podcast title without an author line (prototype shape)", () => {
    const podcast = PODCASTS.find((p) => p.title === "Huberman Lab")!;
    render(<RecommendationsSection book={BOOKS[0]} podcast={podcast} />);
    expect(screen.getByText("Huberman Lab")).toBeInTheDocument();
    // No author under the podcast title.
    expect(screen.queryByText("undefined")).not.toBeInTheDocument();
  });

  it("labels the two cells Book and Podcast", () => {
    render(<RecommendationsSection book={BOOKS[0]} podcast={PODCASTS[0]} />);
    expect(screen.getByText("Book")).toBeInTheDocument();
    expect(screen.getByText("Podcast")).toBeInTheDocument();
  });
});
