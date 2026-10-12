# Architecture guide

This guide is binding, like the spec (ADR 046). The spec says *what* the app does. This guide says *where* each thing lives and *how* it is done.

**Read it before writing code.** Keep it current: change it in the same commit as any code that adds, moves or replaces something it describes. The reviewer before each push (`docs/reviews/commit-review.md`) checks the code against it.

**These are defaults with reasons, not a cage** (ADR 046, decision 8). When a rule gives a worse result in a particular case, say so:
- write a local exception with its reason (see "Exceptions" at the end);
- if the rule is wrong in general, propose changing it.

Never contort the code to satisfy a check, and never silently work around one.

**Status of this guide.** The code doesn't yet meet it everywhere. The architecture review of 2026-10-01 (`docs/reviews/2026-10-01-architecture-review.md`, findings R-01…R-55) lists where it doesn't, and `docs/reviews/2026-10-01-decisions.md` records how each gap is to be closed. Rows and patterns marked *(to build)* name modules that don't exist yet. Until a module exists:
- new code must not add another copy of its concept;
- if you need the concept, build its owner first (the finding named in the row) and then use it.

---

## 1. Who owns what

Every concept has exactly one owner. Before writing code:
1. find the concept here;
2. search the code for an existing implementation;
3. extend the owner, and never copy it.

If the owner doesn't fit your case, change the owner in the same commit. If a concept has no row, add one in the same commit (or ask, when the right owner isn't clear). `scripts/arch/signatures.ts` lists, for the concepts it can recognise, a code pattern that may appear only in its owner; `arch:check` counts every other occurrence.

### Domain

