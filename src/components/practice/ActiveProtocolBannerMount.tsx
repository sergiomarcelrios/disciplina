"use client";

import { ActiveProtocolBanner } from "./ActiveProtocolBanner";
import { useEndProtocol, useProtocol } from "@/hooks/useProtocol";

/*
 * ActiveProtocolBannerMount (task 9.6).
 *
 * Thin wrapper that pulls the active protocol via useProtocol and
 * renders the banner on Today. Rendered at the TOP of TodayView so a
 * user running a protocol sees "day N of M" before their habit list —
 * the protocol reframes the day. No-op when no protocol is active.
 */

export function ActiveProtocolBannerMount() {
  const { data } = useProtocol();
  const end$ = useEndProtocol();
  const active = data?.data.active ?? null;
  if (!active) return null;
  return (
    <ActiveProtocolBanner protocol={active} ending={end$.isPending} onEnd={() => end$.mutate()} />
  );
}
