"use client";

import { useState } from "react";
import dynamic from "next/dynamic";

import { Sparkline } from "./Sparkline";
import { EmptyNote } from "@/components/primitives";

// Provider-connect form — defer until the user opens it (Phase 12b.5).
const ConnectHealthModal = dynamic(
  () => import("./ConnectHealthModal").then((m) => m.ConnectHealthModal),
  { ssr: false },
);
import { HEALTH_METRIC_DEFS, type NormalizedMetricKey } from "@/lib/constants/health";
import { colors } from "@/lib/design/colors";
import { averageMetric, collectRecentMetric, latestMetricsRow } from "@/lib/health/vitals";
import { useHealth } from "@/hooks/useHealth";
import type { MetricsMap } from "@/lib/health/mock";

/*
 * VitalsSection (task 9.2). Sits at the top of the Practice tab —
 * "the physical signal beneath the practice."
 *
 * Shape:
 *   - No providers connected → empty state inviting the user to connect.
 *   - Providers connected, no readings yet → subtle "awaiting first
 *     reading" line.
 *   - Readings available → 4-up responsive grid. For each vital:
 *     big serif value, mono-label unit, 7-day sparkline, delta % vs
 *     7-day rolling average (with today excluded so the delta isn't
 *     trivially zero when the latest row IS today's).
 *
 * Manage button opens the ConnectHealthModal. No "sync now" button —
 * mock data is deterministic, so a manual re-sync would produce the
 * same values; when real adapters land the button can be added back.
 */

const VITALS: ReadonlyArray<{ metric: NormalizedMetricKey; label: string }> = [
  { metric: "readiness", label: "Readiness" },
  { metric: "hrv", label: "HRV" },
  { metric: "sleepHours", label: "Sleep" },
  { metric: "recoveryScore", label: "Recovery" },
];

export function VitalsSection() {
  const [modalOpen, setModalOpen] = useState(false);
  const { data } = useHealth();

  const state = data?.data;
  const hasAnyProvider = (state?.providers ?? []).some((p) => p.connected);

  return (
    <section
      style={{
        marginBottom: 56,
        paddingBottom: 40,
        borderBottom: `1px solid ${colors.rule}`,
      }}
    >
      <SectionHeader
        title="Vitals"
        subtitle={hasAnyProvider ? "what your body is telling you" : undefined}
        emphasized={!hasAnyProvider}
        action={hasAnyProvider ? "Manage" : "Connect a device →"}
        onAction={() => setModalOpen(true)}
      />

      {!hasAnyProvider ? (
        <EmptyNote text="Connect Whoop, Oura, or Apple Health to see the physical signal beneath your practice — HRV, sleep, readiness, recovery. Less anecdote, more pattern." />
      ) : (
        <VitalsGrid metrics={(state?.metrics ?? {}) as MetricsMap} />
      )}

      {modalOpen && <ConnectHealthModal onClose={() => setModalOpen(false)} />}
    </section>
  );
}

function VitalsGrid({ metrics }: { metrics: MetricsMap }) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const { row, label } = latestMetricsRow(metrics, tz);

  if (!row || !label) {
    return <EmptyNote text="Connected, but no readings have landed yet. Give it a day." />;
  }

  const visibleVitals = VITALS.filter(({ metric }) => typeof row[metric] === "number");

  if (visibleVitals.length === 0) {
    return <EmptyNote text="Connected providers don't cover any of the showcased vitals yet." />;
  }

  return (
    <>
      <div
        className="mono-label"
        style={{ color: colors.textFaint, marginBottom: 28, marginTop: -8 }}
      >
        {label} · last 7 days
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
          gap: 28,
        }}
      >
        {visibleVitals.map(({ metric, label: vitalLabel }) => (
          <Vital key={metric} metric={metric} label={vitalLabel} metrics={metrics} tz={tz} />
        ))}
      </div>
    </>
  );
}

interface VitalProps {
  metric: NormalizedMetricKey;
  label: string;
  metrics: MetricsMap;
  tz: string;
}

function Vital({ metric, label, metrics, tz }: VitalProps) {
  const def = HEALTH_METRIC_DEFS[metric];
  const { row } = latestMetricsRow(metrics, tz);
  const value = row?.[metric];
  if (typeof value !== "number") return null;

  const series = collectRecentMetric(metrics, metric, tz, 7);
  const avg7 = averageMetric(metrics, metric, tz, 7, true);
  const delta =
    avg7 !== null && avg7 !== 0
      ? (() => {
          const pct = Math.round(((value - avg7) / avg7) * 100);
          return Math.abs(pct) >= 2 ? pct : null;
        })()
      : null;

  const inverted = def.inverted === true;
  const deltaGood = delta !== null && (inverted ? delta < 0 : delta > 0);
  const deltaBad = delta !== null && (inverted ? delta > 0 : delta < 0);
  const deltaColor = deltaGood ? colors.accent : deltaBad ? colors.danger : colors.textFaint;
  const display = Number.isInteger(value) ? String(value) : value.toFixed(1);

  return (
    <div>
      <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 8 }}>
        {label}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
        <div
          className="serif"
          style={{
            fontSize: 34,
            fontWeight: 300,
            color: colors.text,
            letterSpacing: "-0.02em",
            lineHeight: 1,
          }}
        >
          {display}
        </div>
        {def.unit ? (
          <div className="mono-label" style={{ color: colors.textFaint }}>
            {def.unit}
          </div>
        ) : null}
      </div>
      <div style={{ marginTop: 12 }}>
        <Sparkline values={series} good={def.good} poor={def.poor} width={110} height={22} />
      </div>
      {delta !== null ? (
        <div className="mono-label" style={{ color: deltaColor, marginTop: 8, fontSize: 9 }}>
          {delta > 0 ? "+" : ""}
          {delta}% vs 7d avg
        </div>
      ) : null}
    </div>
  );
}

// Tiny inline SectionHeader because the existing `primitives/SectionHeader`
// doesn't support the emphasized-CTA variant the prototype used on the
// empty-state. Rebuilding one here is cheaper than overloading the shared
// component's API with a one-off flag.
function SectionHeader({
  title,
  subtitle,
  action,
  onAction,
  emphasized,
}: {
  title: string;
  subtitle?: string;
  action?: string;
  onAction?: () => void;
  emphasized?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "baseline",
        justifyContent: "space-between",
        marginBottom: subtitle ? 8 : 16,
        gap: 16,
      }}
    >
      <div>
        <div
          className="mono-label"
          style={{ color: emphasized ? colors.accent : colors.textFaint, marginBottom: 4 }}
        >
          {title}
        </div>
        {subtitle ? (
          <div
            className="serif"
            style={{ fontSize: 14, fontStyle: "italic", color: colors.textMuted }}
          >
            {subtitle}
          </div>
        ) : null}
      </div>
      {action ? (
        <button
          type="button"
          onClick={onAction}
          className="mono-label"
          style={{
            background: "transparent",
            border: "none",
            color: emphasized ? colors.accent : colors.textMuted,
            cursor: "pointer",
            padding: 0,
          }}
        >
          {action}
        </button>
      ) : null}
    </div>
  );
}
