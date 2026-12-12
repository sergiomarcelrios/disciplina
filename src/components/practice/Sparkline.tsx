"use client";

import { useId } from "react";

import { colors } from "@/lib/design/colors";

/*
 * Sparkline (task 9.2). Ported verbatim from prototype §VitalsSection.
 *
 * A tiny SVG line/area chart with a single emphasized dot on the latest
 * value. Colors:
 *   - gradient-filled area beneath the line uses `colors.accent` at 18%
 *     → 0% opacity, matching the prototype's understated voice.
 *   - the dot's color reflects the LATEST value's threshold: good/poor
 *     predicates (passed in) decide between accent / danger / muted.
 *
 * Empty state: fewer than 2 numeric values → dashed horizontal rule.
 */

interface Props {
  values: readonly number[];
  good?: (v: number) => boolean;
  poor?: (v: number) => boolean;
  width?: number;
  height?: number;
}

export function Sparkline({ values, good, poor, width = 100, height = 22 }: Props) {
  const gradId = useId();
  const nums = values.filter((v): v is number => typeof v === "number");

  if (nums.length < 2) {
    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ display: "block", opacity: 0.3 }}
      >
        <line
          x1={0}
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke={colors.rule}
          strokeWidth="1"
          strokeDasharray="2 3"
        />
      </svg>
    );
  }

  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const range = max - min || 1;
  const pad = 2;
  const pts = nums.map((v, i) => {
    const x = pad + (i / (nums.length - 1)) * (width - pad * 2);
    const y = height - pad - ((v - min) / range) * (height - pad * 2);
    return [x, y] as const;
  });

  const linePath = pts
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(" ");
  const lastPt = pts[pts.length - 1]!;
  const firstPt = pts[0]!;
  const areaPath = `${linePath} L${lastPt[0].toFixed(1)} ${height} L${firstPt[0].toFixed(1)} ${height} Z`;

  const last = nums[nums.length - 1]!;
  const dotColor = good?.(last) ? colors.accent : poor?.(last) ? colors.danger : colors.accentMuted;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ display: "block", overflow: "visible" }}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={colors.accent} stopOpacity="0.18" />
          <stop offset="100%" stopColor={colors.accent} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={colors.accent}
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={lastPt[0]} cy={lastPt[1]} r="2.2" fill={dotColor} />
    </svg>
  );
}
