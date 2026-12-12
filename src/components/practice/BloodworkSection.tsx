"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";

import { EmptyNote } from "@/components/primitives";
import { BIOMARKERS } from "@/lib/constants/bloodwork";
import { colors } from "@/lib/design/colors";
import { useBloodwork } from "@/hooks/useBloodwork";

// Bloodwork entry form (~180 lines) — defer until the user opens it
// (Phase 12b.5).
const BloodworkModal = dynamic(() => import("./BloodworkModal").then((m) => m.BloodworkModal), {
  ssr: false,
});

/*
 * BloodworkSection (task 9.5). Shows the latest draw's values (with
 * "optimal" labels) and exposes a history count — older draws aren't
 * rendered in detail on the Practice tab to keep the section tight;
 * they remain visible via the coach context and a future archive view.
 */

export function BloodworkSection() {
  const [modalOpen, setModalOpen] = useState(false);
  const { data } = useBloodwork();
  const entries = data?.data.entries ?? [];
  const latest = entries[0];
  const olderCount = Math.max(entries.length - 1, 0);

  const filledBiomarkers = useMemo(() => {
    if (!latest) return [];
    return BIOMARKERS.filter((b) => typeof latest.values[b.id] === "number");
  }, [latest]);

  return (
    <section
      style={{
        marginBottom: 56,
        paddingBottom: 40,
        borderBottom: `1px solid ${colors.rule}`,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          marginBottom: 12,
          gap: 16,
        }}
      >
        <div>
          <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 4 }}>
            Bloodwork
          </div>
          <div
            className="serif"
            style={{ fontSize: 14, fontStyle: "italic", color: colors.textMuted }}
          >
            {latest ? `latest draw · ${latest.drawnAt}` : "you haven't entered any draws yet"}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="mono-label"
          style={{
            background: "transparent",
            border: "none",
            color: latest ? colors.textMuted : colors.accent,
            cursor: "pointer",
            padding: 0,
          }}
        >
          {latest ? "Add a new draw" : "Enter values →"}
        </button>
      </div>

      {!latest ? (
        <EmptyNote text="A baseline is worth more than you think. Add values when you have them — any subset. They feed the coach and show up in the supplement stack builder." />
      ) : filledBiomarkers.length === 0 ? (
        <EmptyNote text="Draw recorded without values. Add another draw with measurements." />
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 8 }}>
          {filledBiomarkers.map((b) => {
            const value = latest.values[b.id];
            return (
              <div
                key={b.id}
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  justifyContent: "space-between",
                  padding: "8px 0",
                  borderBottom: `1px solid ${colors.rule}`,
                  gap: 12,
                }}
              >
                <div className="serif" style={{ color: colors.text, fontSize: 15 }}>
                  {b.label}
                </div>
                <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
                  <div
                    className="serif"
                    style={{
                      color: colors.text,
                      fontSize: 17,
                      fontWeight: 300,
                      letterSpacing: "-0.01em",
                    }}
                  >
                    {value} <span className="mono-label">{b.unit}</span>
                  </div>
                  <div
                    className="mono-label"
                    style={{ color: colors.textFaint, minWidth: 90, textAlign: "right" }}
                  >
                    optimal · {b.optimal}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {olderCount > 0 ? (
        <div
          className="mono-label"
          style={{ color: colors.textFaint, marginTop: 16, fontSize: 10 }}
        >
          {olderCount} earlier draw{olderCount === 1 ? "" : "s"} kept in history
        </div>
      ) : null}

      {modalOpen ? (
        <BloodworkModal onClose={() => setModalOpen(false)} onSaved={() => setModalOpen(false)} />
      ) : null}
    </section>
  );
}
