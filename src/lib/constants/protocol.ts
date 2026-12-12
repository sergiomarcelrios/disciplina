/*
 * Protocol types — the seven canonical protocol kinds ported from
 * prototype §PROTOCOL_TYPES. Each has a default duration that pre-fills
 * the modal's day-count input; users can override before committing.
 *
 * Adding a new type: add it here and to PROTOCOL_TYPE_IDS; no schema
 * migration needed (Protocol.type is a free-text column).
 */

export interface ProtocolTypeDef {
  id: string;
  label: string;
  desc: string;
  defaultDays: number;
}

export const PROTOCOL_TYPES: readonly ProtocolTypeDef[] = [
  {
    id: "sleep_debt",
    label: "Sleep debt recovery",
    desc: "Reset after a stretch of poor sleep",
    defaultDays: 5,
  },
  {
    id: "jet_lag",
    label: "Jet lag",
    desc: "Cross time zones deliberately",
    defaultDays: 4,
  },
  {
    id: "fat_loss",
    label: "Fat loss",
    desc: "Sustainable body composition shift",
    defaultDays: 60,
  },
  {
    id: "deep_work",
    label: "Deep work sprint",
    desc: "Cognitive peak for a specific project",
    defaultDays: 14,
  },
  {
    id: "burnout",
    label: "Burnout recovery",
    desc: "Restore the nervous system",
    defaultDays: 21,
  },
  {
    id: "pre_event",
    label: "Pre-event peaking",
    desc: "Peak for a specific date",
    defaultDays: 7,
  },
  {
    id: "foundational",
    label: "Foundational reset",
    desc: "Rebuild the basics",
    defaultDays: 21,
  },
] as const;

export const PROTOCOL_TYPE_IDS = PROTOCOL_TYPES.map((p) => p.id);
