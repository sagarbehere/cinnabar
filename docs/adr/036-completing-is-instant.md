# 036. Completing or reopening a task is instant; the countdown is only for edits

- Status: accepted (by owner, 2026-09-30); amended by ADR 044 (completing a task with open subtasks asks first) and ADR 192 (a completed or reopened task stays 2 seconds, ticked, without a ring, then leaves); amended by ADR 241 (superseded by ADR 242); amended by ADR 242 (a click right after the list's rows change is ignored)
- Date: 2026-09-30
- Amends: ADR 019 decision 7 (completed tasks no longer linger), ADR 021 and ADR 025 (the countdown now applies only to created and edited tasks).

## Context

A task that stops matching the view lingers with a 5-second countdown ring (ADR 019, 021, 025): struck through when completed, dimmed with "→ destination" when created or edited. Deleting was always instant, with a named Undo toast ([CMD-23]).

Completing several tasks in a row, the owner found themselves waiting for each ring to run out before moving on, although nothing required it: a visible countdown invites waiting. For an edit, the ring earns its place, because it shows where the task went ("→ Upcoming · Tue 6 Oct"). For a completed task it only says "going", which Undo covers.

## Decision

1. **Completing a task that the view then no longer shows removes it at once**, like deleting. The toast names what happened: "Completed “Plan trip”", "Completed “Plan trip” and 4 subtasks", "Completed 3 tasks", each with Undo. The selection moves on as for any task that leaves ([UI-48]), so `X X X` completes a run of tasks without waiting.
2. **Reopening is the same:** instant, with "Reopened “Plan trip”" (or "Reopened 3 tasks").
3. **The countdown ring stays for tasks created or edited so that they leave the view** ([UI-42], [UI-46]); its length stays 5 seconds.
4. **A click on a row's checkbox at the same spot as the previous one, within half a second of a row leaving the list, is ignored**, because the row below has just slid under a pointer that didn't move: a quick double-click must not complete a second task. A click elsewhere, and keys, aren't affected. The half second is one constant (`CLICK_GUARD_MS`).
5. Views whose filter still matches a completed task (such as All tasks) keep showing it, as before.

## Consequences

- Completed tasks never show struck through while leaving; the struck-through look remains for completed tasks a view still lists.
  - **Correction (2026-10-02, R-42, Q24 of `docs/reviews/2026-10-01-decisions.md`):** there was no such look; the strike existed only for a done task lingering, and is now gone. Completed tasks never show struck through; a view that lists completed tasks shows them with a checked box. Completing or reopening a task whose countdown is running ends the countdown, so it leaves at once ([CMD-33]).
- A mis-click is recovered with Undo (in the toast, or `⌘Z`), not by catching the ring.

## Revisit if

Completing by mistake turns out to be common enough that the brief chance to see it go is missed.
