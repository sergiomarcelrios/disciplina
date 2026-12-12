"use client";

import { ModalBtn } from "./ModalBtn";

/*
 * Consistent footer layout for modal forms: right-aligned pair of buttons
 * with cancel on the left (subdued) and submit on the right (primary).
 *
 * Either or both handlers can be omitted — the corresponding button is
 * simply not rendered.
 */
export function FooterBtns({
  onCancel,
  cancelLabel,
  onSubmit,
  submitLabel,
  submitDisabled,
}: {
  onCancel?: () => void;
  cancelLabel?: string;
  onSubmit?: () => void;
  submitLabel?: string;
  submitDisabled?: boolean;
}) {
  return (
    <div style={{ marginTop: 32, display: "flex", gap: 16, justifyContent: "flex-end" }}>
      {onCancel && (
        <ModalBtn onClick={onCancel} subdued>
          {cancelLabel ?? "Cancel"}
        </ModalBtn>
      )}
      {onSubmit && (
        <ModalBtn onClick={onSubmit} primary disabled={submitDisabled}>
          {submitLabel}
        </ModalBtn>
      )}
    </div>
  );
}
