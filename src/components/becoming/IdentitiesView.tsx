"use client";

import { useState } from "react";
import dynamic from "next/dynamic";

import { colors } from "@/lib/design/colors";

/*
 * EditHabitModal carries a full form with frequency picker + identity
 * multi-select + validation. Defer load until the user opens an edit
 * to keep the Becoming first paint light (Phase 12b.5).
 */
const EditHabitModal = dynamic(
  () => import("@/components/EditHabitModal").then((m) => m.EditHabitModal),
  { ssr: false },
);
import type { LogForStats, LogLookup } from "@/lib/helpers/types";
import type { ApiEnvelope } from "@/lib/api/envelope";
import { useBecoming } from "@/hooks/useBecoming";
import type { BecomingData } from "@/lib/schemas/api-becoming";
import type { HabitDto, LogDto } from "@/lib/schemas/api-today";

import { IdentityHabitRow } from "./IdentityHabitRow";

/*
 * Becoming view (task 5.2).
 *
 * Renders one section per identity (including identities with no habits —
 * those still surface so the user can decide to attach habits or to
 * delete the empty identity). Per-habit row carries the 30d consistency
 * pill computed client-side via the existing `consistency` helper.
 *
 * Zero-identities case shows the prototype's "begin" empty state with a
 * single CTA. Once one identity exists, a quieter "+ name another
 * identity" button appears under the last section. Both wire to the
 * `onAddIdentity` prop, which the parent page will eventually point at
 * NewIdentityModal in 5.4 — for now it can be a no-op or a stub.
 */

function buildLookup(logs: LogDto[]): LogLookup {
  const map = new Map<string, LogForStats>();
  for (const l of logs) {
    map.set(`${l.habitId}_${l.dateKey}`, {
      completed: l.completed,
      quantity: l.quantity,
      frictionReason: l.frictionReason,
    });
  }
  return (habitId, dateKey) => map.get(`${habitId}_${dateKey}`);
}

interface IdentitiesViewProps {
  initialData: ApiEnvelope<BecomingData> | undefined;
  onAddIdentity?: () => void;
}

export function IdentitiesView({ initialData, onAddIdentity }: IdentitiesViewProps) {
  const { data: envelope } = useBecoming(initialData ? { initialData } : undefined);
  const [editHabit, setEditHabit] = useState<HabitDto | null>(null);

  if (!envelope) return null;

  const { identities, habits, logs } = envelope.data;
  const tz = envelope.timezone;
  const lookup = buildLookup(logs);
  const now = new Date();

  if (identities.length === 0) {
    return <EmptyBeginState onCreate={onAddIdentity} />;
  }

  return (
    <div className="fade-in">
      {identities.map((identity) => {
        // A habit belongs in this section if it carries this identity at
        // all (primary OR secondary). The "also: X" badge in the row
        // surfaces the other identities a habit serves so the
        // multi-identity overlap is visible from each section.
        const sectionHabits = habits.filter((h) => h.identities.some((i) => i.id === identity.id));

        return (
          <section
            key={identity.id}
            style={{
              marginBottom: 48,
              paddingBottom: 40,
              borderBottom: `1px solid ${colors.rule}`,
            }}
          >
            <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 8 }}>
              Becoming
            </div>
            <h2
              className="serif"
              style={{
                fontSize: 32,
                fontWeight: 400,
                margin: 0,
                fontStyle: "italic",
                letterSpacing: "-0.01em",
                color: colors.text,
              }}
            >
              {identity.name}
            </h2>
            <div style={{ marginTop: 24 }}>
              {sectionHabits.length === 0 && (
                <div
                  className="serif"
                  style={{
                    fontStyle: "italic",
                    fontSize: 14,
                    color: colors.textFaint,
                    padding: "12px 0",
                  }}
                >
                  No habits yet for this identity.
                </div>
              )}
              {sectionHabits.map((habit) => (
                <IdentityHabitRow
                  key={habit.id}
                  habit={habit}
                  identityId={identity.id}
                  lookup={lookup}
                  now={now}
                  tz={tz}
                  onEdit={setEditHabit}
                />
              ))}
            </div>
          </section>
        );
      })}

      <button
        onClick={onAddIdentity}
        disabled={!onAddIdentity}
        className="mono-label"
        style={{
          background: "transparent",
          border: `1px solid ${colors.accent}`,
          color: colors.accent,
          padding: "14px 28px",
          cursor: onAddIdentity ? "pointer" : "not-allowed",
          marginTop: 16,
        }}
      >
        + Name another identity
      </button>

      {editHabit && (
        <EditHabitModal
          habit={editHabit}
          identities={identities}
          onClose={() => setEditHabit(null)}
        />
      )}
    </div>
  );
}

function EmptyBeginState({ onCreate }: { onCreate?: () => void }) {
  return (
    <div className="fade-in" style={{ marginTop: 80, textAlign: "center" }}>
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 24 }}>
        Begin
      </div>
      <h2
        className="serif"
        style={{
          fontSize: 46,
          fontWeight: 300,
          lineHeight: 1.15,
          margin: 0,
          maxWidth: 600,
          marginInline: "auto",
          letterSpacing: "-0.02em",
          color: colors.text,
        }}
      >
        You are what you repeatedly do,
        <br />
        <span style={{ fontStyle: "italic" }}>become who you want to be</span>
      </h2>
      <p
        className="serif"
        style={{
          fontStyle: "italic",
          fontSize: 18,
          color: colors.textMuted,
          marginTop: 24,
          maxWidth: 480,
          marginInline: "auto",
          lineHeight: 1.5,
        }}
      >
        Name an identity, and Disciplina will shape a path of habits that lead you there — with the
        craft of someone who has walked it.
      </p>
      <button
        onClick={onCreate}
        disabled={!onCreate}
        className="mono-label"
        style={{
          marginTop: 48,
          background: "transparent",
          color: colors.text,
          border: `1px solid ${colors.accent}`,
          padding: "14px 32px",
          cursor: onCreate ? "pointer" : "not-allowed",
          transition: "all 0.15s",
        }}
      >
        Name an identity
      </button>
    </div>
  );
}
