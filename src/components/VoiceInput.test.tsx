// @vitest-environment jsdom
/*
 * VoiceInput tests. The Web Speech API isn't in jsdom so we install a
 * minimal global SpeechRecognition fake — the tests verify lifecycle
 * (start/stop), the leak fix (unmount mid-recording calls stop), and
 * the transcript-append callback. Browser-supported is faked via the
 * global presence; the no-support path returns null.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { VoiceInput } from "./VoiceInput";

interface FakeRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { resultIndex: number; results: ArrayLike<unknown> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

function makeFakeCtor() {
  const instances: FakeRecognition[] = [];
  const Ctor = vi.fn(function (this: FakeRecognition) {
    this.continuous = false;
    this.interimResults = false;
    this.lang = "";
    this.onresult = null;
    this.onend = null;
    this.onerror = null;
    this.start = vi.fn();
    this.stop = vi.fn();
    instances.push(this);
  }) as unknown as new () => FakeRecognition;
  return { Ctor, instances };
}

afterEach(() => {
  // Clean up any global we installed during a test.
  delete (window as unknown as Record<string, unknown>).SpeechRecognition;
  delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
});

describe("VoiceInput — unsupported environment", () => {
  beforeEach(() => {
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
  });

  it("renders nothing when neither global is present", () => {
    const { container } = render(<VoiceInput onAppend={vi.fn()} />);
    // After the support-detection effect runs, still null.
    expect(container.firstChild).toBeNull();
  });
});

describe("VoiceInput — start / stop lifecycle", () => {
  it("starts a recognizer with continuous=true and the right lang on click", async () => {
    const { Ctor, instances } = makeFakeCtor();
    (window as unknown as Record<string, unknown>).SpeechRecognition = Ctor;

    render(<VoiceInput onAppend={vi.fn()} />);

    const button = await screen.findByRole("button", { name: /start voice input/i });
    await userEvent.click(button);

    expect(instances).toHaveLength(1);
    expect(instances[0].continuous).toBe(true);
    expect(instances[0].interimResults).toBe(false);
    expect(instances[0].lang).toBe("en-US");
    expect(instances[0].start).toHaveBeenCalledOnce();
  });

  it("flips to 'stop' label after start; clicking again calls .stop()", async () => {
    const { Ctor, instances } = makeFakeCtor();
    (window as unknown as Record<string, unknown>).SpeechRecognition = Ctor;

    render(<VoiceInput onAppend={vi.fn()} />);
    const startBtn = await screen.findByRole("button", { name: /start voice input/i });
    await userEvent.click(startBtn);

    const stopBtn = screen.getByRole("button", { name: /stop voice input/i });
    expect(stopBtn).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(stopBtn);
    expect(instances[0].stop).toHaveBeenCalledOnce();
  });

  it("falls back to webkitSpeechRecognition when standard isn't present", async () => {
    const { Ctor, instances } = makeFakeCtor();
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition = Ctor;

    render(<VoiceInput onAppend={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: /start voice input/i }));

    expect(instances).toHaveLength(1);
  });
});

describe("VoiceInput — transcript callback", () => {
  it("calls onAppend ONLY for finalized results (interim ignored)", async () => {
    const { Ctor, instances } = makeFakeCtor();
    (window as unknown as Record<string, unknown>).SpeechRecognition = Ctor;
    const onAppend = vi.fn();

    render(<VoiceInput onAppend={onAppend} />);
    await userEvent.click(await screen.findByRole("button", { name: /start voice input/i }));

    const r = instances[0];
    act(() => {
      r.onresult?.({
        resultIndex: 0,
        results: [
          { isFinal: false, 0: { transcript: "interim text" } },
          { isFinal: true, 0: { transcript: "final phrase" } },
        ],
      });
    });

    expect(onAppend).toHaveBeenCalledExactlyOnceWith("final phrase");
  });
});

describe("VoiceInput — leak fix (the real reason this hook exists)", () => {
  it("calls .stop() on the active recognizer when the component unmounts mid-recording", async () => {
    const { Ctor, instances } = makeFakeCtor();
    (window as unknown as Record<string, unknown>).SpeechRecognition = Ctor;

    const { unmount } = render(<VoiceInput onAppend={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: /start voice input/i }));

    expect(instances[0].stop).not.toHaveBeenCalled();

    unmount();

    // The cleanup effect must release the mic — without this, the
    // prototype's bug (continuous=true + no cleanup = mic stays hot)
    // returns. This test pins the fix.
    expect(instances[0].stop).toHaveBeenCalledOnce();
  });

  it("doesn't crash when stop() throws (some browsers throw if stop runs while not started)", async () => {
    const { Ctor, instances } = makeFakeCtor();
    (window as unknown as Record<string, unknown>).SpeechRecognition = Ctor;

    const { unmount } = render(<VoiceInput onAppend={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: /start voice input/i }));

    instances[0].stop.mockImplementation(() => {
      throw new Error("InvalidStateError");
    });

    // Should not throw out of the cleanup.
    expect(() => unmount()).not.toThrow();
  });
});
