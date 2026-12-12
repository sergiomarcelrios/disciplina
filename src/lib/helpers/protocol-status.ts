import type { ProtocolPhase, SupplementAddition } from "@/lib/prompts/protocol-design";

/*
 * Pure status math for a running protocol. Lives outside `lib/db/*`
 * so client components (the ActiveProtocolBanner + its mount) can
 * import it without pulling Prisma + pg into the browser bundle —
 * that transitively requires Node's `tls` which isn't available
 * client-side. Keep this file free of any server-only imports.
 */

export interface ProtocolRowForStatus {
  id: string;
  type: string;
  title: string;
  startedAt: string;
  completedAt: string | null;
  archivedAt: string | null;
  durationDays: number;
  content: {
    principles: string[];
    phases: ProtocolPhase[];
    successSignals: string[];
    supplementAdditions: SupplementAddition[];
    situation: string;
  };
}

export interface ProtocolStatus {
  dayNum: number;
  complete: boolean;
  phase: ProtocolPhase | null;
}

/**
 * Pure function — given a protocol row and a reference Date, return
 * the day-number + current phase + complete flag. No I/O, no Prisma.
 */
export function getProtocolStatus(
  protocol: ProtocolRowForStatus,
  now: Date = new Date(),
): ProtocolStatus {
  const start = new Date(protocol.startedAt);
  const msPerDay = 24 * 60 * 60 * 1000;
  const days = Math.floor((now.getTime() - start.getTime()) / msPerDay) + 1;
  const dayNum = Math.max(1, days);
  if (dayNum > protocol.durationDays) {
    return { dayNum, complete: true, phase: null };
  }
  let phase: ProtocolPhase | null = protocol.content.phases[0] ?? null;
  for (const p of protocol.content.phases) {
    const [rawStart, rawEnd] = (p.days || "").split("-").map((s) => parseInt(s.trim(), 10));
    const s = Number.isFinite(rawStart) ? rawStart! : 0;
    const e = Number.isFinite(rawEnd) ? rawEnd! : s;
    if (dayNum >= s && dayNum <= e) {
      phase = p;
      break;
    }
  }
  return { dayNum, complete: false, phase };
}
