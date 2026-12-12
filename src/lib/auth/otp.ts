/*
 * One-time sign-in code generator.
 *
 * NextAuth's default token is a 32-char opaque hex string that goes into a
 * clickable magic-link URL. On iOS, the Mail app opens that link in Safari
 * rather than in the installed PWA — and the PWA's cookie partition is
 * separate from Safari's, so the user ends up signed in *in Safari* while
 * the home-screen app still shows /signin. The OTP path sidesteps this by
 * letting the user type a short code into a form rendered inside the PWA,
 * never leaving its WebKit context.
 *
 * Length + alphabet chosen intentionally:
 *   - 8 decimal digits → 10^8 combinations
 *   - At 1000 sustained verify attempts/sec (aggressive attacker), exhausting
 *     the keyspace takes ~28h — well past the 10-minute expiry wired in
 *     auth.ts (provider.maxAge = 600). No separate rate-limit infra needed.
 *   - Numeric means `inputMode="numeric"` triggers the mobile number pad
 *     and there's no case-sensitivity gotcha on form submission.
 *
 * Rejection sampling (not naive modulo): 256 is not a multiple of 10, so
 * `byte % 10` biases digits 0-5 up ~0.4%. We reject bytes ≥ 250 so the
 * remaining 0-249 distributes evenly across 25 buckets of 10.
 */

export const OTP_LENGTH = 8;
export const OTP_REGEX = /^[0-9]{8}$/;

const REJECT_THRESHOLD = 250; // largest multiple of 10 at or below 256

function randomDigit(): string {
  const buf = new Uint8Array(1);
  let byte: number;
  do {
    crypto.getRandomValues(buf);
    byte = buf[0];
  } while (byte >= REJECT_THRESHOLD);
  return String(byte % 10);
}

export function generateOtp(): string {
  let out = "";
  for (let i = 0; i < OTP_LENGTH; i++) out += randomDigit();
  return out;
}
