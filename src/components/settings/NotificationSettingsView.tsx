"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";

import { colors } from "@/lib/design/colors";
import { usePushSubscribe } from "@/hooks/usePushSubscribe";
import type { ApiEnvelope } from "@/lib/api/envelope";
import type { NotificationPreferencesDto } from "@/app/api/notifications/preferences/route";
import type { HabitDto } from "@/lib/schemas/api-today";

/*
 * Notification settings view (task 8.9).
 *
 * Four controls:
 *   1. Global toggle — enables/disables push delivery entirely.
 *      Also the gate for asking for browser permission on first run.
 *   2. Quiet hours start / end — HH:MM 24h in user tz. Empty strings
 *      clear. Wrapping (22:00 → 07:00) handled server-side.
 *   3. Per-habit opt-out — a checkbox list of all habits the user has.
 *   4. Subscribe / unsubscribe from this browser — calls the
 *      usePushSubscribe hook. Non-subscribed users still see the rest
 *      of the controls (they affect delivery if they subscribe later).
 *
 * No auto-save — an explicit Save button commits the whole form. This
 * matches the "thoughtful settings, not a toggle sprint" feel of the
 * rest of the app.
 */

const NotificationPreaskModal = dynamic(
  () => import("@/components/NotificationPreaskModal").then((m) => m.NotificationPreaskModal),
  { ssr: false },
);

interface NotificationSettingsProps {
  initialPreferences: NotificationPreferencesDto;
  habits: readonly HabitDto[];
}

interface FormState {
  enabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  perHabitOptOut: Set<string>;
}

