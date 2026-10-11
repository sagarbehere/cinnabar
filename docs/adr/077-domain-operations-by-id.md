# 077. Domain operations by id

- Status: accepted (by owner, 2026-10-11, in conversation: the whole ADR as proposed). Its settled parts came from R-20's recommendation (2026-10-01, the review's order of work), Q34 option 2 and N3 option 2 (`docs/reviews/2026-10-01-decisions.md`).
- Date: 2026-10-11
- Amends: ADR 044 (Consequences: "without a UI it completes the whole branch" becomes "core needs the choice"); `docs/spec/agent-api.md` ([AGENT-04], the `complete_task` and `create_view` rows; new [AGENT-11], [AGENT-12], [AGENT-13])

## Context

Commands (`packages/core/src/commands/`) turn the UI's selection into writes. Several of them apply a domain rule themselves, around a `…Tx` function that doesn't. An agent tool calling the `…Tx` function would skip the rule, and one calling the command can't, because commands act on `ctx.selection` and may open pickers or questions (R-20). Inventoried on 2026-10-11:

| # | Rule | Where it lives today | What a caller of the `…Tx` would miss |
|---|---|---|---|
| R1 | A new top-level task goes to the Inbox, or gets the open view's add rules when the view can take tasks ([VIEW-13], [CMD-20], [AGENT-10]) | `newTopLevel`, `defaults.ts:65-76` | `createTaskTx` leaves `inbox` unset |
| R2 | A view's add rules apply only if it is a drop target ([DROP-07], [CMD-20]) | `task.new`/`newBelow`/`newSubtask`, `defaults.ts:70`, `:101`, `:123` | `createTaskInViewTx` applies no rules quietly |
| R3 | Completing several: the open ones are completed, done ones left alone ([CMD-26]) | `task.toggleComplete`, `defaults.ts:206-210` | `completeTaskTx` doesn't check status |
| R4 | Open subtasks need a choice before a parent is completed ([TREE-11], ADR 044, Q34) | `defaults.ts:212-219` (the question); `completeTaskTx` defaults to "all" | the whole branch is completed silently; `updateTaskTx` with `status` completes only the task |
| R5 | "Move to" a view only if it is a drop target ([DROP-07], [PROP-18]) | `task.moveTo`, `defaults.ts:250` | `applyViewToTasksTx` doesn't check |
| R6 | Tags and multi-select options: `add` merges; `toggle` across several tasks removes only when all have it ([CMD-25], [CMD-34]) | `defaults.ts:290-299`, `:316-326` | — (the agent would set lists whole) |
| R7 | Deleting several: only the selected tasks without a selected ancestor ([CMD-23]) | `task.delete`, `defaults.ts:354-360` | a second delete hits a task already in the Trash |
| R8 | Placement in a list by drag, and moving up/down only in a manually sorted view ([TREE-06], [CMD-09]) | `defaults.ts:27-41`, `:183`, `:479` | — (about a list on screen) |
| R9 | Renaming a property key that views would start reading asks first ([PROP-24], ADR 069) | `properties.ts:34-36` | the takeover happens unasked |

## Decision

