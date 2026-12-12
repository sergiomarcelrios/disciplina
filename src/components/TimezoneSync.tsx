"use client";

import { useEffect, useRef } from "react";

/*
 * TimezoneSync (phase 8 polish).
 *
 * The browser knows the user's IANA timezone; the server stores it as
 * `User.timezone`. When they drift — because onboarding never prompted,
 * because a new device has a different OS setting, because the user
 * travels — every scheduled reminder fires at the wrong wall-clock
 * time (see src/lib/push/scheduling.ts, which resolves `HH:MM` against
 * the stored zone via fromZonedTime).
 *
 * On first mount under the (app) shell we read the browser's zone and
 * compare to what the server sent. If they differ, fire-and-forget a
 * POST to /api/user/timezone so the next scheduled reminder uses the
 * right offset. Silent by design — there's no UI to write this column,
 * so there's no UI to confirm it either. LocalStorage caches the last
 * zone we synced so we don't churn a write on every navigation into
 * this layout.
 */

const STORAGE_KEY = "disciplina:timezone-synced-v1";

interface Props {
  /** The zone the server currently has stored for this user. */
  storedTimezone: string;
}

export function TimezoneSync({ storedTimezone }: Props) {
  // A ref guards against React 19 StrictMode double-invocation of
  // effects in dev — the second pass sees ran.current=true and bails.
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;

    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!detected) return;
    if (detected === storedTimezone) return;

    const cached = readCache();
    if (cached === detected) return;

    void fetch("/api/user/timezone", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ timezone: detected }),
    })
      .then((res) => {
        if (!res.ok) return;
        writeCache(detected);
      })
      .catch(() => {
        // Network hiccup — next mount will retry. No-op by design.
      });
  }, [storedTimezone]);

  return null;
}

function readCache(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeCache(value: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Private-mode or storage full — next mount retries, acceptable.
  }
}
