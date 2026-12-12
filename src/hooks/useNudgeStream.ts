"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { WITNESS_NUDGE_QUERY_KEY } from "./useWitness";

/*
 * useNudgeStream (task 11e.2).
 *
 * Opens an EventSource against /api/witness/events. On every `nudge`
 * event, invalidates the nudge query so the view refetches. This is
 * the instant-delivery path; useNudges's 15s refetch interval is the
 * floor that covers the cross-instance or disconnected case.
 *
 * Pass `enabled=false` to keep the hook a no-op — the exchange modal
 * flips it on only while visible, so we don't hold an open connection
 * per tab for the whole session.
 */

export function useNudgeStream({ enabled }: { enabled: boolean }) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    if (typeof window === "undefined" || typeof EventSource === "undefined") return;

    const es = new EventSource("/api/witness/events");
    const onNudge = () => {
      qc.invalidateQueries({ queryKey: WITNESS_NUDGE_QUERY_KEY });
    };
    es.addEventListener("nudge", onNudge);
    // Heartbeats are ignored — we just need the connection to stay
    // open. EventSource handles reconnection on close automatically.
    return () => {
      es.removeEventListener("nudge", onNudge);
      es.close();
    };
  }, [enabled, qc]);
}
