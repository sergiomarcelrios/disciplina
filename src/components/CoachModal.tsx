"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { FooterBtns, ModalBtn, ModalShell } from "@/components/primitives";
import { useCoachStream } from "@/hooks/useCoachStream";
import {
  COACH_LIST_QUERY_KEY,
  coachDetailQueryKey,
  useCoachConversation,
  useCoachConversations,
  useDeleteCoachConversation,
} from "@/hooks/useCoachConversations";
import { colors } from "@/lib/design/colors";
import type { HabitDto } from "@/lib/schemas/api-today";

/*
 * CoachModal (task 6.2). Persistent multi-turn conversation surface.
 *
 * Two modes resolved by the `habit` prop:
 *   - Focused: opened scoped to a habit. Shows habit-specific quick
 *     asks. The first turn creates a CoachConversation with
 *     focusHabitId set, so the AI route's buildPracticeContext call
 *     gets a habit-scoped prompt.
 *   - General: no habit context. Quick asks are broader.
 *
 * The "Past conversations" sidebar lists prior chats — clicking one
 * loads its full transcript via useCoachConversation and seeds the
 * stream hook with the existing messages. The streaming endpoint then
 * appends new turns to the SAME server-side conversation row.
 *
 * Autoscroll-to-latest fixes the prototype gap (the original modal
 * didn't autoscroll, so streaming responses scrolled off-screen on
 * mobile). useEffect on `messages.length` + a guarded
 * scrollIntoView call (jsdom doesn't implement it).
 */

const FOCUSED_QUICK_ASKS = [
  "I keep skipping this — what's wrong?",
  "How do I make it easier?",
  "I'm losing motivation.",
  "What would the best version of me do?",
] as const;

const GENERAL_QUICK_ASKS = [
  "What pattern should I pay attention to?",
  "What's most worth fixing right now?",
  "What would the best version of me do differently?",
  "What habits should I add? What should I pause?",
] as const;

interface CoachModalProps {
  /** When provided, conversation is scoped to this habit (focusHabitId). */
  habit?: HabitDto;
  onClose: () => void;
  /** Optional id of an existing conversation to reopen. */
  initialConversationId?: string;
}

