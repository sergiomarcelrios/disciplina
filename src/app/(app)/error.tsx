"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

/*
 * Parent error boundary for every /app/* page. Next's default bubbling
 * routes any uncaught error in a tab page up to this boundary — per-tab
 * error.tsx files are deferred to the phase where each tab has real data-
 * fetching (see docs/design/port-conventions.md, Phase 2 log).
 *
 * Uses `unstable_retry` (Next 16.2+) rather than `reset()` — retry actually
 * re-fetches and re-renders; reset only clears the error state.
 *
 * Literary voice: brief, honest, no therapist-speak.
 */

export default function AppError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <section className="mx-auto max-w-2xl py-16">
      <div className="mono-label text-danger">SOMETHING FAILED</div>
      <h2 className="serif text-text mt-4 text-3xl leading-tight font-light tracking-tight italic">
        The page couldn&rsquo;t load.
      </h2>
      <p className="serif text-text-muted mt-4 text-base italic">
        {error.digest ? (
          <>
            Reference code <span className="mono-label text-text-faint">{error.digest}</span>. Try
            again, or step away and come back.
          </>
        ) : (
          <>Try again, or step away and come back.</>
        )}
      </p>
      <button
        type="button"
        onClick={() => unstable_retry()}
        className="mono-label text-accent hover:text-text mt-8 underline-offset-4 hover:underline"
      >
        TRY AGAIN
      </button>
    </section>
  );
}
