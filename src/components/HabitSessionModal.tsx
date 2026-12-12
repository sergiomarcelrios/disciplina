"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { LabeledTextarea, ModalBtn, ModalShell } from "@/components/primitives";
import { useCountdown } from "@/hooks/useCountdown";
import { useSessionPlan } from "@/hooks/useSessionPlan";
import { useToggleHabit } from "@/hooks/useToggleHabit";
import { habitPrepPractices } from "@/lib/constants/focus";
import { colors } from "@/lib/design/colors";
import { fmtDuration, fmtTime } from "@/lib/helpers/dates";
import type { HabitDto } from "@/lib/schemas/api-today";

/*
 * Session modal (task 4.12) — the core "begin a practice session" surface.
 * Composes the streaming session-plan endpoint, an in-modal session
 * timer, the "Why you're here" reminder, and the habit toggle action
 * for completion.
 *
 * Lifecycle:
 *   - Opens with `habit.sessionPlan` if cached; otherwise auto-streams
 *     a fresh plan from POST /api/claude/session-plan via useSessionPlan.
 *   - User can edit the cached plan inline OR submit a "new context"
 *     paragraph that triggers a revise stream.
 *   - "Start session" begins a countdown of habit.durationMinutes
 *     (defaults to 20 minutes when no duration set).
 *   - "Mark complete" toggles the habit's log via useToggleHabit and
 *     closes the modal.
 *
 * "Arrive first" rows (task 7.6) navigate to the full-page FocusRunner
 * with a `returnTo=habit:<id>` query param. On runner exit the user
 * lands back on Today with `?openHabit=<id>`, which Today reads to
 * auto-reopen this habit's session modal.
 */

interface HabitSessionModalProps {
  habit: HabitDto;
  onClose: () => void;
}

const DEFAULT_DURATION_MIN = 20;

