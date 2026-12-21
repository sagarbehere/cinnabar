# 263. Reminders retired: a task is the one kind of thing

- Status: **accepted (by owner, 2026-12-20, in conversation: "should we just strip them out now?", then, after the options, "Is want to do a fresh account from a clean export on the Mac", the plan for the road and home, and "Yes" to retiring them in 0.12.0)**
- Date: 2026-12-20
- Supersedes: ADR 260 (a reminder is a task with a bell), with its decisions 1–16; B-282 (a reminder asks for its date) leaves with it

## Context

ADR 260 made a task able to be a reminder: a bell for its circle, "dismiss" for "complete", a `kind` stored for it. It was built, reviewed and tested for 0.12.0, which was not yet released. On TestFlight build 2960 the owner found making one on the iPhone took +, type, *Add*, find the row, long-press, *Make reminder* (2026-12-20). Fixing that (a Task | Reminder switch in the add sheet and entry row, a view's rule choosing its default, a key) was designed and rendered (`~/cinnabar-renders/2026-12-20-new-reminder/`), and showed a second way to make things with its own questions. Weighed in conversation: a reminder is a task with a different glyph and words; its words, its field in filters, menus, panes and the agent, and now its creation, are carried by every feature that touches completion; appointments and birthdays sit better in a calendar, and a notice kept in Cinnabar is served by a task with a time, which reminds ([UI-105]), sits in Today and goes to the Logbook. The owner's own use raised the doubt.

The owner's account holds one reminder, made on build 2960, so its `kind` is in the account's sync history, which nothing can delete one column of. Three ways were weighed: keep the column dormant in the schema; keep only its name as retired, so its set-aside data isn't counted as newer; or move to a fresh account from an export that never held it. The owner chose the fresh account.

## Decision

1. **Reminders are removed entirely**, in 0.12.0, before its release: the stored `kind` (the schema's column, its reader, write check, projection in `tasks_v`, the agent's version gate), the bell and its token, the words (*Dismiss*, *Dismissed*, *Undismiss*, the selection's mixed words), `B` and *Make reminder or task*, the panes' Kind rows, the filter field `kind` and its rules, the agent's `kind` in `create_task`, `update_task` and the reads, and the guards and lists that exist for them. What the build added for other reasons stays: one fixed-words column rule (status's), one owner of "a done copy", the click's words for a task in the Trash (D220).
2. **No dormant column and no retired name.** The code ends as if `kind` had never been written. The spec's IDs ADR 260 added are withdrawn and not reused.
3. **The owner's account moves to a fresh one**, at home, from an export of the Mac app on 0.11.0, which set the column aside and never stored it: the file checked for `kind` before it is used; the Mac leaves the old account, starts a new one and imports it ([EXP-02]); the iPhone and the agents join it. The steps go in `docs/runbooks.md` before they are done. Until then the owner makes no reminders on build 2960.
4. **A build without reminders opens a database a reminders build wrote** (the iPhone, moving from build 2960 by TestFlight): an extra column is no fault to the app, only newer data to an agent; a test holds it.
5. **The version stays 0.12.0**, never released: its CHANGELOG section loses the reminders entry, and the release starts again with no new version commit (the owner's answer to the plan's question 5, 2026-12-21): a new TestFlight build and the Mac release built again.
6. **The agent 0.1.1 is no longer needed to unblock agents**: in the new account 0.1.0 writes normally, but for a view whose *Parent shows* is *Progress* (ADR 262), which it refuses to change. 0.1.1 follows the apps' release as an upgrade (task addresses, progress), its changelog without reminders.

## Sync impact

In the old account, the one reminder's `kind` stays in the history; no build reads it, and only an agent counts it, as newer data. The fresh account holds none. A device left on build 2960 (the owner's iPhone until it updates) still writes `kind` if a reminder is made there; the owner makes none.

## Consequences

- Less to carry: completion has one set of words, a task one look, the add sheet one kind.
- The owner's notices are tasks again, with a time where they need reminding; the calendar holds appointments.
- The owner spends about an hour at home on the move, and his agents wait until then (he has paused them).
- ADR 260's history stays in git and the ADRs, so a later return starts from a known design.

## Revisit if

The owner finds, after using tasks for notices, that their tick asks the wrong question often enough to matter; then the creation journey first (`docs/process.md`: the design walks each journey per device).
