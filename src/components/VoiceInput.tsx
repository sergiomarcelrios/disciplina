"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { colors } from "@/lib/design/colors";

/*
 * VoiceInput (task 5.5) — minimal Web Speech API consumer for the
 * onboarding conversation textarea.
 *
 * Critical port-time fix: the prototype set `recognition.continuous =
 * true` and then never released it on unmount. Navigating away
 * mid-recording left the mic listening forever (privacy + battery
 * leak; documented gap in the original code). This version tracks the
 * active recognizer in a ref and stops it from a useEffect cleanup,
 * so an unmount mid-recording always tears down the underlying
 * SpeechRecognition + releases the mic.
 *
 * Browser support: Chrome/Edge/Safari (Mobile + desktop) ship the
 * vendor-prefixed `webkitSpeechRecognition`; Firefox doesn't ship it
 * at all. The component returns `null` when neither global is present
 * — consumers (OnboardingConversation) get graceful absence rather
 * than a broken button.
 */

// The Web Speech API isn't in lib.dom.d.ts (still vendor-prefixed in
// most browsers as of 2026). Declaring the minimum surface we touch
// keeps us off `any` and gives autocomplete in consumers.
interface SpeechRecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResult>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

interface SpeechRecognitionWindow {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as SpeechRecognitionWindow;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

interface VoiceInputProps {
  /** Called per finalized recognition result with the transcribed text. */
  onAppend: (text: string) => void;
}

// Subscribe is a no-op — SpeechRecognition support doesn't change at
// runtime, so there's nothing to subscribe to. Defined at module scope
// so React can identity-compare it across renders.
const noopSubscribe = () => () => {};

export function VoiceInput({ onAppend }: VoiceInputProps) {
  const [recording, setRecording] = useState(false);
  // useSyncExternalStore is the SSR-safe path for snapshotting a value
  // that may differ server vs client. The server snapshot returns
  // `false` (no window → no support → no button) so initial HTML
  // matches; after hydration, the client snapshot fires and supported
  // browsers get the affordance. This avoids the
  // `react-hooks/set-state-in-effect` lint rule that fires on the
  // simpler useEffect+setState pattern.
  const supported = useSyncExternalStore(
    noopSubscribe,
    () => getSpeechRecognitionCtor() !== null,
    () => false,
  );
  const recognizerRef = useRef<SpeechRecognitionInstance | null>(null);

  // Cleanup: any active recognizer must be stopped + released on
  // unmount. Without this, the mic stays hot until the page unloads.
  useEffect(() => {
    return () => {
      if (recognizerRef.current) {
        try {
          recognizerRef.current.stop();
        } catch {
          // Some browsers throw if stop() is called when not started;
          // safe to ignore — the goal is "released" either way.
        }
        recognizerRef.current = null;
      }
    };
  }, []);

  if (!supported) return null;

  const start = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    const r = new Ctor();
    r.continuous = true;
    r.interimResults = false;
    r.lang = "en-US";
    r.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) onAppend(result[0].transcript);
      }
    };
    r.onend = () => {
      setRecording(false);
      recognizerRef.current = null;
    };
    r.onerror = () => {
      setRecording(false);
      recognizerRef.current = null;
    };
    r.start();
    recognizerRef.current = r;
    setRecording(true);
  };

  const stop = () => {
    recognizerRef.current?.stop();
  };

  return (
    <button
      onClick={recording ? stop : start}
      type="button"
      aria-pressed={recording}
      aria-label={recording ? "Stop voice input" : "Start voice input"}
      className="mono-label"
      style={{
        background: recording ? colors.danger : "transparent",
        border: `1px solid ${recording ? colors.danger : colors.rule}`,
        color: recording ? colors.bg : colors.textMuted,
        padding: "4px 12px",
        cursor: "pointer",
        fontSize: 9,
        transition: "all 0.15s",
      }}
    >
      {recording ? "● listening" : "◉ speak"}
    </button>
  );
}
