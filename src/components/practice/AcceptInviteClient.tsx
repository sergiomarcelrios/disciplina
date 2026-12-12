"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { colors } from "@/lib/design/colors";

/*
 * AcceptInviteClient (task 11e.1)
 *
 * Mounted by /witness/accept/[token] once the user is authenticated.
 * On mount, POSTs /api/witness/accept with the token. Displays one
 * of:
 *
 *   - posting   — "Connecting…"
 *   - success   — brief confirmation, then auto-redirect to /practice.
 *   - expired   — invite past its 24h window.
 *   - already_accepted — someone already redeemed it.
 *   - revoked   — sender revoked the link.
 *   - self      — inviter clicked their own link.
 *   - not_found — bad token.
 *   - error     — network / server.
 */

type Outcome =
  | { kind: "posting" }
  | { kind: "success" }
  | {
      kind: "expired" | "already_accepted" | "revoked" | "self" | "not_found" | "error";
    };

export function AcceptInviteClient({ token }: { token: string }) {
  const router = useRouter();
  const ranRef = useRef(false);
  const [outcome, setOutcome] = useState<Outcome>({ kind: "posting" });

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;
    void (async () => {
      try {
        const res = await fetch("/api/witness/accept", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token }),
        });
        if (res.ok) {
          setOutcome({ kind: "success" });
          setTimeout(() => router.push("/practice"), 1500);
          return;
        }
        const payload = (await res.json().catch(() => ({}))) as { reason?: string };
        const reason = payload.reason;
        if (
          reason === "expired" ||
          reason === "already_accepted" ||
          reason === "revoked" ||
          reason === "self" ||
          reason === "not_found"
        ) {
          setOutcome({ kind: reason });
        } else {
          setOutcome({ kind: "error" });
        }
      } catch {
        setOutcome({ kind: "error" });
      }
    })();
  }, [router, token]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6">
      <div className="w-full max-w-sm text-center">
        <div className="mono-label" style={{ color: colors.accent }}>
          WITNESS
        </div>
        <h1
          className="serif"
          style={{
            fontSize: 28,
            fontWeight: 300,
            fontStyle: "italic",
            color: colors.text,
            marginTop: 20,
            lineHeight: 1.3,
          }}
        >
          {headline(outcome)}
        </h1>
        <p
          className="serif"
          style={{
            fontStyle: "italic",
            fontSize: 14,
            color: colors.textMuted,
            marginTop: 16,
            lineHeight: 1.6,
          }}
        >
          {subhead(outcome)}
        </p>
      </div>
    </main>
  );
}

function headline(o: Outcome): string {
  switch (o.kind) {
    case "posting":
      return "Connecting…";
    case "success":
      return "You have a witness.";
    case "expired":
      return "That link has expired.";
    case "already_accepted":
      return "This invite was already used.";
    case "revoked":
      return "The sender revoked this link.";
    case "self":
      return "That is your own link.";
    case "not_found":
      return "That link isn’t valid.";
    case "error":
      return "Something went wrong.";
  }
}

function subhead(o: Outcome): string {
  switch (o.kind) {
    case "posting":
      return "Wiring you up.";
    case "success":
      return "Redirecting to your practice tab.";
    case "expired":
      return "Ask for a fresh one — invites last 24 hours.";
    case "already_accepted":
      return "Ask the sender to generate another.";
    case "revoked":
      return "Ask for a new link.";
    case "self":
      return "Share it with the person you want as a witness instead.";
    case "not_found":
      return "Double-check the link you were sent.";
    case "error":
      return "Try again in a moment.";
  }
}
