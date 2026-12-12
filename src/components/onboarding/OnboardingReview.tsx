"use client";

import { useMemo, useState } from "react";

import { ModalBtn } from "@/components/primitives";
import { colors } from "@/lib/design/colors";
import type { SynthesizedProfile } from "@/lib/prompts/onboarding-synthesis";

import { IdentityEditor } from "./IdentityEditor";

/*
 * Editable review surface for the synthesized profile (task 5.12).
 * Pre-fills from `synthesis`; user can tweak anything; on commit,
 * passes the (possibly-edited) shape back to the parent which calls
 * the commit mutation.
 *
 * Validation: the commit endpoint re-validates via
 * synthesizedProfileSchema, but we surface the obvious "can't commit
 * with zero identities" rule as a disabled button so the user gets
 * immediate feedback instead of a 400 from the server.
 *
 * NOTE: this component does NOT call the commit endpoint itself —
 * that's the parent's job (OnboardingFlow). Keeping it pure means
 * tests don't need to mock fetch + the same component would be
 * reusable from a future "edit profile" surface (5.15).
 */

const TONES = ["gentle", "balanced", "direct"] as const;
const HORIZONS = ["week", "month", "year", "decade", "unclear"] as const;

interface OnboardingReviewProps {
  synthesis: SynthesizedProfile;
  busy?: boolean;
  onCommit: (finalized: SynthesizedProfile) => void;
  onBack: () => void;
}

export function OnboardingReview({ synthesis, busy, onCommit, onBack }: OnboardingReviewProps) {
  // Local copy of the synthesis. All edits stay here until commit.
  const [data, setData] = useState<SynthesizedProfile>(synthesis);

  const patch = (p: Partial<SynthesizedProfile>) => setData((prev) => ({ ...prev, ...p }));

  const updateIdentity = (i: number, next: SynthesizedProfile["identities"][number]) => {
    patch({
      identities: data.identities.map((idn, j) => (j === i ? next : idn)),
    });
  };
  const removeIdentity = (i: number) => {
    patch({
      identities: data.identities.filter((_, j) => j !== i),
    });
  };

  // The schema requires ≥ 2 identities; surface the rule before the
  // server bounces it. "Has at least one habit" is the other rule
  // implicit in the schema (each identity requires ≥ 1 habit).
  const validation = useMemo(() => {
    if (data.identities.length < 2) {
      return { canCommit: false, hint: "Need at least 2 identities to commit." };
    }
    if (data.identities.length > 4) {
      return { canCommit: false, hint: "At most 4 identities — remove one." };
    }
    if (data.identities.some((i) => !i.name.trim())) {
      return { canCommit: false, hint: "Every identity needs a name." };
    }
    if (data.identities.some((i) => i.habits.length === 0)) {
      return {
        canCommit: false,
        hint: "Every identity needs at least one practice — remove the empty identity or add one.",
      };
    }
    if (data.identities.some((i) => i.habits.some((h) => !h.name.trim()))) {
      return { canCommit: false, hint: "Every practice needs a name." };
    }
    return { canCommit: true, hint: null };
  }, [data.identities]);

  return (
    <div className="fade-in">
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
        This is what I heard
      </div>
      <h1
        className="serif"
        style={{
          fontSize: 32,
          fontWeight: 300,
          margin: 0,
          letterSpacing: "-0.01em",
          color: colors.text,
        }}
      >
        Your profile
      </h1>
      <p
        className="serif"
        style={{
          fontStyle: "italic",
          fontSize: 14,
          color: colors.textMuted,
          marginTop: 10,
          lineHeight: 1.5,
        }}
      >
        Edit anything that isn&rsquo;t quite right. When it reads true, commit it. You&rsquo;ll
        start there.
      </p>

      <Field label="Name">
        <input
          value={data.name}
          onChange={(e) => patch({ name: e.target.value })}
          placeholder="first name or preferred"
          aria-label="Name"
          className="serif"
          style={inputStyle}
        />
      </Field>

      <Field label="Who you are">
        <textarea
          value={data.narrative}
          onChange={(e) => patch({ narrative: e.target.value })}
          rows={4}
          aria-label="Narrative"
          className="serif"
          style={textareaStyle}
        />
      </Field>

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

      <div
        style={{
          marginTop: 48,
          paddingTop: 32,
          borderTop: `1px solid ${colors.rule}`,
        }}
      >
        <div className="mono-label" style={{ color: colors.accent, marginBottom: 8 }}>
          Who you&rsquo;re becoming
        </div>
        <p
          className="serif"
          style={{
            fontStyle: "italic",
            fontSize: 14,
            color: colors.textMuted,
            marginBottom: 20,
            lineHeight: 1.5,
          }}
        >
          Each identity carries a few practices. Edit freely — rename or remove what isn&rsquo;t
          right. New habits can be added from Becoming after commit.
        </p>

        {data.identities.map((idn, idx) => (
          <IdentityEditor
            key={idx}
            identity={idn}
            onChange={(upd) => updateIdentity(idx, upd)}
            onRemove={() => removeIdentity(idx)}
          />
        ))}
      </div>

      {validation.hint && (
        <p
          className="serif"
          style={{
            marginTop: 20,
            fontSize: 13,
            color: colors.accentMuted,
            fontStyle: "italic",
            textAlign: "center",
          }}
        >
          {validation.hint}
        </p>
      )}

      <div
        style={{
          marginTop: 32,
          paddingTop: 32,
          borderTop: `1px solid ${colors.rule}`,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <ModalBtn onClick={onBack} subdued disabled={busy}>
          ← more questions
        </ModalBtn>
        <ModalBtn onClick={() => onCommit(data)} primary disabled={!validation.canCommit || busy}>
          {busy ? "Saving…" : "Commit →"}
        </ModalBtn>
      </div>
    </div>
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

const inputStyle: React.CSSProperties = {
  width: "100%",
  background: "transparent",
  border: `1px solid ${colors.rule}`,
  color: colors.text,
  padding: "12px 14px",
  fontSize: 16,
  outline: "none",
};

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
