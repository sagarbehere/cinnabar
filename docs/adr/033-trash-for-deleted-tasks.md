# 033. Deleted tasks go to a Trash; "Delete forever" hides them for good; Help gets its own screen

- Status: accepted (by owner, 2026-09-30); amended by ADR 090 (no "Deleted earlier" rows: every task in the Trash has a time)
- Date: 2026-09-30
- Supersedes: "The Logbook has no trash view in v1; JSON export is the escape hatch" (hierarchy.md, data-model.md). Amends [UI-60] (Help leaves Settings).

## Context

Deleting a task can be undone only with Undo (`⌘Z`), whose history lives in memory on one device: it is lost when the app quits, it doesn't sync, and it never holds what someone else did. From Phase 4 the agent can delete tasks too (`delete_task`), and a deletion on the phone can't be undone on the Mac. The owner asked for a trash bin (a note in their own task list, discussed 2026-09-30).

Deletion is already soft ([DATA-04]): a deleted task keeps its row, marked `isDeleted`, and every query hides it. So a trash needs no new storage, only a way to see deleted tasks and bring them back, plus a record of when they were deleted.

What Evolu can't do: remove one row for good. Every change is kept as a message in each device's history (`evolu_history`) and, once sync is on, on the relay, encrypted. Evolu's only per-row deletion is the `isDeleted` flag; its only real erasure is for a whole database or a whole account (`deleteOwner`, "currently not implemented" in 8.11). Deleting a row with plain SQL would leave its history behind, and a sync or a new device could bring it back.

Options considered for "Delete forever": overwriting the task's contents with blanks (rejected by the owner: the old values stay in the history anyway, so it protects nothing and only looks like erasure), and a second state recorded on the task (chosen).

## Decision

1. **A deleted task goes to the Trash.** Deleting works as now (`⌫`, the menus, the bulk pane, ⌘K; the agent's `delete_task`) and also records `deleted_at`, the same moment for the task and every subtask deleted with it. A task has three states: live; in the Trash (`isDeleted`, with `deleted_at`); deleted forever (`purged_at` set). One timestamp, `purged_at`, rather than a yes/no flag plus a time: it says both whether and when.
2. **The Trash is a screen, not a view.** No filter, view, count, the agent or the palette ever shows a deleted task; only the Trash does. It lists what was deleted, newest first, each branch as one row ("Plan trip and 4 subtasks"), with when it was deleted.
3. **Restore** brings back the task and the subtasks deleted with it (the same `deleted_at`). If its parent is live, it returns to its old place; otherwise it comes back as a top-level task in the Inbox. Subtasks deleted earlier on their own stay in the Trash.
4. **Delete forever** sets `purged_at` on the task and the subtasks deleted with it. They disappear from the Trash and from exports. Nothing is erased: the old values stay in the encrypted history on each device and on the relay, readable only with the account's keys, and nothing in the app shows them. "Empty trash" does the same for everything in it. Both can be undone while the app is open, like any command.
5. **The Trash opens from an icon in the sidebar's footer**, between a new Help icon and the Settings gear (owner's choice, option C of the renders on 2026-09-30). A small grey badge on it counts the rows in the Trash (99+ above 99) and shows only when the Trash isn't empty. Dropping tasks on it is not supported.
6. **Help leaves Settings** for its own screen with vertical tabs (Filter syntax, Keyboard shortcuts; since 2026-11-27 a row of tabs under its title, as Settings', [UI-60]), opened by the footer's Help icon and `?`. The filter syntax still opens in the right-hand pane from the quick filter and ⌘K. Settings keeps only preferences.
7. **No self-emptying for now.** `deleted_at` makes it easy to add later.

## Consequences

- Tasks deleted before this change have no `deleted_at`: they appear in the Trash after the dated ones, as "Deleted earlier".
- The database only grows: overwritten and deleted values stay in the history. For tasks (short text) that is tens of MB over years of heavy use. Two rules follow: large content such as attachments must never go into the synced history (it would live forever on every device); if attachments come, their bytes go to a separate encrypted file store that can really delete, and they get their own ADR. A complete wipe is possible only by starting afresh (export the live data, a new account, import); it is not built.
- Export leaves out tasks deleted forever (and their tags and property values); tasks in the Trash are still exported, as before ([EXP-05]).
- A new synced setting is not needed; the two columns are appended to `task` ([DATA-23]).

## Revisit if

Evolu gains per-row erasure or history compaction; the Trash grows large enough to want self-emptying; attachments are planned.
