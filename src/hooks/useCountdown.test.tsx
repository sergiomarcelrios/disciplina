// @vitest-environment jsdom
/*
 * Hook tests for the session timer. Use vitest's fake timers to step
 * the clock so tests don't take real seconds to run.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

import { useCountdown } from "./useCountdown";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useCountdown — initial state", () => {
  it("starts at the initialSeconds value, not running, not complete", () => {
    const { result } = renderHook(() => useCountdown(120));
    expect(result.current.secondsLeft).toBe(120);
    expect(result.current.running).toBe(false);
    expect(result.current.complete).toBe(false);
  });
});

describe("useCountdown — start + tick", () => {
  it("ticks every second once started", () => {
    const { result } = renderHook(() => useCountdown(5));
    act(() => result.current.start());
    expect(result.current.running).toBe(true);

    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.secondsLeft).toBe(3);
    expect(result.current.running).toBe(true);
    expect(result.current.complete).toBe(false);
  });

  it("stops ticking + flips complete=true when secondsLeft hits 0", () => {
    const { result } = renderHook(() => useCountdown(2));
    act(() => result.current.start());
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.secondsLeft).toBe(0);
    expect(result.current.running).toBe(false);
    expect(result.current.complete).toBe(true);
  });
});

describe("useCountdown — pause + resume", () => {
  it("pause halts ticking, secondsLeft preserved", () => {
    const { result } = renderHook(() => useCountdown(10));
    act(() => result.current.start());
    act(() => vi.advanceTimersByTime(3000));
    expect(result.current.secondsLeft).toBe(7);

    act(() => result.current.pause());
    expect(result.current.running).toBe(false);
    act(() => vi.advanceTimersByTime(5000));
    // Still 7 — paused.
    expect(result.current.secondsLeft).toBe(7);
  });

  it("can resume after pause", () => {
    const { result } = renderHook(() => useCountdown(10));
    act(() => result.current.start());
    act(() => vi.advanceTimersByTime(3000));
    act(() => result.current.pause());
    act(() => result.current.start());
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.secondsLeft).toBe(5);
  });
});

describe("useCountdown — reset", () => {
  it("returns to the original initialSeconds and stops the timer", () => {
    const { result } = renderHook(() => useCountdown(10));
    act(() => result.current.start());
    act(() => vi.advanceTimersByTime(4000));
    act(() => result.current.reset());
    expect(result.current.secondsLeft).toBe(10);
    expect(result.current.running).toBe(false);
    expect(result.current.complete).toBe(false);
  });

  it("accepts an optional new duration", () => {
    const { result } = renderHook(() => useCountdown(10));
    act(() => result.current.reset(60));
    expect(result.current.secondsLeft).toBe(60);
  });
});

describe("useCountdown — complete state", () => {
  it("does NOT report complete=true on initial state when initialSeconds=0", () => {
    const { result } = renderHook(() => useCountdown(0));
    expect(result.current.complete).toBe(false);
  });
});
