/*
 * CSRF same-origin check.
 *
 * The helper deliberately compares the request's `Origin` header against
 * its own `Host` header rather than against an env var. Host is set by
 * the reverse proxy (Vercel's edge / local dev server) and reliably
 * identifies our server; Origin is attacker-controlled via the browser
 * but is bound to the top-level page the request came from. If they
 * don't match, it wasn't a first-party request.
 */
import { describe, expect, it } from "vitest";
import { isSameOrigin } from "./csrf";

function req(headers: Record<string, string>): Request {
  return new Request("http://localhost:3000/irrelevant", {
    method: "POST",
    headers,
  });
}

describe("isSameOrigin", () => {
  it("accepts origin matching host on localhost", () => {
    expect(isSameOrigin(req({ origin: "http://localhost:3000", host: "localhost:3000" }))).toBe(
      true,
    );
  });

  it("accepts origin matching host on production", () => {
    expect(
      isSameOrigin(
        req({
          origin: "https://app.example.com",
          host: "app.example.com",
        }),
      ),
    ).toBe(true);
  });

  it("rejects a cross-origin request", () => {
    expect(
      isSameOrigin(
        req({
          origin: "https://evil.example.com",
          host: "app.example.com",
        }),
      ),
    ).toBe(false);
  });

  it("rejects a request with no Origin header", () => {
    expect(isSameOrigin(req({ host: "localhost:3000" }))).toBe(false);
  });

  it("rejects a request with a malformed Origin", () => {
    expect(isSameOrigin(req({ origin: "not-a-url", host: "localhost:3000" }))).toBe(false);
  });

  it("rejects a subdomain of the same apex", () => {
    // evil.example.com is a different host from ours; the header compare
    // catches this even though the apex shares a common DNS suffix.
    expect(
      isSameOrigin(
        req({
          origin: "https://evil.example.com",
          host: "app.example.com",
        }),
      ),
    ).toBe(false);
  });
});
