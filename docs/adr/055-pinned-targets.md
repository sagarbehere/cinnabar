# 055. A command acts on the target pinned when it was queued

- Status: accepted (by owner, 2026-10-02, in conversation); a consequence amended by ADR 177 (no job is released; a slow one shows "Working…")
- Date: 2026-10-02
- Amends: ADR 053 (decision 5: how a job pins what it acts on; keys are resolved at their turn; selecting clicks join the queue)

## Context

ADR 053 put every key, command and view switch on one serial queue, and said that each job pins what it acts on when it is queued (decision 5), leaving the pinning itself to R-22 of `docs/reviews/2026-10-01-architecture-review.md`. Today only three paths pin: saving a row edit, the entry row and the view actions. Everything else builds its context when the job's turn comes, from `state.selection` (`context()` in `store.ts` defaults to it), and so do the UI actions a command calls while it runs (`startRename`, `setExpanded`, `promptNewTask`, `openPicker`, the [TREE-11] question and its answer).

Meanwhile a click that selects a row changes `state.selection` at once, outside the queue. So while a job runs (a refresh after a synced change, a slow write), a later click can change what an earlier job acts on:
- notes typed in the detail pane are saved on blur; click another row while the queue is busy, and the notes are written to the row clicked (R-22's suspicion; true by reading `DetailPane.vue` and `store.ts`);
- the same for every button in the detail and bulk panes, the row's checkbox and chevron, the right-click menu, the palette, a drag onto a view, and the Trash's buttons.

Keys can't simply be pinned when they are pressed: a queued ↓ changes what the Enter typed after it acts on (`runKey` resolves a key when its turn comes, on purpose).

## Decision

Settled with the owner in conversation, 2026-10-02:

1. **Selecting clicks join the queue.** A click (or right-click, or the press that starts a drag) that changes the selection in the task list or the Trash is posted to the queue (`post`), like a key. So every key and click applies in the order it was made ([CMD-47]), and the selection a job sees at its turn is the one the input before it left. The highlight waits for a running job; when the queue is idle that is a microtask, before the next paint.
2. **Keys are resolved at their turn**, against the state the keys and clicks before them left (`runKey`, as today). That includes the entry row's Enter, Tab and ⇧Tab, which already read the row's place at their turn ([CMD-27]). These are the only jobs that take their target when they run, and they do so by an explicit call, not a default.
3. **Everything else pins its target when it is queued, by default.** `run(id, args)` captures the target (the selection, the active row, the open view, the Trash's selected row) at the call. A surface that belongs to one task passes that task explicitly: the detail pane emits its task's id with every edit, the row's checkbox and chevron their row, a drag its dragged tasks, the Trash's buttons their row. A picker or the [TREE-11] question keeps the target it was opened for, and what is picked in it runs on that target.
4. **Spec:** [CMD-44] gains: "Every edit and every command from a button, menu, pane or the palette applies to the tasks it was made on, even if the selection changes before it runs; a key applies to the selection the keys before it left."

### What makes each rule true

- **Rule 3, in the code:** a `Target` type (`apps/app/src/target.ts`) and `runNow(id, { target, … })`, where `target` is required, and `context(target)`, which has no default and never reads `state.selection`, `state.activeId`, the open view or the Trash's selection. The type checker refuses a job that doesn't pass one. The UI actions a command calls are built from the same target (`uiFor(target)`), so `startRename`, `setExpanded`, `promptNewTask`, `openPicker` and `askCompleteSubtasks` see the pinned target too. `state.picker` and `state.ask` carry the target they were opened for.
- **Rule 2:** `runKey` and the entry row's `submit` are the only callers of `now()` inside a job (`now()` copies the live state into a `Target` through `pinTarget`). `docs/architecture.md` says so (the "Running work in order" row in §1 and its row in §3), which the reviewer checks; no mechanical check (a call inside a closure can't be told from one outside it without the flow analysis ADR 053 decision 3 found unbuildable).
- **Rule 1:** the store's public `select` posts; the synchronous `selectNow` is used only inside jobs. App.vue's handlers that used to select and then run (checkbox, chevron, open) call one store entry point that pins the row.
- **The detail pane:** it keeps the id of the task being typed into; if the pane switches task while a field is being typed in, the text is saved to the task it was typed for first.

## Where this lives

- `apps/app/src/target.ts`: `Target`, `pinTarget`, `onRows`, `onTrashRow`, `onView` (pure, with unit tests). No new row in the map: it is part of "Running work in order" in `docs/architecture.md` §1, whose `Use` column gains the rules above.
- `apps/app/src/store.ts`: `run`, `runNow`, `context`, `uiFor`, `select`/`selectNow`, the picker and question state. The drag code moves to `apps/app/src/drag.ts` (it is touched here, and `store.ts` is over its size limit).
- `packages/ui/src/components/DetailPane.vue`: `update` carries the task id.
- Searched for `[CMD-44]` and `[CMD-47]` in tests and code: the [CMD-44] tests (row editing) stay as they are; the store can't run in Vitest yet (R-30), so the new sentence is tested by `pinTarget`'s unit tests and end to end: a test that holds the queue (a dev hook, `window.__holdQueue`) and checks which task got the notes, and the same for the checkbox and a key typed before a click. `runner.test.ts` is unchanged.

## Sync impact

None. It changes which of this device's own tasks a command writes to, not how anything is written or merged.

## Consequences

- An edit can no longer land on a task other than the one it was made on.
- The row highlight follows the queue: while a slow job runs, a click shows once the job ends. Jobs are short (opening a view on 10,000 tasks ~82 ms); a hung write is released after 10 s (ADR 053).
- R-23 (one refresh path) and R-28 (undo bookkeeping) build on pinned targets.

## Revisit if

The highlight's wait behind a running job is noticeable in daily use: draw the clicked row as pending at once, while the selection itself still changes in order.