| Concept | Owner | Use | Status |
|---|---|---|---|
| Built-in fields: names, aliases, labels (`label`, `shortLabel`), kinds (date, flag, …), inheritance | `packages/filter/src/fields.ts` | `BUILTIN_FIELDS` (with `inherit: { byDefault }` and three names, ADR 068: `label`, `shortLabel`, `word`); derived from it: `DATE_FIELDS`/`DateField`, `FLAG_FIELDS`/`FlagField`, `INHERITABLE_FIELDS`, `isDateField`, `isFlagField`, `builtinField`, `builtinName(name, form)`; a property as a field: `propertyField(p)` (its name for all three); core's `DEFAULT_INHERITED` (`settings.ts`); the panes' and Settings' words: `paneText`, `builtinPropertyRows` (`packages/ui/src/logic/fields.ts`); the editor's lists: `filterFields`, `sortableFields`, `groupOptions`, `fieldLabel` (`packages/ui/src/logic/editor.ts`). Never a literal list or label map of these names (signature `builtin-field-list`) | exists (R-01, ADR 068) |
| `tasks_v` columns, reserved names, valid property keys | `packages/filter/src/fields.ts` | `TASKS_V_COLUMNS` (core's projection test checks it against the real one), `ROW_FIELDS`, `RESERVED_NAMES`, `keyProblem`/`isValidPropertyKey` ([DATA-26]); a def whose key breaks the rule is `Schema.flagged`, kept out of `tasks_v`; every live def, flagged ones included, is `allProperties(schema)` (`packages/core/src/query.ts`) | exists (R-06, ADR 069) |
| A value shown as text, and text read as a value | `packages/core/src/values.ts` | `parseValue(def, text)`, `formatValue(def, value, style)` (`text`, `chip`, `edit`); options by `findOption` (`packages/filter/src/literals.ts`); an option the property no longer has: `UNKNOWN_OPTION`, `namesUnknownOption`, and `knownOptions` for every write that rewrites a stored list ([DATA-12], ADR 087); used by the panes, the picker (`typedValueItems`), quick entry, the rule editor, converting values and the chips | exists (R-02, ADR 071) |
| Durations | `packages/filter/src/durations.ts` | `parseDuration(text, { words })` (words in the panes, picker and quick entry; the short forms only in filters, [FILT-20]), `formatDuration` (`1h 30m`, [UI-13]) | exists (ADR 071, Q2) |
| Literal and tag syntax; validating a value | `packages/filter/src/literals.ts` | `parseYesNo`/`formatYesNo` (the one yes/no reader and writer, [PROP-21]), `literalProblem(type, value, options)` (core's `encodePropertyValue` and filter's validator both ask it), `tagProblem`, `normalizeTag`, `isTagWord`, `isTimeOfDay`; core wraps them to throw `CoreError` (`normalizeTagOrThrow` in `tasks.ts`); the grammar's `TagChar` is checked against `tagProblem` by a property test | exists (R-03, ADR 071) |
| Now, today, timezone, start of a day | core `Clock` (`packages/core/src/clock.ts`, ADR 073) | `ctx.clock` (`now`, `today`, `timeZone`, `dayStart`); `zonedClock(zone)`, `systemClock`, `clockOnDay(today)` (`?today=`), `localIsoDate(instant, zone)`, `dayStartIn(date, zone)`; filter gets `dayStart` in its `TimeContext`; `localTimeOfDay(instant, zone)`; today advances by `createTodayTick` (`packages/ui/src/logic/timing.ts`); tests use `fixedClock(today, zone)` | exists (ADR 073) |
| Date arithmetic, relative ranges, week start | `packages/filter/src/dates.ts` | `addDays`, `weekday`, `WEEKDAY_NAMES` and `shortWeekday` ("Sat": shown, and typed in quick entry's completion, so one list serves both; signature `weekday-names`), `startOfWeek`/`endOfWeek` (the week start always passed in, no default), `startOfNextWeek` (every "next week", ADR 072), `resolveRelRange`, `isIsoDate` (never a regex; signature `iso-date-regex`), `DEFAULT_WEEK_START`; the setting is read only by core's `weekStart(ctx)`, the one place that falls back to the default | exists (ADR 072, ADR 073 unit b) |
| Reading typed dates | `packages/core/src/dates.ts` | `parseDateInput`, `parseDatePhrase` (both take the week start; typed "next week"/"last week", ADR 072) | exists |
| Showing dates | `packages/ui/src/logic/format.ts` | `formatDayDate`, `formatShortDate`, `formatPaneDate` ("Today"), `formatHeaderDate`, `formatAgo`, `formatDeletedAt(iso, today, timeZone)`, `DATE_LOCALE` (weekday names from filter's `WEEKDAY_NAMES`); an instant becomes a date or time only through core's `localIsoDate`/`localTimeOfDay` with the clock's zone. Never `toLocaleDateString` (signature `locale-date-format`) | exists (ADR 073 unit c) |
| Order keys, sibling order | `packages/core/src/ordering.ts` | every key for every ordered table: `keyBetween(prev, next, id)` (a suffix from the row's id, so no twins), `appendKey`, `seedKeys(n)` (built-ins, the same on every device); `compareOrder` by (key, id) for every sort in code; `siblingsOf(tx, ctx, parent)`, the stored siblings with the transaction's own writes laid over them (`Tx.written`); `taskPositionKey` (re-keys twins before an insert between them); `movingBlock(ctx, ids)` (several tasks move as one block in tree order, a selected subtask with its parent) (ADR 081). Never `fractional-indexing` elsewhere (signature `order-key-generation`) | exists (R-49, ADR 081) |
| The fields a view refers to | `packages/core/src/view-fields.ts` | `viewFields`, `settingsFields`, `mapFilterFields` (with raw SQL), `sqlFragments`, `viewUsesKey` (fields and raw SQL, ADR 069) | exists (R-06; one `viewFields`, R-08) |
| Walking a filter tree | `packages/filter` (`hasRawSql` in `packages/filter/src/ast.ts`) | `foldFilter`, `mapConditions`, `hasRawSql` | `hasRawSql` exists (R-05); the rest *(to build: R-08)* |
| Scanning and quoting SQL | `packages/filter` (`scanSql` in `packages/filter/src/sql.ts`) | `scanSql` (the validator, the date binder and "Show SQL" walk its tokens; signature `sql-tokeniser`), `sqlNames` (the names a fragment uses; `SQL_KEYWORDS`), `sqlNamesKey`, `renameSqlKey` (ADR 069), `quoteIdent`; storage keeps `packages/storage/src/evolu/sql-parts.ts`, checked against the same corpus (`tests/integration/sql-scanners.test.ts`) | `scanSql` exists (R-08, ADR 069); `quoteIdent` *(to build: R-08)* |
| Walking the task tree | `tasks_v` (`ancestor_ids`, `depth`), plus one core helper | `MAX_DEPTH` from one place | *(to build: R-09)* |
| The `tasks_v` projection (inheritance, depth, ancestors, cycles) | core `packages/core/src/tasks-view.ts` | `tasksViewCtes(properties, { inherited, columns })`, through `withTasksView` (`query.ts`); the storage's own columns from `storage.columns`; a multi-select from its live `task_option` rows only (`optionList`, [DATA-40]) | exists (ADR 059) |
| Turning a `tasks_v` row into values | core `query.ts` | `decodeTaskRow`, `decodeJson` (JSON columns and multi-select `__own` decoded; every yes/no, built-in or custom, `true`/`false`, its `__own` also `null` when not set, ADR 071) | exists (R-10) |
| A view's grouping | core `packages/core/src/grouping.ts` | `GroupBy` (none, top-level task or a `DateField`), `StoredGroupBy` (what a stored view holds); readers ask `groupingOf(view)`/`groupFieldOf(view)`, never `view.group_by`; `viewProblems` reports any other grouping ([VIEW-18], ADR 074) | exists (Q11) |
| A row edit's result: what Enter saves when a task is edited in its row | core `packages/core/src/row-edit.ts` | `previewRowEdit(row, edit, properties)` → the own fields after the edit (an added option drops the ones the property no longer has, [DATA-12]) and which own fields a typed value replaces ([CMD-44], [UI-70]); `editTaskInRow` (`packages/core/src/operations/tasks.ts`, ADR 077) writes what it gives, only the fields that change; the entry row's summary and struck tints show it (`EntryField.vue`, given the task's `RowOwn` and its removed tints through `clearOf`); a property test checks the two agree (`row-edit.test.ts`) | exists (ADR 075 move 1) |
| Completion while typing a task: which fields, tags, options and dates are offered, in what order | core `packages/core/src/completion.ts` | `completionItems(text, caret, { properties, tags, dates })` → the items (ids, labels, inserts, the "Your properties" group, a date's date) ([CMD-43]); ui's `completionAt` keeps the first 12 (a display limit, the owner) and words the hints (a field's kind, a date) | exists (ADR 075 move 3) |
| Tag ranking: which existing tag a word means | core `packages/core/src/tags.ts` | `rankTags(word, tags)` (spelt so, then starting with it, then the rest), `tagsToAdd(words, tags)`, and `tagChoices(query, tags)` built on them: existing tags with "Create", several words to add, or why a word can't be a tag ([CMD-34], ADR 038). The picker (`tagPickerItems`, `packages/ui/src/logic/tags.ts`) and completion's tag items only turn it into their items | exists (ADR 075 moves 3–4) |
| Overdue: whether a task, or a due date, is past | core `packages/core/src/overdue.ts` | `isOverdue(task, today)` (open, do date before today; [UI-08], [VIEW-10]), `dueState(date, today)` (`overdue`, `today`, `later`; [UI-12]); `rowChips` picks the tone from them and `formatDue` only words the date. `today` comes from the clock (`ctx.clock`), never a second "now" | exists (ADR 075 move 5) |
| A task's own values (what it holds itself, not what it inherits) | core `packages/core/src/own-values.ts` | `ownValues(task, schema)` (quick entry's shape; a flag can be own off), `holdsOwn(own, field)`, `inheritedLists(task, schema)` (the multi-select values it shows but inherits: what an added option adds to, ADR 084); the row editor's tints (`ownTints`), the chips' muted look ([UI-44], `rowChips`' `own`), the detail pane's flags and the dev read `storedTask` all read it. Never a `__own` column outside core (signature `own-column-in-ui`) | exists (ADR 075 move 2) |
| A multi-select's value: one row per chosen option ([DATA-40]); a task's stored value of any property | core `packages/core/src/task-options.ts`; `storedValues` in `packages/core/src/properties.ts` | `writeOptionRows(tx, ctx, { taskId, propertyId, options })` makes the own options exactly a list (rows revived or deleted, a value left in its `task_prop` row cleared; `setPropertyTx`, the type change and `repairOldTypeValues` write through it), `optionLists(ctx, p)` reads every task's lists, `deleteOptionRows` goes with a deleted property; `storedValues(ctx, p, { liveTasks })` is the one reader of what tasks hold themselves (a multi-select's rows), for usage, option users and the type change (ADR 087 decision 6). Never the table named elsewhere in code, but by the projection (`tasks-view.ts`), the export's table list (`SYNCED_TABLES`, `packages/core/src/export.ts`) and storage's `TableName` (signature `task-option-table`) | exists (ADR 087 unit f) |
| What a view's drop and add rules do: a drop's preview, what a new task gets, the editor's check | core `packages/core/src/drop-rules.ts` | `planViewRules` (a drop), `dropPreview(schema, view, row)` (a drag's preview), `newTaskPlan(schema, view, row)` (creating a task, `isDropTarget`; [DROP-12]), `newTaskRules` (the editor's list, built on `newTaskPlan`, Q10), `blankTaskRow`, `dropRuleSamples`; what a rule may be: `ruleActions(type)`, `ruleFields(ctx)`, `ruleProblem(ctx, rule)` (in `viewProblems`, so saving and "needs repair" both apply it; the editor only reads typed text, ADR 076); the editor's check `dropRuleProblems` (`views.ts`, beside the branch rules it needs) runs `dropPreview` on each sample; never a second plan in the app | exists (ADR 068 decision 3) |
| View membership, counts; the palette's tasks | core `views.ts`, `packages/core/src/view-counts.ts`, `query.ts` | `matchingIds(ctx, schema, filter, ids)` (in SQL); `viewCounts(ctx, schema, views)` (one query; a view that needs repair has none, [PROP-18]); `paletteTasks(ctx)`. The app asks these, never `storage.query` | exists (R-15) |
| Where a new task's entry row goes on a level | core `packages/core/src/placement.ts` | `levelSorted(view, parent)` ([VIEW-11]), `entryPlacement(view, parent, manual)` ([CMD-29]); the store's `placeFor` only passes the open view | exists (R-15) |
| Where tasks that left a view went | core `packages/core/src/destinations.ts` | `destinationsOf(ctx, schema, ids, { views, from, narrowed })` → a view (with the do date), the quick filter, or none ([UI-42], [UI-59], [PROP-18]); the store words it | exists (R-15) |
| Sidebar order and ⌘ numbers | core | `sidebarOrder(views, groups)` | *(to build: R-12, Q8)* |
| Domain operations by id (create, complete, move, delete, …) | core `packages/core/src/operations/` (ADR 077) | one function per operation, `(tx, ctx, schema, input)` with ids in `input`, run inside the caller's transaction; holds every domain rule; a choice the person must make comes back as a result, never decided silently; UI commands and agent tools both call it. A command calls no `…Tx` write itself (signature `tx-call-in-command`, a plain rule with no baseline since unit e4). Today: `createTask` ([VIEW-13], [CMD-10], [CMD-20], [AGENT-10]); `completeTasks` (returns `needsChoice` for open subtasks, [TREE-11], [AGENT-11]) and `reopenTasks`; `moveTasks`, `moveToView` (refuses a view that can't take tasks, [DROP-07]), `deleteTasks` ([CMD-23]); `changeTags`, `changeOption` (one list rule for both, [CMD-25], [CMD-34]) and `updateTask` (refuses `status`, [AGENT-12]); properties (`packages/core/src/operations/properties.ts`: `createProperty`, the seed's and the test core's too; `renamePropertyKey`, which returns `needsConfirmation`, [PROP-24]; `updateProperty`, `changePropertyType`, `deleteProperty`); tags (`packages/core/src/operations/tags.ts`: `renameTag`, which returns `needsConfirmation` for a merge nobody chose, ADR 077 R10, [UI-65]; `deleteTag`); settings (`packages/core/src/operations/settings.ts`: `setWeekStart`, `setInherited`). Moving several tasks (`moveTasks`, `dropTasks`, `moveAmongSiblings`), indent and outdent (`indentTasks`, `outdentTasks`), all through `movingBlock` (ADR 081), and the row edit (`editTaskInRow`, writing what `previewRowEdit` gives) in `operations/tasks.ts`; the Trash (`packages/core/src/operations/trash.ts`: `restoreTask`, `purgeTask`, `emptyTrash`); import (`packages/core/src/operations/import.ts`: `importData`, which first asks every row in the file the check of its write through `importProblems`, `packages/core/src/operations/import-checks.ts`, and refuses a file with any problem, [EXP-09], ADR 088). Each write's check is a function that returns the problem (`taskFieldProblem`, `storedTagProblem`, `valueProblem`, `propertyDefProblem`, `viewShapeProblem`, `groupNameProblem`, `settingProblem`), so the write and the import share it; the property types are `PROPERTY_TYPES` (`packages/filter/src/fields.ts`). A new view's `pinned` is required (`createView`, N3); views and sidebar groups (`packages/core/src/operations/views.ts`: `createView`, `updateView`, `deleteView`, `setViewPinned`, `resetView`, `restoreBuiltinViews`, `createSidebarGroup`, `pinTaskAsView`; `checkView` applies to every view written from input. A key rename rewrites the views that use the key itself, `renamePropertyKey`). A command writes no row itself either (`tx.insert/update/upsert`, the same signature) | exists (ADR 077 units a–e4) |
| Commands: from the selection to an operation; keys; menus | core `commands/` (`registry.ts`, `defaults.ts`; `kit.ts` the helpers every definition uses; `trash.ts`, `import.ts`, `properties.ts`, `tags.ts`, `settings.ts` by area) | `add({ id, title, keys, when, run })`; `undoable()` for data changes; a command emits through `ctx.notify` (a `RunContext`) and `registry.run` returns its events (ADR 061); it declares `screen` (`stays`/`goes`) and, for `task.*`, `lingers` (ADR 064): the app reads those, never a list of ids (signature `command-id-list`); a picker runs the command that opened it | exists (ADR 013, ADR 061, ADR 064) |
| Transactions and undo | core `tx.ts`, `commands/undo.ts`, `commands/undoable.ts` (`undoable()`), `inTx` (`tasks.ts`) | `inTx(ctx, tx => …)`; `tx.upsertKnown` for rows the caller already read (an import, ADR 063); every data command, import included, is one undo step. `Tx` writes only what changes a row (`changed`: each value against the row as read with the step's earlier writes over it; `COLUMN_GROUPS` written whole; `updated_by` with a change, or alone for a touch; ADR 084), so no call site compares for itself. A `ChangeSet` records the rows a command touched (created or not, `after`, `original`); undo and redo work out their writes when they run, only through `revert(ctx, set)` and `reapply(ctx, set, undone)` (`packages/core/src/undo-rows.ts`, ADR 080), never by writing a stored inverse: a row is put back only while it still holds what the step left, compared by column group (lifecycle, completion, position), and signed by this device; a created task is removed for good (`removedForGood`) unless it changed or a subtask stays under it; what was kept is a `kept` event, worded by `keptText` ([CMD-46]) | exists (ADR 080) |
| A row's lifecycle: live, in the Trash, gone for good | core `packages/core/src/lifecycle.ts` | every transition's write set, each with all three columns (`isDeleted`, `deleted_at`, `purged_at`; §4 rule 6), plus the marker `creation_undone` in the same column group for an undone creation: `trashed(at)`, `purged(deletedAt, at)`, `revived(table)`, `removedForGood(table, at)` (which marks the row `creation_undone`), `revivedCreation(table)` (clears it: redo, and a merge import that brings the row back, [EXP-05], ADR 080 decision 7), `revivalOf(row, values)` (any other write that makes a marked row live clears it too, applied by `Tx` to every write, ADR 089); one precedence for every reader (gone for good, then the Trash, then live): `taskIs(state, alias)` in SQL (`tasks_v` and every task query), `lifecycleOf(row)` in code (ADR 080, ADR 082); a mixed row is found by `lifecycleMixed()` and settled by `settledLifecycle(row)` (ADR 087); only `task` has a Trash, and the other tables' "not deleted" is `notDeleted(alias)` in SQL, `isLiveRow(table, row)` in code. Never a lifecycle column written, nor a `purged_at` or `isDeleted` test, elsewhere (signatures `lifecycle-write`, `lifecycle-read`) | exists (ADR 080, ADR 082, ADR 087 unit d) |
| Settings that sync | core `settings.ts` | `getSetting`, `setSettingTx` (one row per independent value, Q27: `week_start`, and each built-in field's `inheritedKey(field)`, read by `inheritedFields`, ADR 084); a command changes one through an operation (`packages/core/src/operations/settings.ts`) | exists |
| State kept on one device only | `LocalState` (`packages/storage/src/adapter.ts`) | `localState.get/set`; the app imports it from storage; ui declares only what it uses (`ThemeStore`), since ui never imports storage (ADR 059) | exists |
| Wording a spec ID defines (toasts, questions, counts); plurals | core, next to its command; plurals in `packages/core/src/plural.ts` | `plural(n, one, many)` (every count in core, ui and the app; signature `hand-written-plural`); a command's toast: `toastFor(events, words)` (`packages/core/src/commands/toasts.ts`, ADR 061), with dates, titles and labels shown by the caller's `ToastWords`; property warnings `keyTakeoverText`, `previewTypeChange(…).rawSql` (`packages/core/src/properties.ts`, ADR 069) | `plural` exists (R-13 part); wording still in components *(to build: R-13)* |
| Repairs after sync or import; opening an account | core `maintenance()` and `startAccount(ctx, { created })` (`packages/core/src/maintenance.ts`) | `startAccount` at start: it writes the built-in views only into an account this device just created (`seedNewAccount`, ADR 083), then runs `maintenance()`; `maintenance()` at start and in the job each change posts, never in a refresh; writes only what needs repair; the only caller of its parts (signature `repair-outside-maintenance`). Today: cycles (`repairCycles`, `packages/core/src/cycles.ts`: the lowest id in a loop to the top level, in id order, ADR 086); what the repairing device tells the person is `repairToast(report)` (one sentence per kind), which the store shows after `startAccount` and after each change's `maintenance()`; every repair writes through `repairContext(ctx)`, signed `REPAIR_DEVICE` (`packages/core/src/app-info.ts`, N2), and a pass repeats until it writes nothing (`repeatPasses`, at most `MAX_REPAIR_PASSES`, then a warning; ADR 087); the footer's words for a label are `updatedByText` (`packages/core/src/updated-by.ts`); new repairs live in `packages/core/src/repairs/**`, one module each: duplicate property keys (`repairDuplicateKeys`, `packages/core/src/repairs/keys.ts`, Q29; `loadProperties` shows only the lowest id for a key until then), live tasks under a deleted parent (`repairOrphans`, `packages/core/src/repairs/orphans.ts`, Q32: to the Trash with the parent's `deleted_at`), task rows whose lifecycle columns disagree (`repairLifecycleMixes`, `packages/core/src/repairs/lifecycle-mixes.ts`, applying `lifecycleMixed`/`settledLifecycle` from `lifecycle.ts`; a Trash row without a time gets the repair's, before the orphan repair runs, ADR 090), values of a property's old type after a type change raced a write, and a multi-select's value left in its `task_prop` row (`repairOldTypeValues`, `packages/core/src/repairs/old-type-values.ts`, [DATA-41], ADR 088: converted through their text form, else set aside; a string naming no option stays, ADR 087 decision 5; a list of option ids becomes the rows as it is, ADR 090) | exists (ADR 057, ADR 087, ADR 088 decision 1, ADR 090) |
| Deterministic ids | `packages/core/src/ids.ts` | one function per formula, each permanent once synced (§4 rule 8): `taskPropId` ([DATA-21]), `taskTagId` ([DATA-25]), `taskOptionId` ([DATA-40]), `settingId` ([DATA-27]), `builtinViewId` ([VIEW-02]), `seedRowId` (the datasets, ADR 050); `ids.test.ts` pins each to a literal id, on both adapters. The derivation itself is the adapter's `idFromString` (`packages/storage/src/adapter.ts`, implemented in `packages/storage/src/sqlite-adapter.ts` and `packages/storage/src/evolu/adapter.ts`, held equal by the contract test). Never an id derived from a string elsewhere (signature `id-formula`) | exists (R-55) |
| This device's label: what it signs writes with | `packages/core/src/device.ts` (ADR 091) | `deviceLabel(localState, platform)` (read once at start; the platform's name, `platformName(userAgent, maxTouchPoints)`, until one is chosen), `renameDevice(localState, ctx, label)` (checks `labelProblem`, keeps it on the device and signs later writes with it, [CMD-48]); the reserved labels are `AGENT_DEVICE` and `REPAIR_DEVICE` (`packages/core/src/app-info.ts`). A label is never an identity (§4 rule 5). Never a label written out in product code (signature `literal-device-label`) | exists (R-53) |
| The display name | `packages/core/src/app-info.ts` | `APP_DISPLAY_NAME` | exists |

### App and UI

| Concept | Owner | Use | Status |
|---|---|---|---|
| Running work in order | app `apps/app/src/runner.ts`; what a job acts on: `apps/app/src/target.ts` | `enqueue(job, name)` (awaited) and `post(job, name)` (not awaited): one serial queue with a watchdog; a failure is reported and never stops it. Only the store's entry points enqueue; code inside a job calls internal functions directly (ADR 053). Signature `hand-made-queue`. Every job acts on a `Target` pinned when it is queued (ADR 055): `run(id, args, target = now())`; `on(ids)` for a pane, a row's checkbox or a drag; `runNow` and `context(target)` require one, and the UI actions a command calls come from it (`uiFor`). Only a key (`runKey`, the entry row) takes `now()` at its turn. Selecting clicks are posted (`select`); `selectNow` only inside a job | exists (R-21, R-22) |
| Knowing that data changed | `StorageAdapter.onChange` | a counter, never compared values: on Evolu `max(rowid)` of its history, on the stand-in a count of writes; fires before `mutate` resolves for this device's writes (ADR 057, contract test) | exists (R-46) |
| Refreshing | app `refresh`; when: `apps/app/src/changes.ts` | the one trigger is `onChange` (`trackChanges`): a command's job catches up at its end (`changes.catchUp()`), a change from elsewhere posts its own job; what a screen shows beyond the list is `reloadScreen()`, a step of the refresh (ADR 057) | exists (R-23) |
| Reporting errors | `apps/app/src/errors.ts`; storage classifies its faults (`StorageFault`, `packages/storage/src/evolu/faults.ts`); the words in `packages/core/src/problems.ts` | `afterFault(problems, fault)` → the "no database" screen or the banner; `problemText(error, command, log)` → a `CoreError`'s words or "Couldn't finish …", for a toast or a field ([UI-73], ADR 052) | exists (R-24) |
| What Esc closes, and what a queued key does at its turn ([CMD-28]) | `apps/app/src/escape.ts` | `closeInnermost(state, closeScreen)`: the innermost thing open at the Esc's turn (a screen, the question, a picker, the row editor, the entry row, the pane), else the selection; the `detail.close` command and a queued Esc that `runKey` would otherwise drop both call it. `runsAtItsTurn(state, closeScreen, { keys, quickAtPress, quickNow })` (the store's count of `F`'s focus requests, never reset): a key typed for a field that opened before its turn (a picker, the row editor, the entry row, a question, or the quick filter since the key was pressed) is no shortcut; `runKey` asks it | exists |
| Keyboard | core registry + ui `useKeymap(scope, map)` | `keyString`, `formatKeys` for every key shown | registry exists; `useKeymap` *(to build: R-25)* |
| Context menus | ui `ContextMenu.vue`, items from the registry | | *(to build: R-26)* |
| Confirmations | ui `ConfirmDialog.vue` (questions), `ConfirmButton.vue` (two-step) | | `ConfirmDialog` exists; `ConfirmButton` *(to build: R-26)* |
| Comboboxes | one shared implementation (Reka's Combobox) | | *(to build: R-26)* |
| List selection | `packages/ui/src/logic` `ListCursor` | `move`, `select`, `reconcile` (next, else previous, Q16); today the reconcile step is `followRows(before, after, selection, cursor)` in `packages/ui/src/logic/rows.ts` ([UI-48]), which `ListCursor` absorbs | `followRows` exists (R-15); `ListCursor` *(to build: R-27)* |
| Tasks leaving a view: countdowns ([UI-17]) | `apps/app/src/linger.ts` | `Linger`, `lingerTimers` (pause while edited, expire), `statusChanged` ([CMD-33]: completing or reopening ends a countdown) | exists (R-42) |
| Showing what quick entry reads: tinted text, the line saying what Enter does | ui `QuickEntryText.vue` (pieces from `tintPieces`, `packages/ui/src/logic/quick-entry.ts`), `QuickEntrySummary.vue` (from `quickSummary`) | the entry row (`EntryField.vue`) and Help's example ([UI-71]) both draw with them; never a second copy of their markup (ADR 075 move 6) | exists (ADR 075 move 6) |
| Toasts | ui `Toast.vue` (reports pointer and focus only); state in `packages/ui/src/logic/toast.ts` (`createToasts`); text from core's `toastFor(events, words)` (ADR 061), the words' dates, titles and labels from the app's `toastWordsFor` (`apps/app/src/toast-words.ts`); a repair's text from core's `repairToast` (ADR 086) | [UI-72]: 6 s (`TOAST_MS`), held while hovered or focused, then a fresh 6 s; an Undo toast records `undo.version` and goes once the history moves on; its button posts `undoFromToast()`, which checks the version at its turn (ADR 060) | exists (ADR 060, ADR 061) |
| Timings and pointer thresholds | `packages/ui/src/logic/timing.ts` | named constants only; `timerNow()` for timers (never a date) | *(extend: R-14)* |
| Colours, fonts, radii, sizes, shadows | `packages/ui/tokens.css` | CSS variables | *(extend: R-32)* |
| Side panes | ui `Pane.vue` (`complementary` landmark) | | *(to build: Q12)* |

### Tests and tooling

| Concept | Owner | Use | Status |
|---|---|---|---|
| A core for tests | `packages/core/src/testing.ts` | `createTestCore({ adapter, clock })`, `fixedClock`; reads through core: `readTask`, `liveTasks`, `childTitles`, `taskByTitle`; `storedRows` only for rules about rows themselves (ADR 049) | reads, `openTestCore({ adapter })`, `testCore()` and `coreOn(storage)` exist (ADR 049); `fixedClock` *(extend: R-39)* |
| Fixture and seed data | `@cinnabar/core/seed` (`packages/core/src/seed/`); `FIXTURE_PROPERTIES` and `FIXTURE_TODAY` in `packages/filter/src/testing.ts` | `seedFixture(storage)`, `seedLarge(storage, { tasks })`, `hasTasks(storage)` (a dev seed fills only an empty database): built through core's Tx functions, ids from a fixed sequence, readable names through `idOf`/`nameOf`; `fixtureDefs()` and `fixedClock()` in core's `testing.ts` | exists (ADR 050) |
| Sync tests | `tests/sync/harness.ts` (Evolu replicas, `isolated`, through `tests/sync/relay.ts`); `packages/storage/src/contract.test.ts` (both adapters) | `createReplicas([...])`, `settled()`, `concurrently(edits)`; every new write path gets a two-replica test (§4 rule 10) | exists (ADR 049) |
| E2E helpers | `tests/e2e/support/`, one module per job (ADR 058) | `fixtures.ts`: `test`, `expect`, `APP`, `EMPTY_APP` (a new install, no seed), `openApp(page, { linger })`; `keys.ts`: `mod`; `shown-keys.ts`: `shownKeys()`; `timing.ts`: `lingerMs`; `rows.ts`: `row`, `activeTitle`, `taskPane()`, `listRowCount()`; `entry.ts`: `entryOpen`, `enterTasks`, `pickerOpen`, `pinAsView()`; `queue.ts`: `holdQueue()`/`releaseQueue()` (ADR 055), `queueIdle()` (wait for queued jobs before asserting that something didn't happen); `device.ts`: `storedTask()` (reads through core), `syncedChange()` (the one raw write), `storageFault()`; `import.ts`: `importFile()`; `dataset.ts`: `largeExport(n)` (the large dataset built through core in Node, ADR 056). No barrel module: a spec imports each helper from its module, so a change to one runs only the specs that load it. Specs never ask `process.platform` or `__cinnabar` (signatures `e2e-platform`, `e2e-app-handle`) | exists (R-41, ADR 058) |
| Script helpers: path kinds, test globs, git, spec IDs, numbers | `scripts/lib/paths.ts`, `scripts/lib/git.ts`, `scripts/lib/spec-ids.ts`, `scripts/lib/stats.ts` | `isCode`, `isTestFile`, `pathKind`, `docsOnly`, `storiesCanSee`, `TEST_GLOBS`, `UNIT_TEST_GLOBS` and `PERF_TEST_GLOBS` (also `vitest.config.ts`), `git()` (throws unless `allowFail`), `SPEC_ID`/`specIdsIn`, `median`, `REPORT_DAYS`/`daysBefore` | exists (R-41) |
| Which tests a change can affect (the test tiers) | `scripts/test-impact/` (`choose.ts`; `syntax.ts` for lines without coverage; `imports.ts` for what a spec loads in Node) | `choose()`; `passedOn()`, the commit gate (ADR 054); `waitForFullRun()`/`acquireFullRunLock()` (`tier-lock.ts`): the tiers never run at once on a machine (ADR 065), and `npm test`, `npm run typecheck` and `npm run arch:check` wait for a full run too, except its own steps (`FULL_RUN_PID_ENV`; `scripts/wait-for-full-run.ts`, ADR 085); `webkitFaultsBetween()` (`environment.ts`): WebKit's own faults reported beside SLOWER lines (ADR 066); `strayTestProcesses()`/`strayNote()` (`strays.ts`): the full run names Vitest or Playwright processes of either checkout already running when it started, beside its timing, and never stops them (ADR 092); `tracesFromReport()`/`keepTraces()`/`pruneTraces()`/`traceCost()` (`traces.ts`): the full run traces every WebKit test and keeps the SLOWER ones' traces (ADR 078); `browsersFor()`/`checkBrowsers()`/`browserNote()` (`browsers.ts`, with the entry point `scripts/check-browsers.ts`): each tier launches its browsers before its end-to-end steps, and a failure is a `browsers` step, not escapes (ADR 067); `neverStarted()` (`analysis.ts`): a test that failed in 0 ms is neither an escape nor flaky (ADR 070); every path has a `pathKind()` (`scripts/lib/paths.ts`), and an unknown one runs everything; `storiesCanSee()` decides the snapshots; a change to a file a spec loads in Node (`nodeClosure()`: its helpers and the code they run) runs that spec (ADR 058); removed text chooses the specs that `mentions()` it as a whole word, from code only when it looks shown (ADR 062) | exists (ADR 042, ADR 048, ADR 058, ADR 067) |
| Architecture checks | `scripts/arch/` (`signatures.ts` for ownership patterns; `periodic.ts` for the periodic review, paused while the last one has open findings, ADR 065) | `npm run arch:check`, `npm run arch:ratchet`; `scripts/arch/test-names.ts` runs the signature `test-name-apostrophe` alone, first in `npm run typecheck`, so a straight `'` in a single-quoted test name is named before the type checker's syntax error (ADR 085) | exists (ADR 046) |
| The Mac app's Tauri configuration and its Content-Security-Policy | `scripts/lib/tauri-config.ts`, written into `apps/app/src-tauri/tauri.conf.json` by `npm run gen` | `tauriConfig()`, `APP_CSP` ([SYNC-18], ADR 093); `npm run gen:check` refuses a hand edit of the generated file. Anything the app loads from elsewhere (Phase 4's relay) is added here, by name | exists (R-55) |
| The review gate before a push | `scripts/review/` | `npm run review:record` (refuses a result whose `head` isn't HEAD, `headProblem`); the `pre-push` hook | exists (ADR 046, ADR 047, ADR 070) |

---

## 2. What each layer may contain

Imports are checked by `.dependency-cruiser.cjs`. These contracts go further: they say what a layer's *code* may do.

- **`packages/filter`.** Pure functions over the filter language, values and dates. No I/O, no clock (time arrives as arguments), no other workspace package.
- **`packages/core`.** Every rule that decides a value, a membership, an order, or what is written. It touches data only through the `StorageAdapter` interface and never names an Evolu system column (`ownerId`, `createdAt`, `updatedAt`, …). No Vue, Tauri, DOM or Evolu.
- **`packages/storage`.** Adapters and the physical schema. No domain rules (the `tasks_v` projection is core's, ADR 059). Evolu's details stay behind the adapter: the error types, the system columns, how changes are detected.
- **`packages/ui/src/logic`.** Presentation (ADR 075). Code belongs in core when it decides any of these:
  - a value that is stored, or which one (what Enter, a pick or a drop will write);
  - what a stored value means (own or inherited, overdue, which option a word names);
  - which choices are offered for a value, and in what order, when the first one is what Enter takes.

  `ui/logic` keeps how things are shown: text formats and the wording of display-only text, tints and tones, chip shapes, positions and layout, key maps, list cursors and selection (Q16), timers for the UI, DOM and focus. The test: if the agent (`apps/agent`) or the phone, reimplementing a `ui/logic` function, could give a different answer from the desktop, it is in the wrong layer. A preview of a write calls the core function the write uses; the app and ui never name a core write (`…Tx`, `inTx`; signature `core-write-in-ui`).
- **Components (`.vue`).** Bind props, emit events, run commands. A component holds UI state that belongs only to itself (a hover, an open menu). Logic beyond a few lines moves to a `.ts` module with unit tests. No component tests: logic is unit-tested in `.ts`, behaviour by E2E, looks by snapshots (Q20).
- **The app (`apps/*/src`).**
  - Holds UI state, wiring, and calls into core.
  - No SQL. No domain decisions. No writes to synced data except through commands and `maintenance()`. No `document` access in state modules (inject what they need, such as `isTextFocused`).
  - A module with unit tests (`runner.ts`, `linger.ts`, `target.ts`) doesn't import `@cinnabar/ui`: its index loads `.vue` files, which Vitest can't. Inject what it needs from ui (`timerNow`, `taskOfKey`).
  - App state is read-only outside the store: components change it through store actions and commands, never by assignment.
- **Scripts (`scripts/`).** An entry point (`scripts/*.ts`, run by npm) only wires: it reads files, runs commands and prints. Every rule it applies (what to run, how to name a result, what counts as passed) lives in a module beside it with unit tests, so the two tiers and the hooks share one copy.
- **Tests.** They assert behaviour through public APIs: core's reads and `testing.ts` helpers, or the UI in E2E. They never query storage tables directly, with one exception the owner chose (2026-10-02, ADR 049): rules about rows themselves ([DATA-20]–[DATA-25], the §4 write rules, stored columns no read exposes) read rows through `storedRows()` in `testing.ts`. E2E tests read through `storedTask()` and simulate another device only through `syncedChange()`. The signatures `test-reads-storage` and `e2e-storage` check it. Every spec rule has a unit test at the layer that owns it. An E2E test proves the wiring, but never stands alone.

---

## 3. One way per job

| Job | The way | Not |
|---|---|---|
| Change data | A command in `packages/core/src/commands/defaults.ts` that calls a core operation (`packages/core/src/operations/`, ADR 077) inside `undoable()` (or `inTx` for non-undoable system work) | Calling a `*Tx` function or `storage.mutate` from the app or the UI |
| Change UI state | A store action, or a `ui.*` command when the user can trigger it | Assigning to `store.state` in a component or in `App.vue` |
| Run anything that reads or changes list state | `enqueue()` or `post()` (ADR 053), at the store's entry points only. Pin the target when queuing (`run`'s default, or `on(ids)` for something that belongs to rows); only a key resolves it at its turn (ADR 055) | `queue = queue.then(…)` by hand; `enqueue` from code that runs inside a job (it waits for itself); reading `state.selection`, `state.activeId` or the open view inside a queued job, or calling `now()` there outside `runKey` and the entry row; selecting synchronously from a click |
| React to data changes | `StorageAdapter.onChange` → `trackChanges` → `refresh` (ADR 057); the one other trigger is a new day (`createTodayTick` in `packages/ui/src/logic/timing.ts`, started by `watchToday` in `apps/app/src/today.ts`; the store posts a refresh job; ADR 073) | An extra `refresh()` or `loadOutline()` after a command that changed data (a view switch or the quick filter still reloads the list it shows); a reload in a command's `after`; a repair inside `refresh`; naming `ownerId`, `createdAt` or `updatedAt` outside storage (signature `evolu-system-column`) |
| Report a problem | `problemText()` for a command's error, `afterFault()` for storage (ADR 052); `CoreError` for user-facing errors; "needs repair" is `viewNeedsRepair`, checked before a query | `catch {}`, `.catch(() => fallback)` to hide an error, `console.warn` only, raw error text on screen |
| Handle a key | A registry command with `keys`; component-local keys through `useKeymap` *(R-25)* | A raw `@keydown` with its own `stopPropagation` rules |
| Show a key | `formatKeys` / the key-hint helper, from the registry | A literal glyph such as "⏎" or "⌘K" |
| Show a menu, a confirmation, a list to pick from | `ContextMenu`, `ConfirmDialog`/`ConfirmButton`, the shared combobox *(R-26)* | A new hand-rolled menu or listbox |
| Track a selection in a list | `ListCursor` *(R-27)* | Another `move`/`select` implementation |
| Show text the spec words | Core builds it next to its command; `plural()` | Building it in the store or a component |
| Wait or time something | A named constant in `timing.ts` | A number literal in `setTimeout` or a test's `waitForTimeout` |
| Style something | Tokens from `tokens.css` | A literal colour, font, radius, size or shadow |
| Decide which tasks a view shows | `compileFilter` / `evaluateFilter`, and core's view functions | A hand-written query or check in the app |
| Read data in the app or the UI | A core function (`queryTasks`, `viewCounts`, `matchingIds`, …); dev seeding through `@cinnabar/core/seed` (`hasTasks`) | `storage.query` or `storage.mutate` outside core and storage, with or without type arguments (signature `storage-outside-core`) |
| Detect raw SQL in a filter | `hasRawSql` (`@cinnabar/filter`) | `JSON.stringify(filter).includes('"sql"')` |
| Compare positions | (`order_key`, id) with plain `<` (`compareOrder`) | `localeCompare`, or creation order |
| Tell whether something changed | A counter or an identity | Comparing values that can repeat |

---

## 4. Rules for every write (sync safety)

These rules hold from now on, not only in Phase 4. Every device writes independently, and Evolu merges column by column, the later write winning.
1. **Write only the columns that changed** (Q27). `Tx.changed` enforces it for every update and upsert (ADR 084), so a call site passes the values it means and never compares for itself.
2. **Never read, change and write back a value that two devices could edit independently.** That covers a JSON map of settings, or a list of chosen options. Give each independent value its own row: one setting row per inherited field (Q27), one row per chosen option (Q28), one row per tag (DATA-24).
3. **A rule enforced only by the writer isn't enforced.** Sync and import can store anything. Every invariant needs a reader that tolerates its violation (showing "needs repair", hiding a twin, …) and a deterministic repair in `maintenance()` that every device computes identically: lowest id wins, ordered by id, signed `repair`.
4. **Nothing writes synced data at start-up or on refresh** (R-45). Seeding happens when an account is created. Repairs run in `maintenance()`, not in the read path: at start and after each change, writing only what needs repair (ADR 057).
5. **Identity is an id or a counter.** Never a value that can repeat, a label (device labels aren't unique, Q31), or a device clock. A time may *order* rows ("newest first"), with (`order_key`, id) breaking ties so every device draws the same order; it never identifies one. The one named exception: a deletion's `deleted_at` groups a deleted branch in the Trash, because one transaction writes it to the whole branch, and a collision only changes what one Restore brings back (ADR 093).
6. **Lifecycle columns move together.** Deleting, restoring and purging write `isDeleted`, `deleted_at` and `purged_at` together. Completing writes `status` and `completed_at` together. Moving writes `parent_id` and `order_key` together (R-48, Q30).
7. **Positions are (`order_key`, id).** New keys come from `keyBetween`, which adds jitter (Q26).
8. **Deterministic ids are permanent.** Their formulas live in `ids.ts` and never change once synced (R-55).
9. **Undo is a write like any other.** It reverts only rows that still hold what the command left, and it is signed by this device (Q30).
10. **Every new write path gets a two-replica test** on the sync harness (`tests/sync/`, ADR 049): `createReplicas`, then the writes inside `concurrently()`, then assert both devices agree.

---

## 5. Recipes

### Add a command (anything the user can do)
1. Spec first: the rule and its ID in `docs/spec/commands.md` (or the area's file); the key in the keymap table if it has one.
2. Domain logic: the core operation it needs, by id, with unit tests citing the ID. Reuse the owners above.
3. The command, in `packages/core/src/commands/defaults.ts`: `add({ id, title, keys, when, run })`.
   - `run` turns the context (selection, view) into operation calls inside `undoable()`, with a label naming what changed ([CMD-30]).
   - `when` states when it applies. Remember bug pattern B in `docs/guidance-log.md`: several selected tasks.
4. UI: a button or menu item runs the command by id, and its hint comes from the same id ([UI-61]).
5. E2E: one test for the wiring, by keyboard ([CMD-06]).

### Add a setting
1. Decide where it lives:
   - a preference that should be the same everywhere goes in a synced setting (`setSettingTx`), one row per independent value;
   - something about this device or this window (theme, expanded rows, the last view) goes in `LocalState`.

   Say which in the spec ([DATA-27] or [DATA-13]).
2. The default is worked out when read, never written at start-up.
3. A command to change it ([CMD-01]), so it has a keyboard path.
4. Readers get it from one function in core (e.g. `weekStart(ctx)`), never from a second copy kept in the store.

### Add or change a property type, or a value's format
1. The codec in core (`parseValue`/`formatValue`), the validation in `filter` (`literalProblem`), and the field catalogue. Never a parser in a component or the store.
2. The filter grammar, if filters can name it, with [FILT-05]/[FILT-06] round-trip tests.
3. Type changes and their effect on stored values and on views (the raw-SQL warning, N7).

### Add a screen or a pane
1. The store: a state module for its UI state (no SQL), and its selection through `ListCursor`.
2. Components: bind and emit only. Use `Pane.vue` for a side pane, and the shared menu and confirmation components.
3. Keys: the registry or `useKeymap`. Escape behaves as [CMD-28] says.
4. Tests: logic in `.ts` with unit tests, a story per component ([UI-28]), and E2E for the wiring.

### Fix a bug
1. Reproduce it with the owner's steps first (bug pattern J in `docs/guidance-log.md`: do things twice).
2. Name its class: which rule or owner was missing or ignored? Find every other instance and fix them all.
3. Add a guard: a test, and a lint or ownership check when the class can be recognised mechanically.
4. Ask how the guidance could have prevented it, and write the answer in `docs/guidance-log.md` (ADR 046, decision 8).

---

## 6. Guard rails

`npm run arch:check` runs the structural checks. It is part of `verify:quick` and of the pre-commit hook. The pre-commit hook also refuses a tree that `verify:fast` hasn't passed on (`scripts/commit-gate.ts`, ADR 054).
- The type checker (`npm run typecheck`, in `verify:quick` and the pre-commit hook) covers every package and app, the scripts (`tsconfig.scripts.json`) and the end-to-end specs and helpers (`tsconfig.e2e.json`, which Playwright only strips of types).
- ESLint (`eslint.arch.config.js`): size limits, complexity, `no-floating-promises` without `void` (the owner, 2026-10-02: a `void` can hide a promise that rejects; existing ones are baseline debt, removed as their code is touched; a queued job uses `post()`), no empty `catch`.
- stylelint (`stylelint.arch.config.js`): the colour rules on `.vue` files too, and radii, font sizes, font families and shadows from tokens.
- dependency-cruiser (`.dependency-cruiser.arch.mjs`): `apps/` never imports `tests/`; Evolu only in storage.
- jscpd (duplicated lines) and knip (unused files, exports and dependencies).
- The ownership signatures (`scripts/arch/signatures.ts`), and spec IDs whose only tests are end-to-end.

It compares the results per rule and per file with `scripts/arch/baseline.json`:
- **It fails** if any count rises, or if a new file or a new rule has violations.
- **After fixing violations,** run `npm run arch:ratchet`, which lowers the baseline (it never raises it), and commit the result.
- **The baseline itself is checked against the committed one:** no count, per rule and file, may rise, however the file was changed. A Claude Code hook also refuses hand edits.
- **Code moved into a new file meets every rule.** Nothing can be added to the baseline for a file without a raise. When splitting `store.ts`, fix each extracted module's problems as you go.
- **Counts below the baseline** must be ratcheted (`npm run arch:ratchet`) in the same commit; `arch:check` fails until they are. That way no slack is left for a file to get worse again.
- **Raising a rule's total** (a new rule taking on today's violations, or a real raise) needs an ADR the owner accepted that names the rule: `npm run arch:check -- --raise <rule> --adr <NNN>`. It is recorded in `scripts/arch/raises.json`, and `arch:check` refuses a raise whose ADR is missing, not accepted, or doesn't name the rule.
- **A merge conflict in the baseline:** take either side (`git checkout --ours scripts/arch/baseline.json`), then `npm run arch:ratchet`. During a merge, the reference is the larger of the two parents' counts. If the other side recorded a raise in `scripts/arch/raises.json`, take that side's baseline instead. If both sides raised, take one and re-run the other's `--raise`.

The counts come in three units, reported separately:
- **violations:** each occurrence counts 1;
- **how far over the size limits:** lines over a size limit, points over the complexity limit, parameters over the limit;
- **duplicated lines.**

So a file that's too long can't get longer, and shrinking it shows as progress.

**Size limits:**
- 400 lines per `.ts` file and 500 per `.vue` file (blank lines and comments not counted);
- 60 lines per function;
- at most 4 parameters (use an options object);
- complexity 15, and nesting depth 4.

## 7. Exceptions

A rule may give a worse result in a specific case, for example a "duplicate" that is really two different concepts that happen to look alike. In that case, write a local exception where it applies, with each tool's own comment and always a reason:

| Rule from | Exception |
|---|---|
| An ownership signature (`owner/…`) | `// arch-exception(<signature id>): <why>` on the line or the line above |
| ESLint (`eslint/…`) | `// eslint-disable-next-line <rule> -- <why>` |
| stylelint (`stylelint/…`) | `/* stylelint-disable-next-line <rule> -- <why> */` |
| jscpd (`dup/jscpd`) | `// jscpd:ignore-start -- <why>` … `// jscpd:ignore-end` |
| dependency-cruiser, knip | none: change the code or the rule |

- A suppression or exception without a reason is itself a violation.
- `arch:check` and `npm run test:report` show the exceptions per rule.
- The reviewer before the push must agree with each reason; if it doesn't, that's a finding.
- If the same rule needs three or more exceptions, the rule is probably wrong: propose changing it (ADR 046, decision 8) instead of adding another.
- The sync rules (§4) and the layer contracts (§2) protect data, so don't make exceptions to them on your own. Raise the case with the owner before writing the code.
