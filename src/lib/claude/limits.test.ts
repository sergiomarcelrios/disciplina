/*
 * Unit tests for the rate limiter. Use an explicit `now` parameter in
 * every `checkRateLimit` call so time-based assertions are deterministic
 * without fake timers.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { checkRateLimit, getStore, InMemoryRateLimitStore, setStore } from "./limits";

const USER = "user_test";
const T0 = 1_000_000_000_000; // arbitrary anchor; ms since epoch ≈ Sep 2001
const ONE_MINUTE = 60_000;
const ONE_HOUR = 60 * ONE_MINUTE;
const ONE_DAY = 24 * ONE_HOUR;

beforeEach(() => {
  setStore(new InMemoryRateLimitStore());
});

describe("checkRateLimit — coach (10/min, 100/day)", () => {
  it("allows the first 10 calls within a minute", () => {
    for (let i = 0; i < 10; i++) {
      expect(checkRateLimit(USER, "coach", T0 + i * 100).allowed).toBe(true);
    }
  });

  it("denies the 11th call within a minute", () => {
    for (let i = 0; i < 10; i++) {
      checkRateLimit(USER, "coach", T0 + i * 100);
    }
    const result = checkRateLimit(USER, "coach", T0 + 11 * 100);
    expect(result.allowed).toBe(false);
    if (!result.allowed) {
      expect(result.scope).toBe("coach");
      expect(result.limit).toBe(10);
      expect(result.windowMs).toBe(ONE_MINUTE);
      // The first call was at T0, so it ages out at T0 + 60s.
      // We're at T0 + 1100ms, so retryAfter ≈ 58900ms.
      expect(result.retryAfterMs).toBeGreaterThan(58_000);
      expect(result.retryAfterMs).toBeLessThanOrEqual(ONE_MINUTE);
    }
  });

  it("allows again once the minute window slides past the earliest call", () => {
    for (let i = 0; i < 10; i++) {
      checkRateLimit(USER, "coach", T0 + i * 100);
    }
    // 11th call at T0 + 1s → denied.
    expect(checkRateLimit(USER, "coach", T0 + 1000).allowed).toBe(false);
    // Advance past 60s from the first call → the first call has aged
    // out, so there are 9 entries in the window, leaving room for one.
    expect(checkRateLimit(USER, "coach", T0 + ONE_MINUTE + 1).allowed).toBe(true);
  });
});

describe("checkRateLimit — daily window stacks with per-minute window", () => {
  it("denies after 100 coach calls across a day even if spread out enough to avoid the per-minute limit", () => {
    // 100 calls, each 2 minutes apart — never trips 10/min, but hits 100/day.
    for (let i = 0; i < 100; i++) {
      const ts = T0 + i * 2 * ONE_MINUTE;
      expect(checkRateLimit(USER, "coach", ts).allowed).toBe(true);
    }
    const result = checkRateLimit(USER, "coach", T0 + 100 * 2 * ONE_MINUTE);
    expect(result.allowed).toBe(false);
    if (!result.allowed) {
      expect(result.limit).toBe(100);
      expect(result.windowMs).toBe(ONE_DAY);
    }
  });
});

describe("checkRateLimit — sessionPlan (2/min, 50/day)", () => {
  it("allows 2 calls per minute and denies the 3rd", () => {
    expect(checkRateLimit(USER, "sessionPlan", T0).allowed).toBe(true);
    expect(checkRateLimit(USER, "sessionPlan", T0 + 100).allowed).toBe(true);
    expect(checkRateLimit(USER, "sessionPlan", T0 + 200).allowed).toBe(false);
  });
});

describe("checkRateLimit — synthesis call sites (1/min each)", () => {
  it.each([
    "onboardingSynthesis",
    "newIdentityHabits",
    "routineDesign",
    "stackDesign",
    "protocolDesign",
  ] as const)("%s allows 1 call per minute and denies the 2nd", (site) => {
    expect(checkRateLimit(USER, site, T0).allowed).toBe(true);
    expect(checkRateLimit(USER, site, T0 + 100).allowed).toBe(false);
  });

  it("allows again after 60s", () => {
    checkRateLimit(USER, "onboardingSynthesis", T0);
    expect(checkRateLimit(USER, "onboardingSynthesis", T0 + ONE_MINUTE + 1).allowed).toBe(true);
  });
});

describe("checkRateLimit — patternSynthesis (1/hour)", () => {
  it("allows 1 call per hour and denies the 2nd", () => {
    expect(checkRateLimit(USER, "patternSynthesis", T0).allowed).toBe(true);
    expect(checkRateLimit(USER, "patternSynthesis", T0 + 30 * ONE_MINUTE).allowed).toBe(false);
  });

  it("allows again after 60 minutes", () => {
    checkRateLimit(USER, "patternSynthesis", T0);
    expect(checkRateLimit(USER, "patternSynthesis", T0 + ONE_HOUR + 1).allowed).toBe(true);
  });
});

describe("checkRateLimit — weeklyEssay (2/day, no per-minute limit)", () => {
  it("allows 2 calls per day", () => {
    expect(checkRateLimit(USER, "weeklyEssay", T0).allowed).toBe(true);
    expect(checkRateLimit(USER, "weeklyEssay", T0 + ONE_HOUR).allowed).toBe(true);
    expect(checkRateLimit(USER, "weeklyEssay", T0 + 2 * ONE_HOUR).allowed).toBe(false);
  });
});

describe("checkRateLimit — global daily cap (200 calls/day across all sites)", () => {
  it("applies even to sites without per-route limits", () => {
    // onboardingTurn has no per-route limit — only the global cap
    // applies. Make 200 calls; the 201st should fail against the global.
    for (let i = 0; i < 200; i++) {
      expect(checkRateLimit(USER, "onboardingTurn", T0 + i * 100).allowed).toBe(true);
    }
    const result = checkRateLimit(USER, "onboardingTurn", T0 + 200 * 100);
    expect(result.allowed).toBe(false);
    if (!result.allowed) {
      expect(result.scope).toBe("global");
      expect(result.limit).toBe(200);
      expect(result.windowMs).toBe(ONE_DAY);
    }
  });

  it("applies across different call sites for the same user", () => {
    // Mix sites; 200 total hits the global cap regardless of which sites.
    // Each site has been chosen to not hit its own per-route limit in isolation.
    for (let i = 0; i < 200; i++) {
      // Alternate between passage (global-only) and onboardingTurn (global-only).
      const site = i % 2 === 0 ? "passage" : "onboardingTurn";
      checkRateLimit(USER, site, T0 + i * 100);
    }
    // 201st call — any site, but target one without its own limit.
    expect(checkRateLimit(USER, "passage", T0 + 200 * 100).allowed).toBe(false);
  });
});

describe("checkRateLimit — denied calls don't pollute counters", () => {
  it("a denied call does not increment the per-route window", () => {
    for (let i = 0; i < 2; i++) {
      checkRateLimit(USER, "sessionPlan", T0 + i * 100);
    }
    // 3rd call denied.
    expect(checkRateLimit(USER, "sessionPlan", T0 + 200).allowed).toBe(false);
    // Advance past the window — the 2 successful calls age out, so we
    // should be able to make another 2 in the new window. If the denied
    // call had been recorded, we'd see only 1 slot.
    expect(checkRateLimit(USER, "sessionPlan", T0 + ONE_MINUTE + 1).allowed).toBe(true);
    expect(checkRateLimit(USER, "sessionPlan", T0 + ONE_MINUTE + 100).allowed).toBe(true);
    expect(checkRateLimit(USER, "sessionPlan", T0 + ONE_MINUTE + 200).allowed).toBe(false);
  });
});

describe("checkRateLimit — per-user isolation", () => {
  it("one user's calls don't count against another's", () => {
    for (let i = 0; i < 10; i++) {
      checkRateLimit("user_alice", "coach", T0 + i * 100);
    }
    // Alice is at her per-minute cap.
    expect(checkRateLimit("user_alice", "coach", T0 + 1100).allowed).toBe(false);
    // Bob is fresh.
    expect(checkRateLimit("user_bob", "coach", T0 + 1100).allowed).toBe(true);
  });
});

describe("store injection", () => {
  it("setStore/getStore allow swapping implementations", () => {
    const custom = new InMemoryRateLimitStore();
    setStore(custom);
    expect(getStore()).toBe(custom);
  });

  it("reset() clears all state", () => {
    for (let i = 0; i < 2; i++) {
      checkRateLimit(USER, "sessionPlan", T0 + i * 100);
    }
    expect(checkRateLimit(USER, "sessionPlan", T0 + 200).allowed).toBe(false);
    getStore().reset();
    expect(checkRateLimit(USER, "sessionPlan", T0 + 300).allowed).toBe(true);
  });
});
