/*
 * Onboarding prompt snapshot tests. The prompts are the editorial
 * voice of the app — drift here changes the character of the
 * onboarding interview. The tests pin the load-bearing phrases
 * (the seven domains, the no-bullet-points constraint, the closure
 * phrasing, the third-person narrative rule) rather than the full
 * text — that way an unrelated typo fix doesn't trigger a snapshot
 * mismatch but a substantive reword does.
 */
import { describe, expect, it } from "vitest";

import {
  ONBOARDING_OPENING,
  ONBOARDING_SYNTHESIS_PROMPT,
  ONBOARDING_SYNTHESIS_SYSTEM,
  ONBOARDING_SYSTEM_PROMPT,
} from "./onboarding";

describe("ONBOARDING_OPENING", () => {
  it("is short, asks for the name, and warm-tones into the conversation", () => {
    // The first message the user ever sees. Must be inviting, not
    // formal. Snapshot the exact string so any rewrite is deliberate.
    expect(ONBOARDING_OPENING).toBe("What name do you go by? I'd like to use it when we talk.");
  });
});

describe("ONBOARDING_SYSTEM_PROMPT", () => {
  it("frames Claude as 'the voice of Disciplina', not a coach", () => {
    expect(ONBOARDING_SYSTEM_PROMPT).toContain("voice of Disciplina");
    expect(ONBOARDING_SYSTEM_PROMPT).toContain("editorial voice, not a coach");
  });

  it("enumerates all seven interview domains", () => {
    // Each domain reads as a numbered line — pin the cardinal numbers.
    for (const n of [1, 2, 3, 4, 5, 6, 7]) {
      expect(ONBOARDING_SYSTEM_PROMPT).toMatch(new RegExp(`^${n}\\. `, "m"));
    }
  });

  it("forbids the prototype's failure modes (bullets, lists, therapist phrasings)", () => {
    expect(ONBOARDING_SYSTEM_PROMPT).toContain("Never use bullet points");
    expect(ONBOARDING_SYSTEM_PROMPT).toContain("therapist phrasings");
    expect(ONBOARDING_SYSTEM_PROMPT).toContain("I hear you");
  });

  it("tells Claude to signal closure after the fifth or sixth exchange", () => {
    expect(ONBOARDING_SYSTEM_PROMPT).toContain("fifth or sixth exchange");
    expect(ONBOARDING_SYSTEM_PROMPT).toContain("gently signal closure");
  });

  it("forbids producing JSON inline (synthesis is a separate call)", () => {
    expect(ONBOARDING_SYSTEM_PROMPT).toContain("Do not try to synthesize or produce JSON");
  });
});

describe("ONBOARDING_SYNTHESIS_SYSTEM", () => {
  it("instructs Claude to invoke the synthesize_profile tool", () => {
    expect(ONBOARDING_SYNTHESIS_SYSTEM).toContain("synthesize_profile tool");
  });
});

describe("ONBOARDING_SYNTHESIS_PROMPT", () => {
  it("interpolates the transcript verbatim under a 'Conversation:' header", () => {
    const out = ONBOARDING_SYNTHESIS_PROMPT("Disciplina: hello\nUser: hi");
    expect(out).toContain("Conversation:\nDisciplina: hello\nUser: hi");
  });

  it("specifies ISO 1-7 day numbering (Mon=1..Sun=7), not the prototype's 0-6", () => {
    // The prototype emitted Sunday=0 day numbers; we use ISO 1-7 to
    // match `frequencySchema`. This pin protects against a copy-paste
    // regression that would silently feed Claude the wrong vocabulary.
    const out = ONBOARDING_SYNTHESIS_PROMPT("");
    expect(out).toContain("Mon=1..Sun=7");
    expect(out).not.toMatch(/Sunday=0/);
  });

  it("requires 2-4 identities and 2-3 habits per identity", () => {
    const out = ONBOARDING_SYNTHESIS_PROMPT("");
    expect(out).toContain("2 to 4 character-shaped identities");
    expect(out).toContain("2 to 3 concrete habits");
  });

  it("requires third person throughout narrative + coachingNote", () => {
    const out = ONBOARDING_SYNTHESIS_PROMPT("");
    expect(out).toContain("third person throughout narrative and coachingNote");
  });

  it("guards against fabrication (reasonable-but-modest over invented)", () => {
    const out = ONBOARDING_SYNTHESIS_PROMPT("");
    expect(out).toContain("reasonable-but-modest rather than invented");
  });
});
