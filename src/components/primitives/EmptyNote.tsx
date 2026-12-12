import { colors } from "@/lib/design/colors";

/*
 * Empty-state note in the app's literary register. Serif italic, quiet
 * color, generous vertical padding. Use for "Nothing scheduled today",
 * "No reviews yet", "Your photo journal is empty", etc.
 *
 * Server-compatible — pure presentation, no event handlers.
 */
export function EmptyNote({ text }: { text: string }) {
  return (
    <div
      className="serif"
      style={{
        fontStyle: "italic",
        fontSize: 15,
        color: colors.textFaint,
        padding: "16px 0",
        lineHeight: 1.5,
      }}
    >
      {text}
    </div>
  );
}
