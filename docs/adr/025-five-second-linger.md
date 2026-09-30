# 025. Tasks leaving a view linger for 5 seconds

- Status: accepted (by owner, 2026-09-28); amended by ADR 036 (completing no longer lingers)
- Date: 2026-09-28
- Amends: the countdown length in ADR 019 decision 7 and ADR 021.

## Context

ADR 019 (decision 7) set the countdown for a task that stops matching the view to 10 seconds, and ADR 021 kept it when edits started lingering too. In daily use the owner found 10 seconds too long: the task stays in the way well after the point is made.

## Decision

- The countdown lasts **5 seconds** ([UI-17]). Everything else about lingering is unchanged: the pause while editing (ADR 021), the mark and the destination, and leaving the view ending every countdown.
- The duration is defined once, `LINGER_MS` in `packages/ui/src/logic/timing.ts`; the app, the list and the stories use it, and a test fails if a duration is written as a number anywhere else. Tests shorten it only through the dev-only `?linger=` URL hook.

This amends the duration in ADR 019 decision 7 and in ADR 021's consequences.

## Consequences

- Less time to catch a wrong edit before the task leaves; Undo still works afterwards.
- Changing the duration again is a one-line change to `LINGER_MS` plus [UI-17].

## Revisit if

5 seconds turns out too short to notice where a task went, or to undo a mistake in place.
