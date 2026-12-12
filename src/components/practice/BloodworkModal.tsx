"use client";

import { useId, useState } from "react";

import { FooterBtns, LabeledInput, LabeledTextarea, ModalShell } from "@/components/primitives";
import { BIOMARKERS } from "@/lib/constants/bloodwork";
import { colors } from "@/lib/design/colors";
import { useCreateBloodwork } from "@/hooks/useBloodwork";

/*
 * BloodworkModal (task 9.5).
 *
 * Append-only. There's no "edit" path — every save is a new draw per
 * D11, so the modal is purely a new-entry form. The default `drawnAt`
 * is today in the user's tz; users can back-date a lab result after
 * the fact.
 *
 * Biomarkers users don't have values for are left blank; the API
 * `values` record only carries the keys that were filled. All fields
 * stored as numbers.
 */

interface Props {
  onClose: () => void;
  onSaved?: () => void;
}

function todayKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function BloodworkModal({ onClose, onSaved }: Props) {
  const titleId = useId();
  const create = useCreateBloodwork();
  const [drawnAt, setDrawnAt] = useState<string>(todayKey());
  const [values, setValues] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");

  const canSave =
    /^\d{4}-\d{2}-\d{2}$/.test(drawnAt) &&
    Object.values(values).some((v) => v.trim() !== "") &&
    !create.isPending;

  async function handleSave() {
    if (!canSave) return;
    const cleanValues: Record<string, number> = {};
    for (const [k, v] of Object.entries(values)) {
      const trimmed = v.trim();
      if (trimmed === "") continue;
      const n = Number(trimmed);
      if (Number.isFinite(n)) cleanValues[k] = n;
    }
    try {
      await create.mutateAsync({ drawnAt, values: cleanValues, notes });
      onSaved?.();
      onClose();
    } catch {
      // Error surfaces via create.error; rely on React state to render it.
    }
  }

  return (
    <ModalShell onClose={onClose} labelledBy={titleId} wide>
      <div className="fade-in">
        <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
          Lab values
        </div>
        <h2
          id={titleId}
          className="serif"
          style={{ fontSize: 30, fontWeight: 300, margin: 0, letterSpacing: "-0.01em" }}
        >
          Your biomarkers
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
          Enter what you know. Leave the rest blank. Every save is a fresh draw — prior entries stay
          in your history.
        </p>

        <div style={{ marginTop: 24 }}>
          <LabeledInput
            label="Date drawn"
            value={drawnAt}
            onChange={setDrawnAt}
            placeholder="YYYY-MM-DD"
            width={180}
          />
        </div>

        <div style={{ marginTop: 28 }}>
          {BIOMARKERS.map((b) => (
            <div
              key={b.id}
              style={{
                padding: "12px 0",
                borderBottom: `1px solid ${colors.rule}`,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div style={{ flex: 1, minWidth: 200 }}>
                <div className="serif" style={{ fontSize: 15, color: colors.text }}>
                  {b.label}
                </div>
                <div className="mono-label" style={{ color: colors.textFaint, marginTop: 2 }}>
                  optimal · {b.optimal} {b.unit}
                  {b.low !== "n/a" ? ` · low · ${b.low}` : ""}
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <input
                  type="number"
                  step="any"
                  value={values[b.id] ?? ""}
                  onChange={(e) => setValues({ ...values, [b.id]: e.target.value })}
                  aria-label={b.label}
                  placeholder="—"
                  style={{
                    background: "transparent",
                    border: `1px solid ${colors.rule}`,
                    color: colors.text,
                    padding: "8px 10px",
                    width: 90,
                    fontSize: 15,
                    textAlign: "right",
                  }}
                />
                <span className="mono-label" style={{ color: colors.textFaint, minWidth: 40 }}>
                  {b.unit}
                </span>
              </div>
            </div>
          ))}
        </div>

        <div style={{ marginTop: 24 }}>
          <LabeledTextarea label="Notes (optional)" value={notes} onChange={setNotes} rows={3} />
        </div>

        {create.isError ? (
          <p
            role="alert"
            className="serif"
            style={{
              marginTop: 16,
              color: colors.danger,
              fontStyle: "italic",
              fontSize: 14,
            }}
          >
            Couldn&rsquo;t save that draw. Try again in a moment.
          </p>
        ) : null}

        <FooterBtns
          onCancel={onClose}
          onSubmit={handleSave}
          submitLabel={create.isPending ? "Saving…" : "Save values →"}
          submitDisabled={!canSave}
        />
      </div>
    </ModalShell>
  );
}
