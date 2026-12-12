"use client";

import { useId, useState } from "react";

import { FooterBtns, LabeledInput, ModalShell } from "@/components/primitives";
import { colors } from "@/lib/design/colors";

import type { ProfileSummary } from "./ProfileSection";

/*
 * Editable profile surface (task 5.15). The Edit-→ companion to
 * ProfileSection. Slimmed-down OnboardingReview (no identities — just
 * the profile fields the coach + essay + synthesis read from).
 *
 * Pure component: parent (Reflection in P6) supplies an onSave that
 * does the persistence (PATCH on whatever endpoint Phase 6 introduces).
 * The component validates non-emptiness on the few required-feeling
 * fields but doesn't gate save behind it — empty narrative is a
 * legitimate state for skipped/migrated users editing their first
 * profile.
 */

const TONES = ["gentle", "balanced", "direct"] as const;
const HORIZONS = ["week", "month", "year", "decade", "unclear"] as const;

type Tone = (typeof TONES)[number];
type Horizon = (typeof HORIZONS)[number];

export interface ProfileEditValues {
  name: string;
  narrative: string;
  coachingTone: Tone;
  coachingNote: string;
  commitmentHorizon: Horizon;
}

interface ProfileEditModalProps {
  profile: ProfileSummary | null;
  onClose: () => void;
  onSave: (values: ProfileEditValues) => void;
  busy?: boolean;
}

function isTone(value: string | null | undefined): value is Tone {
  return value != null && (TONES as readonly string[]).includes(value);
}
function isHorizon(value: string | null | undefined): value is Horizon {
  return value != null && (HORIZONS as readonly string[]).includes(value);
}

export function ProfileEditModal({ profile, onClose, onSave, busy }: ProfileEditModalProps) {
  const titleId = useId();
  const [data, setData] = useState<ProfileEditValues>({
    name: profile?.name ?? "",
    narrative: profile?.narrative ?? "",
    coachingTone: isTone(profile?.coachingTone) ? profile.coachingTone : "balanced",
    coachingNote: profile?.coachingNote ?? "",
    commitmentHorizon: isHorizon(profile?.commitmentHorizon)
      ? profile.commitmentHorizon
      : "unclear",
  });

  const patch = (p: Partial<ProfileEditValues>) => setData((prev) => ({ ...prev, ...p }));

  return (
    <ModalShell onClose={onClose} wide labelledBy={titleId}>
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
        Profile
      </div>
      <h2
        id={titleId}
        className="serif"
        style={{
          fontSize: 30,
          fontWeight: 300,
          margin: 0,
          letterSpacing: "-0.01em",
          color: colors.text,
        }}
      >
        Edit your profile
      </h2>
      <p
        className="serif"
        style={{
          fontStyle: "italic",
          fontSize: 14,
          color: colors.textMuted,
          marginTop: 8,
          lineHeight: 1.5,
        }}
      >
        Small edits or full rewrites. Anything here is read by the coach, the essay, and any
        synthesis.
      </p>

      <div style={{ marginTop: 28 }}>
        <LabeledInput
          label="Name"
          value={data.name}
          onChange={(v) => patch({ name: v })}
          placeholder="first name or preferred"
        />
      </div>

      <div style={{ marginTop: 20 }}>
        <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 8 }}>
          Who you are
        </div>
        <textarea
          value={data.narrative}
          onChange={(e) => patch({ narrative: e.target.value })}
          rows={4}
          aria-label="Narrative"
          className="serif"
          style={textareaStyle}
        />
      </div>

      <Field label="When things get hard, be">
        <ChipGroup
          options={TONES}
          selected={data.coachingTone}
          onSelect={(t) => patch({ coachingTone: t })}
        />
      </Field>

      <Field label="Note to the coach">
        <textarea
          value={data.coachingNote}
          onChange={(e) => patch({ coachingNote: e.target.value })}
          rows={2}
          aria-label="Coaching note"
          placeholder="one specific thing to remember…"
          className="serif"
          style={{ ...textareaStyle, fontSize: 14 }}
        />
      </Field>

      <Field label="You're here for the">
        <ChipGroup
          options={HORIZONS}
          selected={data.commitmentHorizon}
          onSelect={(h) => patch({ commitmentHorizon: h })}
        />
      </Field>

      <FooterBtns
        onCancel={onClose}
        onSubmit={() => onSave(data)}
        submitLabel={busy ? "Saving…" : "Save →"}
        submitDisabled={busy}
      />
    </ModalShell>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: 24 }}>
      <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 8 }}>
        {label}
      </div>
      {children}
    </div>
  );
}

function ChipGroup<T extends string>({
  options,
  selected,
  onSelect,
}: {
  options: readonly T[];
  selected: T;
  onSelect: (next: T) => void;
}) {
  return (
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
      {options.map((opt) => {
        const active = opt === selected;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onSelect(opt)}
            aria-pressed={active}
            className="mono-label"
            style={{
              background: active ? colors.accent : "transparent",
              color: active ? colors.bg : colors.text,
              border: `1px solid ${active ? colors.accent : colors.rule}`,
              padding: "8px 16px",
              cursor: "pointer",
            }}
          >
            {opt}
          </button>
        );
      })}
    </div>
  );
}

const textareaStyle: React.CSSProperties = {
  width: "100%",
  background: "transparent",
  border: `1px solid ${colors.rule}`,
  color: colors.text,
  padding: 14,
  fontSize: 15,
  fontStyle: "italic",
  resize: "vertical",
  lineHeight: 1.6,
  outline: "none",
};