1. **(Settled.)** Core has one layer of operations addressed by id that holds every domain rule. UI commands are thin adapters from the selection, the open view and the pickers to an operation. Agent tools call the same operations. A command keeps only what is about the screen: which tasks are selected, which picker or question to open, the toast's words.
2. **The operations** live in `packages/core/src/operations/` (one module per area: `tasks.ts`, `views.ts`, `properties.ts`). Each takes `(tx, ctx, schema, input)` with ids in `input`, and runs inside the caller's transaction, so a command stays one undo step:
   - `createTask({ title, parent?, position?, view?, inbox?, values? })`: R1 and R2. Without a parent: the view's add rules when `view` is given and can take tasks, otherwise the Inbox unless `inbox: false`. With a parent: the view's add rules but the parent ([CMD-19], [CMD-22]); `position` defaults to last, and the commands pass `first` for ⇧N as today.
   - `completeTasks(ids, { subtasks? })` and `reopenTasks(ids)`: R3 and R4. The open ones among `ids` are completed. If any of them has open subtasks not in `ids` and `subtasks` isn't given, nothing is written and the result is `{ needsChoice: { tasks, openSubtasks } }`. The command turns that into ADR 044's question, and the agent tool into the error Q34 words. `completeTaskTx` loses its default.
   - `moveTasks(ids, { parent, position })` and `moveToView(ids, viewId)`: R5 in `moveToView`. The cycle and liveness checks stay in `moveTaskTx`.
   - `changeTags(ids, { add?, remove?, toggle? })` and `changeOption(ids, key, { add?, remove?, toggle? })`: R6. `changeTags` also takes `set` (each task's tags replaced by these), for the tag picker's list (accepted by owner, 2026-10-11, in conversation, when unit d started: all tag writes stay in one operation).
   - `deleteTasks(ids)`: R7.
   - `updateTask(id, patch)`: title, notes (`''` stored as none), dates, flags, properties. It refuses `status` ([AGENT-12]: completing goes through `completeTasks`, reopening through `reopenTasks`).
   - `renamePropertyKey(id, key, { confirmed? })`: R9, with the result `{ needsConfirmation: { views } }`, as R4.
   - Views keep `createViewTx`/`updateViewTx`/`deleteViewTx` (ADR 076 already put their checks in core), with `pinned` required in `ViewInput`: the app passes `true`, the agent's `create_view` passes what it was asked, default false (N3).
3. **"Needs a choice" is a result, not an exception or a callback.** An operation that would decide something the person should decide returns what is needed and writes nothing. That keeps core free of UI, and the agent gets the same question the app asks.
4. **R8 stays in the commands.** Placement by drag and ↑/↓ reordering are about a list on screen. `planListDrop` (already core) decides the placement. The agent's `move_task` passes `parent` and `position` explicitly.
5. **Tests:** each operation gets core tests with no command and no UI, naming the spec IDs ([VIEW-13]/[AGENT-10], [CMD-26], [TREE-11]/[AGENT-11], [DROP-07], [CMD-25], [CMD-23], [AGENT-12], [PROP-24]). Tests that went through commands only for one of these rules move to the operation. A guard: a new signature `tx-call-in-command` (rule `owner/tx-call-in-command`) counts calls of `…Tx` functions in `packages/core/src/commands/` other than through `operations/`. It starts from today's count and only goes down.
6. **Units of work, in order:** (a) `createTask` (R1, R2); (b) `completeTasks`/`reopenTasks` with Q34 (R3, R4; ADR 044 amended, [AGENT-11], [AGENT-12]); (c) `moveTasks`/`moveToView`, `deleteTasks` (R5, R7); (d) `changeTags`/`changeOption`, `updateTask` (R6); (e) `renamePropertyKey` (R9) and `pinned` (N3); (f) `agent-api.md`: "Tools call core operations" in place of "thin wrappers over core commands" ([AGENT-04]), the tool rows, [AGENT-13] for N3.

### What makes each rule true

Filled in as each unit lands.

- **Unit (a), `createTask` (2026-10-11).** `createTask(tx, ctx, schema, input)` in `packages/core/src/operations/tasks.ts` holds R1 and R2. It loads the view by `viewId`. When the view can take tasks (`isDropTarget`), it creates the task through `createTaskInViewTx` with the view's rules (`keepParent` for a task created below another, [CMD-22]). Otherwise a top-level task gets its own Inbox unless the input says `inbox: false`, and `inboxInstead` tells the caller when a view was given but couldn't hold it ([CMD-20]). A subtask inherits. `task.new`, `task.newBelow` and `task.newSubtask` (`packages/core/src/commands/defaults.ts`) call it through one helper, `newTask`, and word the [CMD-20] toast from `inboxInstead`. Making the rule one place fixed an instance of the gap: `N` on a top-level task in a view that can't hold tasks used to create it outside the Inbox, with no toast. The guard: the signature `tx-call-in-command` (`scripts/arch/signatures.ts`) counts `…Tx(` calls in `packages/core/src/commands/`; its starting count was raised under this ADR. Tests: `packages/core/src/operations/tasks.test.ts` ([VIEW-13], [AGENT-10], [CMD-10], [CMD-19], [CMD-20], [CMD-22]); the command test for `N` in `packages/core/src/commands/inbox.test.ts`; the signature's tests in `scripts/arch/arch.test.ts`.
- **Unit (b), `completeTasks`/`reopenTasks` (2026-10-11).** In `packages/core/src/operations/tasks.ts`. `completeTasks(tx, ctx, schema, { ids, subtasks? })` completes the open tasks among `ids` and leaves done ones alone (R3, [CMD-26]). When they have open subtasks not among `ids` and no choice was given, it writes nothing and returns `{ needsChoice: { tasks, openSubtasks } }` (R4, [TREE-11], [AGENT-11]). `completeTaskTx`'s `subtasks` is now required, so no caller completes a branch by default. `task.toggleComplete` keeps only the toggle ([CMD-26]: reopen when all are done, through `reopenTasks`), the toast's words and the question: it turns `needsChoice` into `askCompleteSubtasks`. Without a UI it refuses rather than choose. Spec: [TREE-11] says core holds the rule; [AGENT-11] and [AGENT-12] are in `docs/spec/agent-api.md` (phase 4: the tool and `update_task`'s refusal come with the agent and unit d); [CMD-20] got review F1's clause (a subtask keeps its parent). Tests: `packages/core/src/operations/tasks.test.ts` ([TREE-11], [AGENT-11], [TREE-12], [CMD-26]); ADR 044's command test in `packages/core/src/commands/commands.test.ts` now expects no completion without a UI; the callers of `completeTaskTx` in tests pass the choice.
- **Unit (c), `moveTasks`, `moveToView`, `deleteTasks` (2026-10-11).** In `packages/core/src/operations/tasks.ts`. `moveToView` refuses a view that can't take tasks before writing anything (R5, [DROP-07], [PROP-18]), then applies its rules (`applyViewToTasksTx`). `deleteTasks` deletes only the tasks without a selected ancestor and counts the subtasks that went with them (R7, [CMD-23]). `moveTasks` moves each task to the same parent and position: it can't chain several tasks one after another, because a `Tx` doesn't see its own writes (R-49 rewrites order keys). `task.moveTo`, `task.delete`, ↑/↓ (`task.moveUp`/`task.moveDown`) and `task.dropOnTask` call them; the last two keep their placement rule (R8, decision 4) and write through `moveTasks`. Tests: `packages/core/src/operations/tasks.test.ts` ([TREE-02], [TREE-04], [TREE-07], [CMD-11], [DROP-07], [CMD-23], [TREE-13]).
- **Unit (d), `changeTags`, `changeOption`, `updateTask` (2026-10-11).** In `packages/core/src/operations/tasks.ts`. Each call takes one kind of change (`add`, `remove`, `toggle`, or for tags `set`), so a caller can't send two that disagree. One `listAfter` holds R6 for tags and options alike: `add` merges, `remove` takes out, `toggle` adds the item, or removes it from every task when all of them have it ([CMD-25], [CMD-34]). `changeLists` skips a task whose list wouldn't change (§4 rule 1; before, a toggle touched every selected task). `changeOption` refuses a property that isn't a multi-select. `updateTask` changes one task's title, notes, dates, do time, own Inbox and Someday (null inherits again) and properties. It refuses `status` and any field it doesn't know, before anything is written ([AGENT-12]; the agent's input isn't typed), and stores empty notes as none. The `update` helper in `packages/core/src/commands/defaults.ts` runs it for each selected task as one undo step: `task.rename` without fields, the date commands, `task.setNotes`, `task.markProcessed`, `task.setFlag` and a property's value. `task.setTags` calls `changeTags` and a multi-select toggle calls `changeOption`. `tx-call-in-command` went from 35 to 25. Still counted: the row edit (`editTaskInRowTx`), indent and outdent, and the view, Trash, tag-settings, property and settings commands (unit e proposes how they leave the count). Tests: `packages/core/src/operations/tasks.test.ts` ([CMD-25], [CMD-34], [AGENT-12]); the command test for [CMD-25] moved there.

- **Unit (e), `renamePropertyKey` and `pinned` (2026-10-11).** `renamePropertyKey(tx, ctx, schema, { id, key, confirmed? })` in `packages/core/src/operations/properties.ts` holds R9. When views already use the new key and `confirmed` isn't given, it writes nothing and returns `{ needsConfirmation: { views } }` ([PROP-24]). It finds the property among `allProperties`, so a property flagged for a reserved key can still be renamed ([PROP-22]). `property.rename` turns the result into ADR 069's question. Undo ignores the empty step (`UndoStack.push`). N3: `createViewTx` takes `ViewInput & { pinned: boolean }`, so `pinned` is required and so no caller gets a default. `view.save` and `pinTaskAsViewTx` pass `true`, and the agent's `create_view` will pass what it was asked ([AGENT-13], added to `docs/spec/agent-api.md` with this unit; [VIEW-16] says the app's views start in the sidebar). `propertyByKey` (`packages/core/src/properties.ts`) is the one lookup by key, which the command also uses. Tests: `packages/core/src/operations/properties.test.ts` ([PROP-05], [PROP-24], [VIEW-16], [AGENT-13]); the app's side in `packages/core/src/commands/commands.test.ts` ([VIEW-16]).

## How the remaining writes leave the count (2026-10-11, unit e)

- Status: accepted (by owner, 2026-10-11, in conversation: "proceed as you proposed"), as written below.

After unit (e), `tx-call-in-command` is 24. These are the writes, by command file:

| Area | `…Tx` a command still calls |
|---|---|
| Views and the sidebar (`defaults.ts`) | `createViewTx`, `updateViewTx`, `deleteViewTx`, `resetViewTx`, `restoreBuiltinViewsTx`, `pinTaskAsViewTx`, `createSidebarGroupTx` (2 calls) |
| Tasks (`defaults.ts`) | `indentTx`, `outdentTx`, `editTaskInRowTx` (the row edit, [CMD-44]) |
| Tags and settings (`defaults.ts`) | `renameTagTx`, `deleteTagTx`, `setInheritedTx`, `setWeekStartTx` |
| Properties (`commands/properties.ts`) | `createPropertyTx`, `updatePropertyTx`, `changePropertyTypeTx`, `deletePropertyTx` |
| The Trash (`commands/trash.ts`) | `restoreTaskTx` (2 calls), `purgeTaskTx`, `emptyTrashTx` |
| Import (`commands/import.ts`) | `importDataTx` |

None of these commands adds a rule of its own around the write: each `…Tx` already holds its checks (a view's, ADR 076; a property's, ADR 069; a tag's, ADR 038). So what is left is a choice of shape, not rules to move.

**Proposal: every write a command makes is an operation, and the count goes to zero.**
1. Each of these functions moves into `packages/core/src/operations/` (`views.ts`, `properties.ts`, `tags.ts`, `settings.ts`, `trash.ts`, and `tasks.ts` for indent, outdent and the row edit), named as an operation (`createView`, `restoreTasks`, …) with ids in an `input` object. It moves rather than gets wrapped, so there is one entry point per write and no second name. Their other callers (the seed, other core code, tests) follow, and the type checker lists them. Code that moves meets every rule (§6), so some of it gets split on the way: `views.ts` is over its size limit today, and moving the view writes out pays part of that down.
2. Once the count is zero, the signature becomes a plain rule with no baseline: a command never calls a `…Tx` function. The agent's tools (Phase 4) call operations only, which is what [AGENT-04] will say in unit (f).
3. Three units, one per area, each with its own review: (e2) views and the sidebar; (e3) properties, tags and settings; (e4) the Trash, import, indent/outdent and the row edit.

**The alternative, which I don't recommend:** thin operations that call the `…Tx` functions. The count reaches zero sooner and nothing moves. But every write would then have two public names, and nothing would stop a tool from calling the `…Tx` one, which is the gap R-20 closes.

### What makes the remaining writes leave the count

- **Unit (e2), views and sidebar groups (2026-10-11).** `packages/core/src/operations/views.ts`: `createView`, `updateView`, `deleteView`, `setViewPinned`, `resetView`, `restoreBuiltinViews`, `createSidebarGroup` and `pinTaskAsView` were moved from `views.ts`, not wrapped, so there is one name per write. `checkView` moved with them, so every view written from input passes the same check (a key rename rewrites views' fields itself, ADR 069). The two order-key helpers (`nextViewOrder`, `nextSidebarGroupOrder`) stay in `views.ts`, where the `order-key-generation` debt is recorded, until R-49 gives order keys an owner. While moving, `view.pin`/`view.unpin` turned out to write the row directly (`tx.update('view', …)`), which the signature didn't count. They call `setViewPinned` now, and the signature also counts `tx.insert/update/upsert/upsertKnown(` in commands, with tests (`scripts/arch/arch.test.ts`). `tx-call-in-command` went from 24 to 16. Tests: `packages/core/src/operations/views.test.ts` ([VIEW-16], [VIEW-05]); the moved writes keep theirs in `packages/core/src/views.test.ts`, which now calls the operations.

## Sync impact

None on stored data. The operations write what the commands write today. R4 changes only who decides: core requires the choice.

## Revisit if

A second kind of client (the phone, Phase 5) needs an operation the list doesn't have: add it here, never in that client's commands.