export function NotificationSettingsView({
  initialPreferences,
  habits,
}: NotificationSettingsProps) {
  const qc = useQueryClient();
  const prefsQuery = useQuery<ApiEnvelope<{ preferences: NotificationPreferencesDto }>>({
    queryKey: ["notification-preferences"],
    queryFn: async () => {
      const res = await fetch("/api/notifications/preferences");
      if (!res.ok) throw new Error(`GET preferences failed (${res.status})`);
      return res.json();
    },
    initialData: {
      generatedAt: new Date().toISOString(),
      todayKey: "",
      weekKey: "",
      timezone: "",
      data: { preferences: initialPreferences },
    },
  });
  const current = prefsQuery.data?.data.preferences ?? initialPreferences;

  const [form, setForm] = useState<FormState>(() => ({
    enabled: current.enabled,
    quietHoursStart: current.quietHoursStart ?? "",
    quietHoursEnd: current.quietHoursEnd ?? "",
    perHabitOptOut: new Set(current.perHabitOptOut),
  }));
  const [preaskOpen, setPreaskOpen] = useState(false);

  const push = usePushSubscribe();

  const savePrefs = useMutation({
    mutationFn: async (values: FormState) => {
      const res = await fetch("/api/notifications/preferences", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          enabled: values.enabled,
          quietHoursStart: values.quietHoursStart,
          quietHoursEnd: values.quietHoursEnd,
          perHabitOptOut: Array.from(values.perHabitOptOut),
        }),
      });
      if (!res.ok) throw new Error(`save failed (${res.status})`);
      return res.json();
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["notification-preferences"] });
    },
  });

  const dirty = useMemo(() => {
    const sameOptOut =
      form.perHabitOptOut.size === current.perHabitOptOut.length &&
      current.perHabitOptOut.every((id) => form.perHabitOptOut.has(id));
    return (
      form.enabled !== current.enabled ||
      form.quietHoursStart !== (current.quietHoursStart ?? "") ||
      form.quietHoursEnd !== (current.quietHoursEnd ?? "") ||
      !sameOptOut
    );
  }, [form, current]);

  return (
    <section className="mx-auto max-w-2xl py-12">
      <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 4 }}>
        Settings
      </div>
      <h2
        className="serif"
        style={{
          fontSize: 28,
          fontWeight: 300,
          margin: "0 0 32px",
          letterSpacing: "-0.01em",
        }}
      >
        Notifications
      </h2>

      {/* Global + subscription */}
      <section
        style={{
          padding: "20px 0",
          borderTop: `1px solid ${colors.rule}`,
          borderBottom: `1px solid ${colors.rule}`,
        }}
      >
        <label
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 24,
            cursor: "pointer",
          }}
        >
          <div>
            <div className="mono-label" style={{ color: colors.accent, marginBottom: 4 }}>
              Enabled
            </div>
            <div
              className="serif"
              style={{
                fontStyle: "italic",
                fontSize: 14,
                color: colors.textMuted,
                lineHeight: 1.5,
              }}
            >
              Turn off to pause every reminder. Individual schedules stay intact.
            </div>
          </div>
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
            style={{ width: 20, height: 20, cursor: "pointer" }}
          />
        </label>
        <div style={{ marginTop: 20 }}>
          <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 8 }}>
            This browser
          </div>
          <div
            className="serif"
            style={{
              fontStyle: "italic",
              fontSize: 14,
              color: colors.textMuted,
              marginBottom: 12,
              lineHeight: 1.5,
            }}
          >
            Permission: {push.permission}
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <button
              onClick={() => setPreaskOpen(true)}
              type="button"
              className="mono-label"
              style={{
                background: "transparent",
                border: `1px solid ${colors.accent}`,
                color: colors.accent,
                padding: "10px 18px",
                cursor: "pointer",
              }}
            >
              Subscribe this browser
            </button>
            <button
              onClick={() => void push.unsubscribe()}
              type="button"
              className="mono-label"
              style={{
                background: "transparent",
                border: `1px solid ${colors.rule}`,
                color: colors.textMuted,
                padding: "10px 18px",
                cursor: "pointer",
              }}
            >
              Unsubscribe
            </button>
          </div>
        </div>
      </section>

      {/* Quiet hours */}
      <section style={{ padding: "20px 0", borderBottom: `1px solid ${colors.rule}` }}>
        <div className="mono-label" style={{ color: colors.accent, marginBottom: 4 }}>
          Quiet hours
        </div>
        <div
          className="serif"
          style={{
            fontStyle: "italic",
            fontSize: 14,
            color: colors.textMuted,
            marginBottom: 12,
            lineHeight: 1.5,
          }}
        >
          No pushes delivered between these times (your tz). Leave both blank to disable.
        </div>
        <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span className="mono-label" style={{ color: colors.textFaint }}>
              Start
            </span>
            <input
              type="time"
              value={form.quietHoursStart}
              onChange={(e) => setForm((f) => ({ ...f, quietHoursStart: e.target.value }))}
              style={{
                background: colors.surface,
                border: `1px solid ${colors.rule}`,
                color: colors.text,
                padding: "8px 10px",
              }}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span className="mono-label" style={{ color: colors.textFaint }}>
              End
            </span>
            <input
              type="time"
              value={form.quietHoursEnd}
              onChange={(e) => setForm((f) => ({ ...f, quietHoursEnd: e.target.value }))}
              style={{
                background: colors.surface,
                border: `1px solid ${colors.rule}`,
                color: colors.text,
                padding: "8px 10px",
              }}
            />
          </label>
        </div>
      </section>

      {/* Per-habit opt-out */}
      {habits.length > 0 && (
        <section style={{ padding: "20px 0", borderBottom: `1px solid ${colors.rule}` }}>
          <div className="mono-label" style={{ color: colors.accent, marginBottom: 4 }}>
            Per-habit opt-out
          </div>
          <div
            className="serif"
            style={{
              fontStyle: "italic",
              fontSize: 14,
              color: colors.textMuted,
              marginBottom: 12,
              lineHeight: 1.5,
            }}
          >
            Uncheck any habit you want to stop getting reminders for. Its schedule stays — just the
            push silence.
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {habits.map((habit) => {
              const optedOut = form.perHabitOptOut.has(habit.id);
              return (
                <label
                  key={habit.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={!optedOut}
                    onChange={(e) => {
                      setForm((f) => {
                        const next = new Set(f.perHabitOptOut);
                        if (e.target.checked) next.delete(habit.id);
                        else next.add(habit.id);
                        return { ...f, perHabitOptOut: next };
                      });
                    }}
                    style={{ width: 16, height: 16, cursor: "pointer" }}
                  />
                  <span
                    className="serif"
                    style={{
                      fontSize: 15,
                      color: optedOut ? colors.textFaint : colors.text,
                      fontStyle: optedOut ? "italic" : "normal",
                    }}
                  >
                    {habit.name}
                  </span>
                </label>
              );
            })}
          </div>
        </section>
      )}

      {/* Save */}
      <div
        style={{
          marginTop: 32,
          display: "flex",
          gap: 12,
          justifyContent: "flex-end",
          alignItems: "center",
        }}
      >
        {savePrefs.isError && (
          <span
            className="serif"
            style={{ fontStyle: "italic", fontSize: 13, color: colors.danger }}
          >
            Save failed.
          </span>
        )}
        <button
          onClick={() => savePrefs.mutate(form)}
          disabled={!dirty || savePrefs.isPending}
          type="button"
          className="mono-label"
          style={{
            background: "transparent",
            border: `1px solid ${dirty ? colors.accent : colors.rule}`,
            color: dirty ? colors.accent : colors.textMuted,
            padding: "10px 20px",
            cursor: dirty && !savePrefs.isPending ? "pointer" : "default",
          }}
        >
          {savePrefs.isPending ? "Saving…" : "Save"}
        </button>
      </div>

      {preaskOpen && (
        <NotificationPreaskModal
          onEnabled={() => setPreaskOpen(false)}
          onDefer={() => setPreaskOpen(false)}
        />
      )}
    </section>
  );
}
