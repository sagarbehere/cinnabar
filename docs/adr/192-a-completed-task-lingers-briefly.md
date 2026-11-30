# 192. A completed task stays ticked for 2 seconds before it leaves; the phone's toast is 2 seconds

- Status: accepted (by owner, 2026-11-04, in conversation: every point below, each as recommended). Amends ADR 036 decisions 1 and 2 and [CMD-33] (completing and reopening are no longer instant), and [UI-72] (the phone's toast); amended by ADR 241 (superseded by ADR 242); amended by ADR 242 (the guard: any click on a task right after the rows change)
- Date: 2026-11-04

## Context

Since ADR 036 (2026-09-30), completing or reopening a task that the view then no longer shows removes it at once, with a named Undo toast: completed tasks had lingered with the 5-second countdown ring, and the owner found themselves waiting for each ring before moving on. On the iPhone the owner now finds the instant removal abrupt: Things, Reminders and similar apps keep the ticked task in place for about 2 seconds, with the Undo toast, and then let it go (the owner, 2026-11-04). The app already has what this needs: a task's linger in a view that no longer matches it ([UI-17], [UI-46]: `linger.ts`, its timers, its pause and end rules) and the toast.

Separately, the phone's toast (3 seconds since the iPhone check's T1, 2026-10-31) feels too long.

## Decision

1. **A completed task stays, ticked, for `COMPLETE_LINGER_MS` (2 seconds), then leaves** the view that no longer lists it. Its row shows the checked circle, with no countdown ring and no "→ destination" (ADR 036's reason holds for the ring: a visible countdown invites waiting, and 2 seconds is too short for one to say anything). The Undo toast shows at once, as now.
2. **Everywhere, by every path:** the desktop and the phone, the checkbox, the phone's swipe, `X`, the row's menu, the palette, the selection bar.
3. **The selection moves on at once**, as for a task that leaves ([UI-48]), while the ticked row stays: `X X X` still completes a run of tasks without waiting.
4. **Reopening is the same:** a task reopened in a view that then no longer lists it (the Logbook) stays, unticked, for 2 seconds, then leaves.
5. **Several completed at once all stay, then leave together**, under one toast ("Completed 3 tasks").
6. **What stays as it was:** a task with open subtasks asks first (ADR 044), before anything lingers; leaving the view ends every linger at once ([UI-17]); undoing within the 2 seconds puts the task back as it was, staying; a change that arrives by sync never lingers ([UI-46]); the double-click guard (`CLICK_GUARD_MS`, ADR 036 decision 4) applies when the lingering row leaves, since the rows below slide up then; views that list completed tasks (All tasks, the Logbook) keep showing them, as before.
7. **The phone's toast stays 2 seconds** (`TOAST_PHONE_MS`), and 2 more after a touch ends; the desktop's stays 6. On the phone the toast and the ticked row then go at about the same moment; Undo stays in "⋯" and on ⌘Z.

## Consequences

- [CMD-33] and [UI-17] change (completing and reopening linger 2 seconds, without a ring); [UI-72] (the phone's toast); [UI-46] keeps its edit linger, 5 seconds with the ring.
- The linger owner (`apps/app/src/state/linger.ts`) gains a kind: a completion's, shorter and drawn ticked without the ring; it is not a second timer.
- End-to-end tests that expect a completed row gone at once wait for the linger, or use the dev hook that shortens it (`?linger=`); the tests of [CMD-33]'s `X X X` check the selection moves on while the row stays.

## Revisit if

The owner's use shows the 2 seconds getting in the way when completing many tasks in a row, or a mis-tap still hard to catch on the phone.
