"use client";

import { useMemo, useRef, useState } from "react";

import { colors } from "@/lib/design/colors";

/*
 * Prototype-state import (task 12a.3) — client component.
 *
 * Flow:
 *   1. User picks a `disciplina-export-*.json` file.
 *   2. Client parses JSON, POSTs to /api/import/dry-run, shows the
 *      plan (counts + skipped + deferred).
 *   3. User confirms → POST to /api/import/commit, we show the final
 *      counts and a link back to Today.
 *
 * Why parse the JSON in the browser: a bad blob should error before
 * the network call, and the server expects the state nested under
 * `{ state: ... }` — doing that framing here keeps the API neutral
 * about where the raw JSON came from.
 */

// Shape of the plan returned by /api/import/dry-run. Kept loose here
// so a server-side additive change to the plan doesn't break this
// file — the server response is the source of truth.
interface PlanShape {
  counts: {
    profile: 0 | 1;
    identities: number;
    habits: number;
    logs: number;
    dailyReviews: number;
    weeklyReviews: number;
    weeklyEssays: number;
  };
  skipped: {
    habits: { name: string; reason: string }[];
    logs: { habitId: string; dateKey: string; reason: string }[];
    reviews: { dateKey: string; reason: string }[];
  };
  deferredTailCategories: string[];
}

type Stage =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "planning" }
  | { kind: "preview"; state: unknown; plan: PlanShape }
  | { kind: "committing"; state: unknown; plan: PlanShape }
  | { kind: "done"; result: { counts: PlanShape["counts"]; skipped: PlanShape["skipped"] } }
  | { kind: "error"; message: string };

