"use client";

import { useEffect, useRef, useState } from "react";

import { ModalBtn } from "@/components/primitives";
import { VoiceInput } from "@/components/VoiceInput";
import { colors } from "@/lib/design/colors";
import { ONBOARDING_USER_TURN_CAP, type OnboardingMessage } from "@/lib/schemas/onboarding";

/*
 * Step 2 of the onboarding flow (task 5.11). Renders the running
 * transcript, a textarea (with voice + Cmd+Enter to send), and the
 * wrap-up affordance.
 *
 * Wrap-up rules from the TASKS spec:
 *   - At < 3 user turns: input enabled, wrap-up hidden.
 *   - At ≥ 3 user turns: wrap-up appears as a subdued button next to send.
 *   - At = ONBOARDING_USER_TURN_CAP user turns: input + send disabled,
 *     wrap-up promoted to primary so the user has only one path forward.
 *
 * Autoscroll to bottom on every conversation change so the latest
 * exchange is always in view.
 */

const MIN_USER_TURNS_TO_WRAP = 3;

interface OnboardingConversationProps {
  conversation: OnboardingMessage[];
  /** True while the SSE stream is active (assistant is replying). */
  asking: boolean;
  error: string | null;
  onSend: (text: string) => void;
  onWrapUp: () => void;
  onStartOver: () => void;
}

export function OnboardingConversation({
  conversation,
  asking,
  error,
  onSend,
  onWrapUp,
  onStartOver,
}: OnboardingConversationProps) {
  const [draft, setDraft] = useState("");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // Guard scrollIntoView: jsdom (test env) doesn't implement it; some
    // Element subclasses in older browsers don't either. Browsers we
    // ship to do — this is just a defensive null check.
    bottomRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
  }, [conversation, asking]);

  const userTurns = conversation.filter((m) => m.role === "user").length;
  const canWrapUp = userTurns >= MIN_USER_TURNS_TO_WRAP;
  const atCap = userTurns >= ONBOARDING_USER_TURN_CAP;

  const send = () => {
    const t = draft.trim();
    if (!t || asking || atCap) return;
    onSend(t);
    setDraft("");
  };

  const appendVoice = (t: string) => {
    setDraft((d) => (d && !d.endsWith(" ") && !d.endsWith("\n") ? d + " " : d) + t);
  };

  return (
    <div className="fade-in">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          marginBottom: 28,
        }}
      >
        <div className="mono-label" style={{ color: colors.accent }}>
          Conversation
        </div>
        <button
          onClick={onStartOver}
          type="button"
          className="mono-label"
          style={{
            background: "none",
            border: "none",
            color: colors.textFaint,
            cursor: "pointer",
            padding: 0,
            textDecoration: "underline",
            textDecorationColor: colors.ruleLight,
            textUnderlineOffset: 3,
          }}
        >
          start over
        </button>
      </div>

      <div>
        {conversation.map((m, i) => (
          <Message key={i} message={m} />
        ))}
        {asking && conversation[conversation.length - 1]?.role !== "assistant" && (
          <ListeningPlaceholder />
        )}
        {error && (
          <div style={{ marginBottom: 28 }}>
            <div className="mono-label" style={{ color: colors.danger, marginBottom: 8 }}>
              Something went wrong
            </div>
            <div
              className="serif"
              style={{ fontStyle: "italic", fontSize: 14, color: colors.textMuted }}
            >
              {error}
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div
        style={{
          position: "sticky",
          bottom: 0,
          background: colors.bg,
          paddingTop: 20,
          marginTop: 16,
          borderTop: `1px solid ${colors.rule}`,
        }}
      >
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={atCap ? "(turn limit reached — wrap up below)" : "your answer…"}
          rows={3}
          aria-label="Your message"
          className="serif"
          disabled={asking || atCap}
          style={{
            width: "100%",
            background: "transparent",
            border: `1px solid ${colors.rule}`,
            color: colors.text,
            padding: 14,
            fontSize: 15,
            fontStyle: "italic",
            resize: "vertical",
            lineHeight: 1.5,
            opacity: asking || atCap ? 0.6 : 1,
          }}
        />
        <div
          style={{
            marginTop: 12,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <VoiceInput onAppend={appendVoice} />
            <span className="mono-label" style={{ color: colors.textFaint }}>
              ⌘ + enter
            </span>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            {canWrapUp && (
              <ModalBtn onClick={onWrapUp} primary={atCap} subdued={!atCap}>
                Wrap up →
              </ModalBtn>
            )}
            {!atCap && (
              <ModalBtn onClick={send} disabled={!draft.trim() || asking} primary>
                Send →
              </ModalBtn>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Message({ message }: { message: OnboardingMessage }) {
  if (message.role === "assistant") {
    return (
      <div style={{ marginBottom: 28 }}>
        <div className="mono-label" style={{ color: colors.accentMuted, marginBottom: 10 }}>
          Disciplina
        </div>
        <div
          className="serif"
          style={{
            fontSize: 19,
            color: colors.text,
            fontStyle: "italic",
            lineHeight: 1.55,
            letterSpacing: "-0.01em",
          }}
        >
          {message.text || <span style={{ color: colors.textFaint }}>listening…</span>}
        </div>
      </div>
    );
  }
  return (
    <div
      style={{
        marginBottom: 28,
        paddingTop: 24,
        borderTop: `1px solid ${colors.rule}`,
      }}
    >
      <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 10 }}>
        You
      </div>
      <div
        className="serif"
        style={{
          fontSize: 16,
          color: colors.text,
          lineHeight: 1.6,
          whiteSpace: "pre-wrap",
        }}
      >
        {message.text}
      </div>
    </div>
  );
}

function ListeningPlaceholder() {
  return (
    <div style={{ marginBottom: 28 }}>
      <div className="mono-label" style={{ color: colors.accentMuted, marginBottom: 10 }}>
        Disciplina
      </div>
      <div className="serif" style={{ fontSize: 17, color: colors.textFaint, fontStyle: "italic" }}>
        listening…
      </div>
    </div>
  );
}
