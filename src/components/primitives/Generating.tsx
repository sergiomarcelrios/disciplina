import { colors } from "@/lib/design/colors";

/*
 * Inline loading state for Claude-generated surfaces (session plan,
 * onboarding synthesis, essay, passage, coach, stack/protocol design).
 *
 * Italic serif headline + optional mono-label sub-caption. The point is
 * to set a contemplative tone during streamed generation — not a spinner,
 * not a progress bar.
 *
 * Server-compatible — pure presentation. Used inside client consumers.
 */
export function Generating({ label, sub }: { label: string; sub?: string }) {
  return (
    <div className="fade-in" style={{ padding: "48px 0", textAlign: "center" }}>
      <div className="serif" style={{ fontSize: 22, fontStyle: "italic", color: colors.textMuted }}>
        {label}
      </div>
      {sub && (
        <div className="mono-label" style={{ color: colors.textFaint, marginTop: 16 }}>
          {sub}
        </div>
      )}
    </div>
  );
}