export function ImportView({ accountLooksFresh }: { accountLooksFresh: boolean }) {
  const [stage, setStage] = useState<Stage>({ kind: "idle" });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Derived: total rows we'd write. 0 is a meaningful "blob had nothing
  // the server could import" signal — we call it out explicitly below.
  const totalPlanRows = useMemo(() => {
    if (stage.kind !== "preview" && stage.kind !== "committing") return 0;
    const c = stage.plan.counts;
    return (
      c.profile +
      c.identities +
      c.habits +
      c.logs +
      c.dailyReviews +
      c.weeklyReviews +
      c.weeklyEssays
    );
  }, [stage]);

  async function onPickFile(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    if (!file) return;
    setStage({ kind: "reading" });

    let text: string;
    try {
      text = await file.text();
    } catch {
      setStage({ kind: "error", message: "Couldn't read the file." });
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      setStage({ kind: "error", message: "That file isn't valid JSON." });
      return;
    }

    setStage({ kind: "planning" });
    try {
      const res = await fetch("/api/import/dry-run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: parsed }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        const err = typeof body?.error === "string" ? body.error : `HTTP ${res.status}`;
        setStage({ kind: "error", message: `Server rejected the file (${err}).` });
        return;
      }
      const body = await res.json();
      setStage({ kind: "preview", state: parsed, plan: body.data.plan });
    } catch {
      setStage({ kind: "error", message: "Network error during preview." });
    }
  }

  async function onConfirmCommit() {
    if (stage.kind !== "preview") return;
    const { state, plan } = stage;
    setStage({ kind: "committing", state, plan });
    try {
      const res = await fetch("/api/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        const err = typeof body?.error === "string" ? body.error : `HTTP ${res.status}`;
        setStage({ kind: "error", message: `Commit failed (${err}).` });
        return;
      }
      const body = await res.json();
      setStage({
        kind: "done",
        result: { counts: body.data.counts, skipped: body.data.skipped },
      });
    } catch {
      setStage({ kind: "error", message: "Network error during commit." });
    }
  }

  function reset() {
    setStage({ kind: "idle" });
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  return (
    <div
      style={{
        maxWidth: 680,
        margin: "0 auto",
        padding: "48px 24px 96px",
        color: colors.text,
      }}
    >
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
        Settings · Import
      </div>
      <h1
        className="serif"
        style={{
          fontSize: 36,
          fontWeight: 300,
          margin: 0,
          letterSpacing: "-0.01em",
        }}
      >
        Import prior data
      </h1>
      <p
        className="serif"
        style={{
          fontStyle: "italic",
          fontSize: 15,
          color: colors.textMuted,
          marginTop: 12,
          lineHeight: 1.6,
        }}
      >
        Upload a <code>disciplina-export-YYYY-MM-DD.json</code> file to bring your identities,
        habits, logs, and reviews into this account. We preview what will be written before anything
        touches your data.
      </p>

      {!accountLooksFresh && stage.kind !== "done" && (
        <div
          style={{
            marginTop: 20,
            padding: "12px 16px",
            border: `1px solid ${colors.danger}`,
            color: colors.danger,
            fontSize: 14,
            lineHeight: 1.5,
          }}
        >
          <strong>This account already has data.</strong> Import merges — it never deletes — so you
          may end up with duplicate habits. Import is smoothest on a fresh account.
        </div>
      )}

      <section style={{ marginTop: 32 }}>
        {(stage.kind === "idle" || stage.kind === "error") && (
          <>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={{
                background: "transparent",
                border: `1px solid ${colors.accent}`,
                color: colors.accent,
                padding: "12px 24px",
                fontSize: 14,
                letterSpacing: "0.04em",
                cursor: "pointer",
              }}
            >
              Choose a file →
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={onPickFile}
              style={{ display: "none" }}
            />
            {stage.kind === "error" && (
              <div
                className="serif"
                role="alert"
                style={{
                  marginTop: 16,
                  fontStyle: "italic",
                  color: colors.danger,
                  fontSize: 14,
                }}
              >
                {stage.message}
              </div>
            )}
          </>
        )}

        {(stage.kind === "reading" || stage.kind === "planning") && (
          <div
            className="serif"
            role="status"
            aria-live="polite"
            style={{ fontStyle: "italic", color: colors.textMuted }}
          >
            {stage.kind === "reading" ? "Reading file…" : "Previewing…"}
          </div>
        )}

        {stage.kind === "preview" && (
          <div>
            <PreviewSummary plan={stage.plan} totalRows={totalPlanRows} />
            <div style={{ marginTop: 24, display: "flex", gap: 12 }}>
              <button
                type="button"
                onClick={onConfirmCommit}
                disabled={totalPlanRows === 0}
                style={{
                  background: totalPlanRows === 0 ? "transparent" : colors.accent,
                  color: totalPlanRows === 0 ? colors.textMuted : colors.bg,
                  border: `1px solid ${totalPlanRows === 0 ? colors.rule : colors.accent}`,
                  padding: "12px 24px",
                  fontSize: 14,
                  letterSpacing: "0.04em",
                  cursor: totalPlanRows === 0 ? "not-allowed" : "pointer",
                }}
              >
                Commit the import →
              </button>
              <button
                type="button"
                onClick={reset}
                style={{
                  background: "transparent",
                  color: colors.textMuted,
                  border: `1px solid ${colors.rule}`,
                  padding: "12px 24px",
                  fontSize: 14,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {stage.kind === "committing" && (
          <div
            className="serif"
            role="status"
            aria-live="polite"
            aria-busy="true"
            style={{ fontStyle: "italic", color: colors.textMuted }}
          >
            Writing…
          </div>
        )}

        {stage.kind === "done" && (
          <div>
            <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
              Done
            </div>
            <PreviewSummary
              plan={{
                counts: stage.result.counts,
                skipped: stage.result.skipped,
                deferredTailCategories: [],
              }}
              totalRows={
                stage.result.counts.profile +
                stage.result.counts.identities +
                stage.result.counts.habits +
                stage.result.counts.logs +
                stage.result.counts.dailyReviews +
                stage.result.counts.weeklyReviews +
                stage.result.counts.weeklyEssays
              }
              label="Wrote"
            />
            <div style={{ marginTop: 24 }}>
              <a
                href="/today"
                style={{
                  color: colors.accent,
                  fontSize: 14,
                  letterSpacing: "0.04em",
                  textDecoration: "none",
                  borderBottom: `1px solid ${colors.accent}`,
                  paddingBottom: 2,
                }}
              >
                Go to Today →
              </a>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

// ── Subviews ──────────────────────────────────────────────────────────

function PreviewSummary({
  plan,
  totalRows,
  label = "Will write",
}: {
  plan: PlanShape;
  totalRows: number;
  label?: string;
}) {
  const rows: { label: string; count: number }[] = [
    { label: "Profile", count: plan.counts.profile },
    { label: "Identities", count: plan.counts.identities },
    { label: "Habits", count: plan.counts.habits },
    { label: "Logs", count: plan.counts.logs },
    { label: "Daily reviews", count: plan.counts.dailyReviews },
    { label: "Weekly reviews", count: plan.counts.weeklyReviews },
    { label: "Weekly essays", count: plan.counts.weeklyEssays },
  ];
  const skippedTotal =
    plan.skipped.habits.length + plan.skipped.logs.length + plan.skipped.reviews.length;

  return (
    <div>
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
        {label} · {totalRows} {totalRows === 1 ? "row" : "rows"}
      </div>
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          fontSize: 14,
          marginBottom: 20,
        }}
      >
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} style={{ borderBottom: `1px solid ${colors.rule}` }}>
              <td className="serif" style={{ padding: "10px 0", color: colors.textMuted }}>
                {r.label}
              </td>
              <td
                className="mono-label"
                style={{
                  padding: "10px 0",
                  textAlign: "right",
                  color: r.count > 0 ? colors.accent : colors.textFaint,
                }}
              >
                {r.count}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {skippedTotal > 0 && (
        <div style={{ marginTop: 12 }}>
          <div className="mono-label" style={{ color: colors.textMuted, marginBottom: 8 }}>
            Skipped · {skippedTotal}
          </div>
          <ul
            className="serif"
            style={{
              margin: 0,
              paddingLeft: 18,
              color: colors.textMuted,
              fontSize: 13,
              lineHeight: 1.6,
            }}
          >
            {plan.skipped.habits.slice(0, 5).map((s, i) => (
              <li key={`h-${i}`}>
                Habit <em>{s.name}</em> — {s.reason}
              </li>
            ))}
            {plan.skipped.logs.length > 0 && (
              <li>
                {plan.skipped.logs.length} log
                {plan.skipped.logs.length === 1 ? "" : "s"} — orphan or missing friction reason
              </li>
            )}
            {plan.skipped.reviews.length > 0 && (
              <li>
                {plan.skipped.reviews.length} empty review
                {plan.skipped.reviews.length === 1 ? "" : "s"}
              </li>
            )}
          </ul>
        </div>
      )}

      {plan.deferredTailCategories.length > 0 && (
        <div
          className="serif"
          style={{
            marginTop: 16,
            fontStyle: "italic",
            fontSize: 13,
            color: colors.textFaint,
            lineHeight: 1.5,
          }}
        >
          Noted but not imported in this release: {plan.deferredTailCategories.join(", ")}.
        </div>
      )}
    </div>
  );
}
