# Port conventions

How to execute the phased port when tension arises between documented plans and project principles. Read at phase kickoff alongside `docs/design/decisions.md` and before opening `docs/TASKS.md`.

This file codifies conventions that do not rise to the level of a locked decision (see `decisions.md` for D1…D15). Conventions here exist to stop the same conversation from re-running at every phase.

---

## Deferral rule — when to port on schedule, when to defer to the consumer

`docs/PORT_PLAN.md` and `docs/TASKS.md` assign every deliverable to a specific phase. In practice, some deliverables have their first consumer in the same phase and some don't. The tension is whether to port a deliverable before anything renders or calls it, or to defer until the consuming phase.

### Port on the declared phase when **all** of these hold

- The deliverable has **≥ 2 consumers across ≥ 2 future phases**.
- The prototype (the original prototype) fully specifies its shape — API, props, behavior, styling — with no uncertainty.
- Porting it per-consumer later would fragment review, duplicate style/a11y passes, or force repeated context-switching.

### Defer to the first consuming phase when **any** of these hold

- The deliverable has a **single consumer** living in a single known future phase.
- Its shape depends on decisions the consumer will make (API shape, validation, schema).
- Verification is impossible without a consumer (porting in isolation reduces to "TypeScript compiles").

### Tiebreaker

**When in doubt, defer.** Speculative scaffolding compounds — unused code becomes terrain that influences future decisions even when it shouldn't. The cost of revisiting a deferral later is low (one file, one consumer, known context). The cost of re-litigating a premature port is high (rework against downstream code that already depends on the wrong shape).

---

## Worked examples

### Phase 1 — per-model DB helpers (deferred correctly)

`docs/TASKS.md` 1.23 called for one CRUD file per Prisma model up front. The Phase 1 agent ported only the four needed for Phase 1 (`audit`, `delete-tokens`, `users`, `export`) and deferred the rest to the phases where API routes would consume them.

Why this was correct: each helper has **one consumer** (the Phase-N API routes for that model), and each consumer's needs shape the helper's API surface. Porting up front would have produced speculative files that the consuming route would later revise.

Logged in `PROGRESS.md` Phase 1 log under "Deviations from plan."

### Phase 2 — shared primitives (ported on schedule)

`docs/TASKS.md` 2.2 + 2.3 call for 11 primitives: `ModalShell`, `ModalBtn`, `FooterBtns`, `LabeledInput`, `LabeledTextarea`, `SectionHeader`, `EmptyNote`, `ClearLink`, `InfoBlock`, `Generating`, `RunnerBtn`.

Phase 2 itself renders none of them beyond `EmptyNote` (for tab stubs). It is tempting to extend the Phase 1 precedent and defer the rest. The deferral rule says not to: every primitive has **≥ 2 consumers across ≥ 2 future phases** (`ModalShell` appears in ~12 modals across Phases 3–9; `Generating` wraps every streaming surface in Phases 4–6; `FooterBtns` appears on every modal footer; and so on). The prototype pins every primitive's shape, so there is no uncertainty to resolve. Porting them as a cohesive batch yields one style/a11y pass rather than 11 fragmentary ones.

Shared infrastructure with a fully specified shape ⇒ port on schedule.

---

## Logging a deferral

When deferring a task per this rule:

1. **Commit message.** Note the deferral inline: `… deferred TASKS N.M per docs/design/port-conventions.md`.
2. **PROGRESS.md.** Under the phase's log entry, list the deferred tasks in "Deviations from plan" with the one-sentence reason (single consumer, shape uncertain, etc.).
3. **Consuming phase.** Confirm the work is already covered by the consuming phase's task list. If it is not, add it — deferrals must not silently drop tasks.

---

## Reading order reminder

At phase kickoff, read `PROGRESS.md` first (it points at current state and the canonical reading order). `port-conventions.md` is listed there alongside `decisions.md` — read both before opening `PORT_PLAN.md` or `TASKS.md` so that tensions between the plan and the project's principles are already resolved by rule, not re-litigated.

---

## Revision log

- **2026-04-18** — Initial version. Two worked examples cited: Phase 1 DB helpers (deferred), Phase 2 primitives (ported). Extracted from a Phase 2 kickoff conversation that hit the same tension twice.
