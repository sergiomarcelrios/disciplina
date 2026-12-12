"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Generating, ModalBtn } from "@/components/primitives";
import { useOnboardingCommit } from "@/hooks/useOnboardingCommit";
import { useOnboardingSynthesis } from "@/hooks/useOnboardingSynthesis";
import { useOnboardingTurn } from "@/hooks/useOnboardingTurn";
import { ONBOARDING_OPENING } from "@/lib/prompts/onboarding";
import type { SynthesizedProfile } from "@/lib/prompts/onboarding-synthesis";
import { ONBOARDING_USER_TURN_CAP, type OnboardingMessage } from "@/lib/schemas/onboarding";

import { OnboardingConversation } from "./OnboardingConversation";
import { OnboardingIntro } from "./OnboardingIntro";
import { OnboardingReview } from "./OnboardingReview";

/*
 * OnboardingFlow — five-phase client state machine for /onboarding:
 *
 *   intro        → user reads hero + chooses "Begin →" or "Skip for now"
 *   conversing   → multi-turn chat (useOnboardingTurn handles SSE)
 *   synthesizing → wrap-up clicked; awaiting onboarding-synthesis call
 *   reviewing    → user edits the synthesized profile, then commits
 *   skipping     → terminal, briefly visible while POST /api/onboarding/skip resolves
 *
 * Conversation is owned here (not in a TanStack Query cache) because it
 * changes per-keystroke-of-send + grows as SSE chunks arrive — TQ's
 * invalidate-and-refetch model is the wrong fit for streaming chat.
 *
 * `initialConversation` is the persisted snapshot the page server-loads
 * from UserProfile.conversation. If non-empty, we skip the intro and
 * resume mid-interview (refresh-resilience contract from 5.7).
 */

type Phase = "intro" | "conversing" | "synthesizing" | "reviewing" | "skipping" | "committing";

interface OnboardingFlowProps {
  initialConversation: OnboardingMessage[];
}

export function OnboardingFlow({ initialConversation }: OnboardingFlowProps) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>(
    initialConversation.length > 0 ? "conversing" : "intro",
  );
  const [conversation, setConversation] = useState<OnboardingMessage[]>(initialConversation);
  const [skipError, setSkipError] = useState<string | null>(null);
  const [synthesis, setSynthesis] = useState<SynthesizedProfile | null>(null);
  const [terminalError, setTerminalError] = useState<string | null>(null);

  const { status, error, send } = useOnboardingTurn({
    messages: conversation,
    setMessages: setConversation,
  });

  const synthesize = useOnboardingSynthesis();
  const commit = useOnboardingCommit();

  const beginConversation = () => {
    if (conversation.length === 0) {
      setConversation([{ role: "assistant", text: ONBOARDING_OPENING, ts: Date.now() }]);
    }
    setPhase("conversing");
  };

  const handleSkip = async () => {
    setPhase("skipping");
    setSkipError(null);
    try {
      const res = await fetch("/api/onboarding/skip", {
        method: "POST",
        headers: { "content-type": "application/json" },
      });
      if (!res.ok) throw new Error(`skip failed: ${res.status}`);
      router.push("/today");
    } catch (err) {
      setSkipError(err instanceof Error ? err.message : "skip failed");
      setPhase("intro");
    }
  };

  const handleStartOver = () => {
    setConversation([]);
    setSynthesis(null);
    setPhase("intro");
  };

  const handleWrapUp = async () => {
    setPhase("synthesizing");
    setTerminalError(null);
    try {
      const env = await synthesize.mutateAsync({ conversation });
      setSynthesis(env.data.profile);
      setPhase("reviewing");
    } catch (err) {
      setTerminalError(humanizeError(err));
      // Send them back to conversing so they can retry wrap-up.
      setPhase("conversing");
    }
  };

  const handleCommit = async (finalized: SynthesizedProfile) => {
    setPhase("committing");
    setTerminalError(null);
    try {
      await commit.mutateAsync(finalized);
      router.push("/today");
    } catch (err) {
      setTerminalError(humanizeError(err));
      // Keep them on the review surface so they can fix + retry.
      setPhase("reviewing");
    }
  };

  const wrapper = { maxWidth: 640, margin: "0 auto", padding: "64px 32px 96px" } as const;

  if (phase === "intro") {
    return (
      <div style={wrapper}>
        <OnboardingIntro onBegin={beginConversation} onSkip={handleSkip} />
        {skipError && (
          <p style={{ marginTop: 16, fontSize: 13, color: "#a85a3c", fontStyle: "italic" }}>
            {skipError}
          </p>
        )}
      </div>
    );
  }

  if (phase === "skipping") {
    return (
      <div style={wrapper}>
        <Generating label="taking you in…" />
      </div>
    );
  }

  if (phase === "synthesizing") {
    return (
      <div style={wrapper}>
        <Generating label="Listening back…" sub="shaping a profile from what you said" />
      </div>
    );
  }

  if (phase === "committing") {
    return (
      <div style={wrapper}>
        <Generating label="committing your path…" />
      </div>
    );
  }

  if (phase === "reviewing" && synthesis) {
    return (
      <div style={wrapper}>
        <OnboardingReview
          synthesis={synthesis}
          busy={commit.isPending}
          onCommit={handleCommit}
          onBack={() => setPhase("conversing")}
        />
        {terminalError && (
          <p
            style={{
              marginTop: 16,
              fontSize: 13,
              color: "#a85a3c",
              fontStyle: "italic",
              textAlign: "center",
            }}
          >
            {terminalError}
          </p>
        )}
      </div>
    );
  }

  // conversing
  const userTurnsAtCap =
    conversation.filter((m) => m.role === "user").length >= ONBOARDING_USER_TURN_CAP;
  return (
    <div style={wrapper}>
      <OnboardingConversation
        conversation={conversation}
        asking={status === "sending"}
        error={error}
        onSend={send}
        onWrapUp={handleWrapUp}
        onStartOver={handleStartOver}
      />
      {terminalError && (
        <div
          style={{
            marginTop: 16,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <p style={{ fontSize: 13, color: "#a85a3c", fontStyle: "italic" }}>
            Synthesis failed: {terminalError}
          </p>
          <ModalBtn onClick={handleWrapUp} subdued>
            Try again
          </ModalBtn>
        </div>
      )}
      {userTurnsAtCap && (
        <p
          style={{
            marginTop: 16,
            fontSize: 13,
            color: "#a39d8e",
            fontStyle: "italic",
            textAlign: "center",
          }}
        >
          You&rsquo;ve reached the soft turn limit — wrap up to see your profile.
        </p>
      )}
    </div>
  );
}

function humanizeError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const e = err as Error & { status?: number };
  if (e.status === 429) return "Too many AI calls — wait a few minutes and try again.";
  if (e.status === 503)
    return "Disciplina's AI service isn't reachable right now. Try again shortly.";
  if (e.status === 502)
    return "The model returned an unexpected shape. Try again — usually a one-shot.";
  return e.message;
}