export function CoachModal({ habit, onClose, initialConversationId }: CoachModalProps) {
  const titleId = useId();
  const qc = useQueryClient();

  const [activeId, setActiveId] = useState<string | undefined>(initialConversationId);
  const [showSidebar, setShowSidebar] = useState(false);
  const [draft, setDraft] = useState("");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const conversations = useCoachConversations();
  const detail = useCoachConversation(activeId);
  const deleteConversation = useDeleteCoachConversation();

  // Stream hook is keyed by activeId via the seed messages — when the
  // user picks a different conversation, useCoachConversation refetches
  // the new detail, then we re-seed via this effect-replacement.
  const seedMessages = detail.data?.data.conversation.messages;
  const stream = useCoachStream({
    conversationId: activeId,
    habitId: habit?.id,
    seedMessages,
    onTurnComplete: (id) => {
      qc.invalidateQueries({ queryKey: COACH_LIST_QUERY_KEY });
      qc.invalidateQueries({ queryKey: coachDetailQueryKey(id) });
      // For new conversations, capture the server-resolved id so the
      // sidebar's "current" state matches and follow-up turns reuse it.
      if (!activeId) setActiveId(id);
    },
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
  }, [stream.messages, stream.status]);

  const isFocused = !!habit;
  const quickAsks = useMemo(
    () => (isFocused ? FOCUSED_QUICK_ASKS : GENERAL_QUICK_ASKS),
    [isFocused],
  );
  const titleText = isFocused ? habit.name : "The coach";
  const subtitle = isFocused
    ? "A second mind reading the practice context for this habit."
    : "A second mind that has read everything about your practice.";

  const send = (text: string) => {
    if (!text.trim() || stream.status === "sending") return;
    void stream.send(text);
    setDraft("");
  };

  const startNewConversation = () => {
    setActiveId(undefined);
    stream.reset();
    setShowSidebar(false);
  };

  const openConversation = (id: string) => {
    setActiveId(id);
    setShowSidebar(false);
    // The seedMessages effect will reseed once detail loads.
  };

  const removeConversation = async (id: string) => {
    await deleteConversation.mutateAsync({ id });
    if (activeId === id) startNewConversation();
  };

  return (
    <ModalShell onClose={onClose} wide labelledBy={titleId}>
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div>
          <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
            Coach
          </div>
          <h2
            id={titleId}
            className="serif"
            style={{
              fontSize: 24,
              fontWeight: 400,
              margin: 0,
              fontStyle: isFocused ? "italic" : "normal",
              color: colors.text,
            }}
          >
            {titleText}
          </h2>
          <div
            className="serif"
            style={{
              fontSize: 13,
              fontStyle: "italic",
              color: colors.textMuted,
              marginTop: 8,
              lineHeight: 1.5,
            }}
          >
            {subtitle}
          </div>
        </div>
        <button
          onClick={() => setShowSidebar((v) => !v)}
          type="button"
          aria-pressed={showSidebar}
          aria-label={showSidebar ? "Hide past conversations" : "Show past conversations"}
          className="mono-label"
          style={{
            background: "transparent",
            border: `1px solid ${colors.rule}`,
            color: colors.textMuted,
            padding: "8px 14px",
            cursor: "pointer",
          }}
        >
          {showSidebar ? "Hide past" : "Past chats"}
        </button>
      </header>

      {showSidebar && (
        <ConversationSidebar
          loading={conversations.isPending}
          items={conversations.data?.data.conversations ?? []}
          activeId={activeId}
          onPick={openConversation}
          onNew={startNewConversation}
          onDelete={removeConversation}
        />
      )}

      {detail.isPending && activeId && (
        <p
          className="serif"
          role="status"
          aria-live="polite"
          style={{
            marginTop: 28,
            fontStyle: "italic",
            color: colors.textFaint,
            fontSize: 14,
          }}
        >
          loading conversation…
        </p>
      )}

      {stream.messages.length === 0 && !stream.status.startsWith("send") && (
        <div style={{ marginTop: 28 }}>
          <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 12 }}>
            Quick asks
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {quickAsks.map((q) => (
              <button
                key={q}
                onClick={() => send(q)}
                className="serif"
                style={{
                  background: "transparent",
                  border: `1px solid ${colors.rule}`,
                  color: colors.text,
                  padding: "12px 16px",
                  cursor: "pointer",
                  textAlign: "left",
                  fontSize: 15,
                  fontStyle: "italic",
                  transition: "border-color 0.15s",
                }}
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      )}

      {stream.messages.length > 0 && (
        <div style={{ marginTop: 28 }}>
          {stream.messages.map((m) => (
            <MessageBlock key={m.id} role={m.role} content={m.content} />
          ))}
          {stream.status === "sending" &&
            stream.messages[stream.messages.length - 1]?.content === "" && <ListeningPlaceholder />}
          <div ref={bottomRef} />
        </div>
      )}

      {stream.error && (
        <div className="mono-label" style={{ color: colors.danger, marginTop: 16 }}>
          {stream.error}
        </div>
      )}

      <div style={{ marginTop: 28 }}>
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              send(draft);
            }
          }}
          placeholder={stream.messages.length === 0 ? "Or ask your own…" : "Follow up…"}
          rows={3}
          aria-label="Your message"
          className="serif"
          disabled={stream.status === "sending"}
          style={{
            width: "100%",
            background: "transparent",
            border: `1px solid ${colors.rule}`,
            color: colors.text,
            padding: 14,
            fontSize: 15,
            fontStyle: "italic",
            resize: "vertical",
            opacity: stream.status === "sending" ? 0.6 : 1,
            outline: "none",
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
          <div className="mono-label" style={{ color: colors.textFaint }}>
            ⌘ + enter to send
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            {stream.messages.length > 0 && (
              <ModalBtn onClick={startNewConversation} subdued>
                New chat
              </ModalBtn>
            )}
            <ModalBtn
              onClick={() => send(draft)}
              disabled={!draft.trim() || stream.status === "sending"}
              primary
            >
              Ask →
            </ModalBtn>
          </div>
        </div>
      </div>

      <FooterBtns onCancel={onClose} cancelLabel="Close" />
    </ModalShell>
  );
}

