# 126. Edits send what changed

- Status: **accepted (by owner, 2026-10-16, in conversation)**: the owner's answer to Q36 in `docs/reviews/2026-10-16-decisions.md` (option (a), the recommendation), with the mechanism the 2026-10-16 review's R-110 sets out. Built 2026-10-16. Amended 2026-10-20 (Q74, R-147: the repair is laid by `updateView` from the stored row).
- Date: 2026-10-16
- Amends: ADR 084 decision 2 (names the mechanism that keeps a rename and a re-filter apart), ADR 099 (what the view editor's Save sends); [UI-21], [UI-67], [CMD-44]

## Context

An editor that saves its whole draft writes back every field it opened with. `Tx` compares each value with the row as stored when the step runs, not with what the editor opened with, so a field the person never touched, changed meanwhile by another device, differs from the stale draft and is written back: a view renamed on the phone is renamed back by the Mac's Save of a filter change, and a task's title changed elsewhere is reverted by Enter after a date change in the row editor (R-110). The detail pane already saves the title only if it differs from the text when typing began; ADR 084 decision 2 meant the same for views but named no mechanism.

## Decision

1. **A save writes only what the person changed in the editor.** Each editor compares its draft with what it opened with and sends only the difference. Another device's change to another field stays; on the same field, the later write wins.
2. **The view editor:** `changedFields(initial, draft)` (`packages/ui/src/logic/view-editor.ts`, beside `toViewInput`) gives the fields that differ; `view.save` with an id sends a patch, and `updateView` writes `name`, `filter` and the display columns only when the patch names them, checking the stored view with the patch laid over it. A new view still sends everything.
3. **The row editor's title:** `editTaskInRow` writes the title only when it differs from the title the editor opened with, as the detail pane does.
4. **`Tx` compares JSON columns by their parsed value,** so a value stored in another order of keys or spacing, "updated" to the same value, writes nothing; no caller compares JSON itself.
5. **Rebasing the draft on each refresh was rejected:** it loses the person's unsaved edits to the same field ([UI-53]) and would need a merge UI. (b), asking before saving, adds UI for a rare case that (a) handles as "the later write wins".

## Where this lives

`changedFields` and the session's `opened` draft (`packages/ui/src/logic/view-editor.ts`); `view.save` (`packages/core/src/commands/views.ts`) and `updateView` with `ViewPatch`, checked over `viewInputOf(stored)` (`packages/core/src/operations/views.ts`, `views.ts`); `RowEdit.title` optional (`packages/core/src/row-edit.ts`), `editTaskInRow`, `task.rename`, `TaskRow.vue`'s `edit()`; `sameValue({ storage, table, column }, a, b)` (`packages/core/src/tx.ts`) over `StorageAdapter.isJson` (both adapters spread `STORAGE_FACTS` from `packages/storage/src/schema.ts`), used by `Tx` and undo.

## Sync impact

The point of it: concurrent edits of different fields of one view or task both survive, as [SYNC-06] and ADR 084 require; two-replica tests drive each editor's path.

## Consequences

- The view editor, the row editor and the detail pane follow one rule.
- `task.setTags { set }` remains the one whole-list task write; no product path uses it.

## Built later

- 2026-10-17 (R-72): the view editor's opened snapshot was `draftOf(view)`, which reads the grouping and sort through their tolerant readers, so a grouping or sort that needs repair opened as the default in both the snapshot and the draft and Save never sent it: saving no longer repaired it, against [VIEW-18]. The snapshot is `storedDraftOf(view)` (the sort and grouping as stored), so what differs from the stored row is sent, a repair included. Decision 1 holds: Save sends what differs from what the editor opened with, which is the stored view.
- 2026-10-17 (ADR 124 decisions 6–7): the snapshot is `draftOf(view)` again, and Save sends core's `viewRepairPatch(view)` with the person's changes laid over it: the value as read for each setting this version can't use (a sort or grouping, a JSON column that doesn't parse). One mechanism for every repair, in core, where §2 puts a decision about what is written; a readable setting in another spelling is never sent (review F2 of `baf6c2c`).
- 2026-10-20 (Q74, R-147; accepted by owner, 2026-10-20, Q74 of `docs/reviews/2026-10-20-decisions.md`): `updateView` lays `viewRepairPatch` of the row as stored when it writes, inside its transaction, under the patch; the editor sends only what the person changed (`changedFields(opened, draft)`, which no longer takes the view). The repair came from the last refresh's copy, read at the click: a view another device had just repaired, or stored in another spelling, was repaired again from the stale copy, writing columns the person never touched (§4 rule 1). Every saver now repairs ([VIEW-11], [VIEW-18]), the agent's `update_view` ([AGENT-13]) included. Not Q74's, but in the same unit: the editor's Save is a job too, which does nothing while a question or picker opened over the editor since the press ([CMD-28] as Q73 reads it; B-30).
- 2026-10-20 (R-174): `task.setTags { set }` is gone, and `changeTags` takes no `set`: no product path used the whole-list write, and §4 rule 2 forbids it. The tag commands send a toggle or an add; `update_task`'s `tags: null` clears the rows the task has here.
