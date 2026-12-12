import { describe, expect, it } from "vitest";

import { generateOtp, OTP_LENGTH, OTP_REGEX } from "./otp";

describe("generateOtp", () => {
  it("returns a string of the configured length", () => {
    const code = generateOtp();
    expect(code).toHaveLength(OTP_LENGTH);
  });

  it("contains only decimal digits", () => {
    for (let i = 0; i < 500; i++) {
      expect(generateOtp()).toMatch(OTP_REGEX);
    }
  });

  it("produces different values across calls (entropy sanity check)", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) seen.add(generateOtp());
    // With 10^8 combinations, 500 draws should essentially never collide.
    expect(seen.size).toBe(500);
  });

  it("distributes digits roughly uniformly (rejection sampling check)", () => {
    // The naive `byte % 10` is biased because 256 is not a multiple of 10.
    // Proper rejection sampling should yield ~10% per digit over many draws.
    const counts = new Map<string, number>();
    const N = 10_000;
    for (let i = 0; i < N; i++) {
      for (const ch of generateOtp()) counts.set(ch, (counts.get(ch) ?? 0) + 1);
    }
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    for (const [digit, count] of counts) {
      const pct = count / total;
      // Allow 8.5%-11.5%. Wide enough to avoid flakes, tight enough to
      // catch a broken generator (naive modulo skews digits 0-5 high).
      expect(pct, `digit ${digit} freq ${pct}`).toBeGreaterThan(0.085);
      expect(pct, `digit ${digit} freq ${pct}`).toBeLessThan(0.115);
    }
  });
});