function MessageBlock({ role, content }: { role: "user" | "assistant"; content: string }) {
  if (role === "user") {
    return (
      <div style={{ marginBottom: 20 }}>
        <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 6 }}>
          You
        </div>
        <div
          className="serif"
          style={{
            fontSize: 15,
            color: colors.textMuted,
            fontStyle: "italic",
            lineHeight: 1.5,
          }}
        >
          {content}
        </div>
      </div>
    );
  }
  return (
    <div
      style={{
        padding: 20,
        borderLeft: `1px solid ${colors.accent}`,
        background: colors.surface,
        marginBottom: 20,
      }}
    >
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 8 }}>
        Coach
      </div>
      <div
        className="serif"
        style={{
          fontSize: 16,
          color: colors.text,
          lineHeight: 1.7,
          whiteSpace: "pre-wrap",
        }}
      >
        {content || <span style={{ color: colors.textFaint, fontStyle: "italic" }}>thinking…</span>}
      </div>
    </div>
  );
}

function ListeningPlaceholder() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      style={{
        padding: 20,
        borderLeft: `1px solid ${colors.ruleLight}`,
        background: colors.surface,
        marginBottom: 20,
      }}
    >
      <div className="serif" style={{ fontSize: 15, fontStyle: "italic", color: colors.textMuted }}>
        the coach is thinking…
      </div>
    </div>
  );
}

interface ConversationSidebarProps {
  loading: boolean;
  items: Array<{
    id: string;
    title: string | null;
    createdAt: string;
    lastMessageAt: string;
    focusHabit: { id: string; name: string } | null;
  }>;
  activeId: string | undefined;
  onPick: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
}

function ConversationSidebar({
  loading,
  items,
  activeId,
  onPick,
  onNew,
  onDelete,
}: ConversationSidebarProps) {
  return (
    <div
      style={{
        marginTop: 28,
        paddingTop: 20,
        borderTop: `1px solid ${colors.rule}`,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          marginBottom: 12,
        }}
      >
        <div className="mono-label" style={{ color: colors.textFaint }}>
          Past conversations
        </div>
        <button
          onClick={onNew}
          type="button"
          className="mono-label"
          style={{
            background: "transparent",
            border: "none",
            color: colors.accent,
            cursor: "pointer",
            padding: 0,
          }}
        >
          + new
        </button>
      </div>
      {loading && (
        <div
          className="serif"
          role="status"
          aria-live="polite"
          style={{ fontStyle: "italic", color: colors.textFaint, fontSize: 13 }}
        >
          loading…
        </div>
      )}
      {!loading && items.length === 0 && (
        <div
          className="serif"
          style={{ fontStyle: "italic", color: colors.textFaint, fontSize: 13 }}
        >
          no past conversations yet
        </div>
      )}
      {items.map((c) => {
        const active = c.id === activeId;
        const label =
          c.title ??
          (c.focusHabit ? c.focusHabit.name : new Date(c.createdAt).toLocaleDateString());
        return (
          <div
            key={c.id}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "8px 0",
              borderBottom: `1px solid ${colors.rule}`,
              gap: 12,
            }}
          >
            <button
              onClick={() => onPick(c.id)}
              type="button"
              className="serif"
              style={{
                background: "none",
                border: "none",
                color: active ? colors.accent : colors.text,
                cursor: "pointer",
                fontSize: 14,
                textAlign: "left",
                padding: 0,
                flex: 1,
                fontStyle: c.focusHabit ? "italic" : "normal",
              }}
            >
              {label}
            </button>
            <button
              onClick={() => onDelete(c.id)}
              type="button"
              aria-label={`Delete conversation ${label}`}
              className="mono-label"
              style={{
                background: "none",
                border: "none",
                color: colors.textFaint,
                cursor: "pointer",
                padding: "2px 6px",
                fontSize: 14,
              }}
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
