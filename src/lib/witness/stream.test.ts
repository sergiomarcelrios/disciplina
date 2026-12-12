import { describe, expect, it, beforeEach, vi } from "vitest";

import {
  _resetStreamForTests,
  _subscriberCountForTests,
  publishToUser,
  subscribeToUser,
} from "./stream";

describe("witness stream pub/sub", () => {
  beforeEach(() => _resetStreamForTests());

  it("delivers a publish to every subscriber of the same user", () => {
    const a = vi.fn();
    const b = vi.fn();
    subscribeToUser("u1", a);
    subscribeToUser("u1", b);

    publishToUser("u1", { type: "nudge", ts: "2026-04-20T12:00:00Z" });

    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("isolates per-user channels", () => {
    const u1 = vi.fn();
    const u2 = vi.fn();
    subscribeToUser("u1", u1);
    subscribeToUser("u2", u2);

    publishToUser("u1", { type: "nudge", ts: "now" });

    expect(u1).toHaveBeenCalledOnce();
    expect(u2).not.toHaveBeenCalled();
  });

  it("unsubscribe removes the callback and cleans up empty channels", () => {
    const cb = vi.fn();
    const unsubscribe = subscribeToUser("u1", cb);
    expect(_subscriberCountForTests("u1")).toBe(1);

    unsubscribe();
    expect(_subscriberCountForTests("u1")).toBe(0);
  });

  it("no-ops publishing to a channel with no subscribers", () => {
    expect(() => publishToUser("nobody", { type: "nudge", ts: "now" })).not.toThrow();
  });

  it("a throwing subscriber is removed so later publishes skip it", () => {
    const bad = vi.fn(() => {
      throw new Error("boom");
    });
    const good = vi.fn();
    subscribeToUser("u1", bad);
    subscribeToUser("u1", good);

    publishToUser("u1", { type: "nudge", ts: "t1" });
    publishToUser("u1", { type: "nudge", ts: "t2" });

    // bad was called once (and threw, so it got removed);
    // good was called both times.
    expect(bad).toHaveBeenCalledTimes(1);
    expect(good).toHaveBeenCalledTimes(2);
  });
});
