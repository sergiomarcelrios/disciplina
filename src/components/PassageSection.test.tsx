// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { PassageSection } from "./PassageSection";
import { WISDOM_LIBRARY, pickWisdom } from "@/lib/constants/wisdom";

function sseResponse(events: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const e of events) controller.enqueue(encoder.encode(e));
      controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PassageSection — default wisdom mode", () => {
  it("renders a passage from the situation's pool when idle", () => {
    render(<PassageSection situation="beginning" activeHabitCount={0} />);
    expect(screen.getByText(WISDOM_LIBRARY.beginning[0].text)).toBeInTheDocument();
    expect(screen.getByText(`— ${WISDOM_LIBRARY.beginning[0].source}`)).toBeInTheDocument();
  });

  it("disables the CTA when the user has no active habits", () => {
    render(<PassageSection situation="beginning" activeHabitCount={0} />);
    const button = screen.getByRole("button", { name: /ask for a passage/i });
    expect(button).toBeDisabled();
  });

  it("enables the CTA when the user has at least one active habit", () => {
    render(<PassageSection situation="default" activeHabitCount={2} />);
    expect(screen.getByRole("button", { name: /ask for a passage/i })).toBeEnabled();
  });
});

describe("PassageSection — streaming mode", () => {
  it("streams chunks into the passage area and ends on `event: done`", async () => {
    const events = [
      "data: The wise\n\n",
      "data:  begin where they are.\n\n",
      "event: done\ndata: ok\n\n",
    ];
    const fetchMock = vi.fn().mockResolvedValue(sseResponse(events));
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<PassageSection situation="default" activeHabitCount={1} />);

    await user.click(screen.getByRole("button", { name: /ask for a passage/i }));

    // Final combined text visible after the stream drains.
    expect(await screen.findByText("The wise begin where they are.")).toBeInTheDocument();
    // Default quote is gone — AI mode replaces it. Resolve which entry
    // pickWisdom would have picked today rather than hardcoding [0];
    // the helper rotates daily and the test must follow.
    expect(screen.queryByText(pickWisdom("default").text)).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/claude/passage",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("surfaces the error event's message in place of the passage", async () => {
    const events = ['event: error\ndata: {"message":"rate limited by Anthropic"}\n\n'];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(sseResponse(events)));

    const user = userEvent.setup();
    render(<PassageSection situation="default" activeHabitCount={1} />);

    await user.click(screen.getByRole("button", { name: /ask for a passage/i }));
    expect(await screen.findByText("rate limited by Anthropic")).toBeInTheDocument();
  });

  it("returns to the library when `back to the library` is clicked", async () => {
    const events = ["data: ai passage\n\n", "event: done\ndata: ok\n\n"];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(sseResponse(events)));

    const user = userEvent.setup();
    render(<PassageSection situation="default" activeHabitCount={1} />);

    await user.click(screen.getByRole("button", { name: /ask for a passage/i }));
    await screen.findByText("ai passage");

    await user.click(screen.getByRole("button", { name: /back to the library/i }));
    // Default wisdom returns — whichever entry today's daily index picks.
    expect(screen.getByText(pickWisdom("default").text)).toBeInTheDocument();
    expect(screen.queryByText("ai passage")).not.toBeInTheDocument();
  });
});
