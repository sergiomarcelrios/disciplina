"use client";

import { useState } from "react";
import dynamic from "next/dynamic";

import { EmptyNote } from "@/components/primitives";
import { STACK_GOALS } from "@/lib/constants/stack";
import { colors } from "@/lib/design/colors";
import { useEndStack, useStack } from "@/hooks/useStack";

// Claude stack-design tool-use + biomarker form — the biggest practice
// modal. Defer until the user opens it (Phase 12b.5).
const SupplementModal = dynamic(() => import("./SupplementModal").then((m) => m.SupplementModal), {
  ssr: false,
});

/*
 * SupplementStackSection (task 9.4). Renders the currently active stack
 * (the row whose activeTo is null) and a history count for earlier
 * stacks. "Swap stack" opens the SupplementModal — the time-series
 * save closes the prior stack in the same transaction.
 */

export function SupplementStackSection() {
  const [modalOpen, setModalOpen] = useState(false);
  const { data } = useStack();
  const end$ = useEndStack();
  const active = data?.data.active ?? null;
  const history = data?.data.history ?? [];
  const olderCount = history.filter((h) => h.activeTo !== null).length;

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
            Supplement stack
          </div>
          <div
            className="serif"
            style={{ fontSize: 14, fontStyle: "italic", color: colors.textMuted }}
          >
            {active
              ? `${active.supplements.length} supplements · ${active.goals
                  .map((id) => STACK_GOALS.find((g) => g.id === id)?.label)
                  .filter(Boolean)
                  .join(" · ")}`
              : "no active stack"}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="mono-label"
          style={{
            background: "transparent",
            border: "none",
            color: active ? colors.textMuted : colors.accent,
            cursor: "pointer",
            padding: 0,
          }}
        >
          {active ? "Swap stack" : "Design a stack →"}
        </button>
      </div>

      {!active ? (
        <EmptyNote text="A stack is a deliberate, time-bounded protocol — not a pile of bottles. When you're ready, Claude will assemble one from your goals and any bloodwork you've entered." />
      ) : (
        <>
          <div
            style={{
              padding: 14,
              border: `1px solid ${colors.rule}`,
              background: colors.surface,
              marginBottom: 18,
            }}
          >
            <div className="mono-label" style={{ color: colors.danger, marginBottom: 6 }}>
              Not medical advice
            </div>
            <div
              className="serif"
              style={{
                fontStyle: "italic",
                fontSize: 13,
                color: colors.textMuted,
                lineHeight: 1.5,
              }}
            >
              {active.disclaimer}
            </div>
          </div>

          <div>
            {active.supplements.map((s, i) => {
              const ec =
                s.evidence === "strong"
                  ? colors.accent
                  : s.evidence === "moderate"
                    ? colors.accentMuted
                    : colors.textFaint;
              return (
                <div
                  key={`${s.name}-${i}`}
                  style={{ padding: "12px 0", borderBottom: `1px solid ${colors.rule}` }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                      gap: 12,
                      flexWrap: "wrap",
                    }}
                  >
                    <div className="serif" style={{ fontSize: 16, color: colors.text }}>
                      {s.name}
                      <span
                        className="serif"
                        style={{
                          fontStyle: "italic",
                          fontSize: 13,
                          color: colors.textMuted,
                          marginLeft: 12,
                        }}
                      >
                        {s.dose}
                      </span>
                      <span
                        className="mono-label"
                        style={{ color: colors.textFaint, marginLeft: 12 }}
                      >
                        {s.timing}
                      </span>
                    </div>
                    <span className="mono-label" style={{ color: ec, fontSize: 9 }}>
                      {s.evidence}
                    </span>
                  </div>
                  <div
                    className="serif"
                    style={{
                      fontStyle: "italic",
                      fontSize: 13,
                      color: colors.textFaint,
                      marginTop: 4,
                      lineHeight: 1.5,
                    }}
                  >
                    {s.purpose}
                  </div>
                </div>
              );
            })}
          </div>

          <div
            style={{
              marginTop: 16,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div className="mono-label" style={{ color: colors.textFaint, fontSize: 10 }}>
              {olderCount > 0
                ? `${olderCount} earlier stack${olderCount === 1 ? "" : "s"} in history`
                : "this is your first stack"}
            </div>
            <button
              type="button"
              onClick={() => end$.mutate()}
              disabled={end$.isPending}
              className="mono-label"
              style={{
                background: "transparent",
                border: "none",
                color: colors.textFaint,
                cursor: end$.isPending ? "wait" : "pointer",
                padding: 0,
                textDecoration: "underline",
              }}
            >
              End stack
            </button>
          </div>
        </>
      )}

      {modalOpen ? (
        <SupplementModal onClose={() => setModalOpen(false)} onSaved={() => setModalOpen(false)} />
      ) : null}
    </section>
  );
}
