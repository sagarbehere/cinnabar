# 199. Times of day, recurrence and notifications before the agent; a native iOS and iPadOS build before the agent too

- Status: accepted (by owner, 2026-11-07, in conversation); amended by ADR 202 (decision 3: Phase 6 delivered unit by unit); amended by ADR 207 (proposed: Phase 7's first question answered)
- Date: 2026-11-07
- Amends: ADR 136 (the order of its Phases 6 and 7), ADR 196 (its phase: the agent is Phase 8; its rule of building beside the owner's week now applies to Phase 6's work)

## Context

ADR 136 ordered the phases after the phone as: Phase 6 the agent, Phase 7 recurrence and notifications. The owner (2026-11-07) wants the harder work first ("big rocks first"): recurrence touches what the app stores and how devices agree about it, and could show a limit of the architecture (times, time zones, a series' next instance created on two devices), while the agent is mostly a new client of operations that already exist (ADR 077, ADR 196). Built in this order, the agent's tools include recurrence from the start rather than gaining it later.

Notifications can be real only where the app can schedule them: the Mac app (Tauri). The iPhone runs the web build (ADR 016), and iOS lets a web app show a notification only through a push service while it is closed, which Cinnabar doesn't have (ADR 005, no app backend). The owner's answer: notifications are built now, real on the Mac; the web app degrades gracefully where it can't provide them; and a native iOS and iPadOS build, wrapping the existing code, follows as its own phase, bringing them to the phone.

## Decision

1. **The phases after Phase 5, in this order:**
   - **Phase 6: times of day, recurrence and notifications.** The rest of ADR 035 first (times on dates, `now` and hours in filters, time-aware overdue, a time in the pickers), then recurring tasks, then local notifications: real in the Mac app; in the web app (browser, iPhone, iPad), absent with a clear word where the person would look for them, nothing else affected. Designed in full, the engine and the UI, and critiqued before any of it is built (its own ADR, proposed until the owner accepts it).
   - **Phase 7: a native iOS and iPadOS build**, wrapping the existing code, with notifications on the phone and the iPad. Its first question for the owner: a native iOS build needs Xcode, against the standing decision of none (and ADR 016's PWA, which it would amend or replace).
   - **Phase 8: the agent** (ADR 196 as accepted, renumbered).
2. **Spec IDs move with their phase** (as ADR 136 decision 3): recurrence's and notifications' ([DATA-17]–[DATA-19], [UI-34], [UI-35]) to 6; the agent's ([AGENT-*], [SYNC-09], [SYNC-13], [DATA-42], and the clauses "from phase 6" in [DATA-03], [FILT-09], [DROP-02]) to 8. Phase 6's design may move [DATA-42] (the home time zone) earlier if recurrence needs it; its ADR says.
3. **Kept apart from the owner's week** (ADR 196 decision 6, now for Phase 6): until Phase 5's exit is recorded, Phase 6 is designed, built and tested on throwaway accounts; changes to code the owner's devices run are reviewed but not deployed until the week ends, except fixes the owner asks for. *Amended by ADR 202: Phase 6 deploys at the end of each unit.*

## Where this lives

`docs/phases.md`; the phase markers in `docs/spec/*.md`; comments naming the agent's phase in `packages/core/src/app-info.ts`, `operations/tasks.ts`, `tx.ts`, `packages/storage/src/evolu/`; `scripts/docs-gen/generators.ts`; OQ-18's deferral.

## Sync impact

None: the order of work only.

## Consequences

- The agent waits two more phases; its spec stands, marked Phase 8.
- Phase 6 is the largest phase since sync: times touch the filter compiler, the pickers and the chips before recurrence starts.
- Notifications get a spec of their own in Phase 6, no longer "nice to have".

## Revisit if

The native build turns out not to be possible without Xcode and the owner keeps that decision: then Phase 7 is dropped or changed, and notifications on the phone wait for a push service or for iOS.
