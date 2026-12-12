"use client";

import { VoiceInput } from "@/components/VoiceInput";
import { colors } from "@/lib/design/colors";

/*
 * Shared prompt-row used by both ReviewModal + WeeklyReviewModal.
 * Label + serif italic textarea + voice-append affordance. Voice
 * appends to the current value with a leading space when needed,
 * matching the OnboardingConversation pattern from Phase 5.
 */

interface ReviewPromptProps {
  label: string;
  value: string;
  onChange: (next: string) => void;
  autoFocus?: boolean;
}

export function ReviewPrompt({ label, value, onChange, autoFocus }: ReviewPromptProps) {
  const appendVoice = (text: string) => {
    const sep = value && !value.endsWith(" ") && !value.endsWith("\n") ? " " : "";
    onChange(value + sep + text);
  };

  return (
    <div style={{ marginTop: 28 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 10,
          gap: 12,
        }}
      >
        <div className="mono-label" style={{ color: colors.textFaint }}>
          {label}
        </div>
        <VoiceInput onAppend={appendVoice} />
      </div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        autoFocus={autoFocus}
        aria-label={label}
        className="serif"
        style={{
          width: "100%",
          background: "transparent",
          border: `1px solid ${colors.rule}`,
          color: colors.text,
          padding: 14,
          fontSize: 15,
          fontStyle: "italic",
          resize: "vertical",
          lineHeight: 1.6,
          outline: "none",
        }}
      />
    </div>
  );
}
