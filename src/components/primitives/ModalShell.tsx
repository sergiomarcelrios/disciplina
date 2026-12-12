"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { colors } from "@/lib/design/colors";

/*
 * Modal shell: dark overlay, centered bordered content, Esc-to-close,
 * click-outside-to-close, focus trap while open.
 *
 * Accessibility (TASKS 2.2):
 *   - role="dialog" + aria-modal="true" on the content container.
 *   - aria-labelledby points at the caller's heading — pass the DOM id via
 *     `labelledBy` and put that id on your heading inside children.
 *   - Focus moves into the modal on mount, returns to the previously-focused
 *     element on unmount, and Tab/Shift+Tab cycles within the modal.
 *
 * Inline styles retained per PORT_PLAN §16 ("first pass matches prototype;
 * migrate to Tailwind utilities progressively").
 */

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

export function ModalShell({
  children,
  onClose,
  wide,
  labelledBy,
}: {
  children?: ReactNode;
  onClose: () => void;
  wide?: boolean;
  labelledBy?: string;
}) {
  const contentRef = useRef<HTMLDivElement | null>(null);

  // Latest-ref pattern: Esc handler always calls the current onClose without
  // re-registering the effect. Previously we had `[onClose]` as the dep array,
  // which tore down + re-ran the effect every time a caller passed an inline
  // arrow (e.g. TodayView's `onClose={() => setSkipModalHabit(null)}`).
  // Each re-run re-captured `previouslyFocused` from the modal interior,
  // breaking return-focus-to-trigger on unmount.
  //
  // The sync assignment has to run in an effect (not during render) per the
  // `react-hooks/refs` rule — writing a ref during render risks tearing when
  // React reuses state across suspended renders.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const root = contentRef.current;
    if (!root) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const focusables = root.querySelectorAll<HTMLElement>(FOCUSABLE);
    (focusables[0] ?? root).focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = root.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    root.addEventListener("keydown", onKey);
    return () => {
      root.removeEventListener("keydown", onKey);
      previouslyFocused?.focus();
    };
  }, []);

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(6,5,4,0.85)",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "48px 24px",
        overflowY: "auto",
        zIndex: 100,
        backdropFilter: "blur(2px)",
      }}
    >
      <div
        ref={contentRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="fade-in"
        style={{
          background: colors.bg,
          border: `1px solid ${colors.rule}`,
          maxWidth: wide ? 640 : 480,
          width: "100%",
          padding: 40,
          color: colors.text,
          marginBottom: 48,
          outline: "none",
        }}
      >
        {children}
      </div>
    </div>
  );
}
