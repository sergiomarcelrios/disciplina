/*
 * Design tokens — TypeScript mirror of the Tailwind v4 @theme palette in
 * src/app/globals.css. Use these constants when you need the color value in
 * TypeScript (inline styles, canvas, computed style, animation tokens).
 * Prefer Tailwind utilities (bg-bg, text-accent, border-rule) in JSX.
 *
 * Per D5: border/borderLight renamed to rule/ruleLight to avoid clashing
 * with Tailwind's border-* utility prefix. The hex values were lightly
 * refined during Phase 0 (warmth/contrast adjustments) and deliberately
 * drift from the prototype's C object — globals.css is the source of truth.
 */
export const colors = {
  bg: "#0d0c0a",
  surface: "#161511",
  surface2: "#1e1d18",
  rule: "#2a2822",
  ruleLight: "#3a3830",
  text: "#d8d1c2",
  textMuted: "#a39d8e",
  textFaint: "#6f6b60",
  accent: "#f5efde",
  accentMuted: "#b8b09c",
  danger: "#a85a3c",
} as const;

export type ColorToken = keyof typeof colors;