function fmtSeconds(total: number): string {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function HabitSessionModal({ habit, onClose }: HabitSessionModalProps) {
  const titleId = useId();
  const router = useRouter();
  const sessionPlan = useSessionPlan(habit);
  const durationSec = (habit.durationMinutes ?? DEFAULT_DURATION_MIN) * 60;
  const timer = useCountdown(durationSec);
  const toggle = useToggleHabit();

  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(sessionPlan.plan);
  const [updatingContext, setUpdatingContext] = useState(false);
  const [newContext, setNewContext] = useState("");

  // Auto-trigger generate on mount when no cached plan. Strict-Mode
  // double-invocation guard via ref: only fire once even if the effect
  // re-runs in dev.
  const triggeredRef = useRef(false);
  useEffect(() => {
    if (triggeredRef.current) return;
    if (!habit.sessionPlan || habit.sessionPlan.trim() === "") {
      triggeredRef.current = true;
      sessionPlan.generate("generate");
    }
  }, [habit.sessionPlan, sessionPlan]);

  function handleEditOpen() {
    setEditDraft(sessionPlan.plan);
    setEditing(true);
  }

  function handleEditSave() {
    sessionPlan.setPlan(editDraft);
    setEditing(false);
    // Server-side persistence happens on the next stream completion;
    // for an inline edit we'd need a separate endpoint to PATCH the
    // plan directly. Phase 4 leaves that as a UX limitation — future
    // pass adds POST /api/habits/[id]/session-plan as a manual update.
    // Documented in PROGRESS.md Session B notes.
  }

  function handleReviseSubmit() {
    if (!newContext.trim()) return;
    sessionPlan.generate("revise", newContext.trim());
    setNewContext("");
    setUpdatingContext(false);
  }

  async function handleMarkComplete() {
    await toggle.mutateAsync({ habitId: habit.id });
    onClose();
  }

  return (
    <ModalShell onClose={onClose} wide labelledBy={titleId}>
      <div className="fade-in">
        {/* Header */}
        <div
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
              Session
            </div>
            <h2
              id={titleId}
              className="serif"
              style={{
                fontSize: 28,
                fontWeight: 300,
                margin: 0,
                letterSpacing: "-0.01em",
                lineHeight: 1.2,
              }}
            >
              {habit.name}
            </h2>
          </div>
          {(habit.scheduledTime || habit.durationMinutes) && (
            <div style={{ textAlign: "right", minWidth: 110 }}>
              {habit.scheduledTime && (
                <div
                  className="serif"
                  style={{
                    fontSize: 20,
                    color: colors.text,
                    fontWeight: 300,
                    letterSpacing: "-0.01em",
                  }}
                >
                  {fmtTime(habit.scheduledTime)}
                </div>
              )}
              {habit.durationMinutes && (
                <div className="mono-label" style={{ color: colors.textFaint, marginTop: 4 }}>
                  {fmtDuration(habit.durationMinutes)}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Why you're here */}
        {habit.why && (
          <div
            style={{
              marginTop: 28,
              paddingTop: 20,
              borderTop: `1px solid ${colors.rule}`,
            }}
          >
            <div className="mono-label" style={{ color: colors.accentMuted, marginBottom: 10 }}>
              Why you&rsquo;re here
            </div>
            <blockquote
              style={{
                margin: 0,
                padding: 0,
                borderLeft: `1px solid ${colors.accent}`,
                paddingLeft: 18,
              }}
            >
              <div
                className="serif"
                style={{
                  fontSize: 16,
                  color: colors.text,
                  fontStyle: "italic",
                  lineHeight: 1.6,
                  whiteSpace: "pre-wrap",
                }}
              >
                {habit.why}
              </div>
            </blockquote>
          </div>
        )}

        {/* The plan */}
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
              marginBottom: 10,
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <div className="mono-label" style={{ color: colors.accent }}>
              The plan
            </div>
            {sessionPlan.status !== "streaming" &&
              !editing &&
              !updatingContext &&
              sessionPlan.plan && (
                <div style={{ display: "flex", gap: 14 }}>
                  <button
                    type="button"
                    onClick={handleEditOpen}
                    className="mono-label"
                    style={{
                      background: "none",
                      border: "none",
                      color: colors.textFaint,
                      cursor: "pointer",
                      padding: 0,
                      textDecoration: "underline",
                      textUnderlineOffset: 3,
                    }}
                  >
                    edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setUpdatingContext(true)}
                    className="mono-label"
                    style={{
                      background: "none",
                      border: "none",
                      color: colors.accentMuted,
                      cursor: "pointer",
                      padding: 0,
                      textDecoration: "underline",
                      textUnderlineOffset: 3,
                    }}
                  >
                    update with new context
                  </button>
                </div>
              )}
          </div>

          {sessionPlan.status === "streaming" && (
            <div
              className="serif"
              aria-busy="true"
              aria-live="polite"
              style={{
                fontSize: 16,
                color: colors.text,
                fontStyle: "italic",
                lineHeight: 1.6,
                whiteSpace: "pre-wrap",
                minHeight: 60,
              }}
            >
              {sessionPlan.plan || (
                <span style={{ color: colors.textFaint }}>writing the plan…</span>
              )}
            </div>
          )}

          {sessionPlan.status === "error" && (
            <div
              className="serif"
              style={{
                fontSize: 14,
                fontStyle: "italic",
                color: colors.danger,
                marginTop: 8,
              }}
            >
              {sessionPlan.error ?? "Could not generate a plan."}{" "}
              <button
                type="button"
                onClick={() => sessionPlan.generate("generate")}
                className="mono-label"
                style={{
                  background: "none",
                  border: "none",
                  color: colors.accent,
                  cursor: "pointer",
                  padding: 0,
                  textDecoration: "underline",
                  marginLeft: 8,
                }}
              >
                try again
              </button>
            </div>
          )}

          {(sessionPlan.status === "done" || (sessionPlan.status === "idle" && sessionPlan.plan)) &&
            !editing &&
            !updatingContext && (
              <div
                className="serif"
                style={{
                  fontSize: 16,
                  color: colors.text,
                  fontStyle: "italic",
                  lineHeight: 1.6,
                  whiteSpace: "pre-wrap",
                }}
              >
                {sessionPlan.plan}
              </div>
            )}

          {editing && (
            <div style={{ marginTop: 8 }}>
              <LabeledTextarea
                label="Edit plan"
                value={editDraft}
                onChange={setEditDraft}
                rows={4}
              />
              <div style={{ display: "flex", gap: 12, marginTop: 8, justifyContent: "flex-end" }}>
                <ModalBtn onClick={() => setEditing(false)} subdued>
                  Cancel
                </ModalBtn>
                <ModalBtn onClick={handleEditSave} primary>
                  Save edit
                </ModalBtn>
              </div>
            </div>
          )}

          {updatingContext && (
            <div style={{ marginTop: 8 }}>
              <LabeledTextarea
                label="Add context for today"
                value={newContext}
                onChange={setNewContext}
                rows={3}
                placeholder="e.g. slept badly — keep volume low"
              />
              <div style={{ display: "flex", gap: 12, marginTop: 8, justifyContent: "flex-end" }}>
                <ModalBtn
                  onClick={() => {
                    setUpdatingContext(false);
                    setNewContext("");
                  }}
                  subdued
                >
                  Cancel
                </ModalBtn>
                <ModalBtn onClick={handleReviseSubmit} primary disabled={!newContext.trim()}>
                  Revise plan →
                </ModalBtn>
              </div>
            </div>
          )}
        </div>

        {/* Arrive first — routes to the focus runner (task 7.6) */}
        <div
          style={{
            marginTop: 28,
            paddingTop: 20,
            borderTop: `1px solid ${colors.rule}`,
          }}
        >
          <div className="mono-label" style={{ color: colors.accentMuted, marginBottom: 10 }}>
            Arrive first
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {habitPrepPractices().map((practice) => (
              <button
                key={practice.id}
                type="button"
                onClick={() =>
                  router.push(
                    `/focus/${practice.id}/run?returnTo=${encodeURIComponent(`habit:${habit.id}`)}`,
                  )
                }
                className="serif"
                style={{
                  background: "transparent",
                  border: `1px solid ${colors.rule}`,
                  color: colors.text,
                  padding: "10px 14px",
                  textAlign: "left",
                  cursor: "pointer",
                  fontSize: 14,
                  fontStyle: "italic",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  gap: 12,
                }}
              >
                <span>{practice.name} →</span>
                <span
                  className="mono-label"
                  style={{ color: colors.textFaint, fontStyle: "normal" }}
                >
                  {practice.durationLabel}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Timer + footer */}
        <div
          style={{
            marginTop: 28,
            paddingTop: 20,
            borderTop: `1px solid ${colors.rule}`,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              className="serif"
              aria-label="Time remaining"
              style={{
                fontSize: 32,
                fontWeight: 300,
                color: timer.complete ? colors.accent : colors.text,
                letterSpacing: "-0.01em",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {fmtSeconds(timer.secondsLeft)}
            </div>
            {!timer.running && !timer.complete && (
              <ModalBtn onClick={timer.start} subdued>
                Start session
              </ModalBtn>
            )}
            {timer.running && (
              <ModalBtn onClick={timer.pause} subdued>
                Pause
              </ModalBtn>
            )}
            {(timer.complete || timer.secondsLeft < durationSec) && !timer.running && (
              <button
                type="button"
                onClick={() => timer.reset()}
                className="mono-label"
                style={{
                  background: "none",
                  border: "none",
                  color: colors.textFaint,
                  cursor: "pointer",
                  padding: 0,
                  textDecoration: "underline",
                  textUnderlineOffset: 3,
                }}
              >
                reset
              </button>
            )}
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            <ModalBtn onClick={onClose} subdued>
              Close
            </ModalBtn>
            <ModalBtn onClick={handleMarkComplete} primary disabled={toggle.isPending}>
              Mark complete
            </ModalBtn>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
