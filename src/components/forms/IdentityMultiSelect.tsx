"use client";

import { colors } from "@/lib/design/colors";

/*
 * Identity multi-select chip layout.
 *
 * Returns the selected identityIds as an ordered array. The DB layer
 * (`createHabit` / `updateHabit` in src/lib/db/habits.ts) marks the
 * first item as primary — so the array order is significant. Toggling
 * a new identity appends to the end; deselecting preserves the order
 * of the remaining items.
 *
 * No explicit "primary" toggle in this control — the prototype kept it
 * implicit (first-clicked = primary), matching the editorial-minimum
 * UX. If a future Phase needs explicit primary selection, surface a
 * single-select indicator on the chips here.
 */

interface IdentityOption {
  id: string;
  name: string;
}

interface IdentityMultiSelectProps {
  identities: readonly IdentityOption[];
  value: readonly string[];
  onChange: (next: string[]) => void;
}

export function IdentityMultiSelect({ identities, value, onChange }: IdentityMultiSelectProps) {
  if (identities.length === 0) return null;

  const toggle = (id: string) => {
    const next = value.includes(id) ? value.filter((x) => x !== id) : [...value, id];
    onChange(next);
  };

  return (
    <div>
      <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 10 }}>
        Identities served
      </div>
      <div
        role="group"
        aria-label="Identities served by this habit"
        style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
      >
        {identities.map((identity, idx) => {
          const selected = value.includes(identity.id);
          // Only the first selected is the primary — surface that with a
          // tiny mono-label hint inside the chip so users understand why
          // ordering matters.
          const isPrimary = selected && value[0] === identity.id;
          return (
            <button
              key={identity.id}
              type="button"
              role="checkbox"
              aria-checked={selected}
              aria-label={isPrimary ? `${identity.name} (primary identity)` : identity.name}
              onClick={() => toggle(identity.id)}
              className="serif"
              data-primary={isPrimary || undefined}
              data-identity-index={idx}
              style={{
                background: selected ? colors.accent : "transparent",
                color: selected ? colors.bg : colors.text,
                border: `1px solid ${selected ? colors.accent : colors.rule}`,
                padding: "8px 14px",
                cursor: "pointer",
                fontSize: 14,
                fontStyle: "italic",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              {identity.name}
              {isPrimary && (
                <span
                  className="mono-label"
                  style={{
                    fontSize: 9,
                    background: "transparent",
                    color: colors.bg,
                    border: `1px solid ${colors.bg}`,
                    padding: "1px 5px",
                    marginLeft: 4,
                  }}
                >
                  PRIMARY
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
