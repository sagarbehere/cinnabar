# 087. Invariants under sync: deterministic repairs, signed `repair`

- Status: **accepted (by owner, 2026-10-12, in conversation)**, decisions 1–6 as written, with decision 4's addition (the legacy "Deleted earlier" row is not a mix); decision 7: the rest of R-51 belongs to step 4, in its own ADR (ADR 088). The one open detail of decision 5 was settled on 2026-10-12: `is empty` doesn't match a value naming an unknown option. The points marked *settled* were decided by the owner on 2026-10-01 in conversation (`docs/reviews/2026-10-01-decisions.md`: N2, Q29, Q32, Q27's unknown option) or accepted on 2026-10-12 (ADR 084 decision 6's design); the points marked *proposed* were accepted with the rest.; amended by ADR 090 (decision 4's "Deleted earlier" exception and decision 6's move of lists are gone)
- Date: 2026-10-12
- Amends: ADR 086 decision 5 (the cycle repair is signed `repair`); ADR 082 decision 3 (the repair of a mixed lifecycle row); ADR 084 decision 6 (how existing multi-select values move to rows); [DATA-09], [DATA-11], [DATA-12], [DATA-37], [PROP-05], [TREE-11], [TREE-13], [UI-05]; new [DATA-39], [TREE-18]

## Context

`docs/architecture.md` §4 rule 3: a rule enforced only by the writer isn't enforced. Sync and import can store what no device would write: two properties with one key (Q29), a live subtask under a deleted branch (Q32), a task row whose lifecycle columns disagree (ADR 082), a value naming an option another device removed (Q27). Each needs a reader that tolerates it and a repair in `maintenance()` that every device computes the same way. ADR 086 built the first (cycles, R-47) and left its signature for this ADR. ADR 084 decision 6 (multi-select options as rows) needs a one-time move of existing values, which is a repair too.

## Decision

### 1. The shape of every repair

- *Settled (N2):* a repair's writes are signed with the reserved label `repair` (`updated_by`), so every device writes the same value and sync has nothing to disagree about. No device may take the label; the detail pane shows it as "fixed automatically".
- *Settled (§4 rule 3, Q25, Q29, Q32):* repairs run in `maintenance()` (at start and after each change, ADR 057), read ordered by id, write only what needs repair, deterministically, and are not on the undo stack.
- *Proposed:*
  - `REPAIR_DEVICE = 'repair'` in `packages/core/src/app-info.ts`, beside `AGENT_DEVICE`; repairs write through a context whose `device` is it (`repairContext(ctx)`), so no repair can sign with the device by mistake. The refusal of a chosen label `repair` (and `hermes`) comes with the device label itself (R-53, the owner's).
  - The footer reads "Created 27 Sep · fixed automatically 2 min ago" ([UI-05]); the label → words mapping moves from the store's literal `'hermes'` test into core, `updatedByText(label)` (R-13's class: wording a spec defines).
  - The cycle repair (ADR 086) is re-signed the same way.
  - One toast per maintenance pass: each kind of repair's sentence, joined by a space, from `repairToast(report)`. The agent only logs.
  - A pass repeats until it writes nothing, at most 5 times, then logs a warning (every repair shrinks what's left, so 5 is never reached on sane data; the cap keeps a bug from looping).

### 2. Two properties with one key (Q29, [DATA-39], R-51)

- *Settled:* when several live `property_def` rows share a key, the lowest id keeps it. Each other one, in id order, gets `<key>_<n>` with the smallest `n ≥ 2` no live property uses, and its name gets " (n)". Only `key` and `name` are written, only on the losing rows; values and views are untouched. Before the repair runs, `loadProperties` keeps only the lowest id for each key, so `tasks_v` never has two columns with one name and inherited values never mix. Toast: "Two devices each made a property “priority”. One is now “priority_2”." Same rule for a concurrent rename and a merge import.
- *Proposed:* the suffixed key goes through `keyProblem` (R-06); if `<key>_<n>` would break it (it can't today: a valid key plus `_2` stays valid, but the check makes that a test, not an assumption), the next `n` is tried.
- *Corrected while building (the owner, 2026-10-12):* the claim above is wrong: `foo_` is a valid key and `foo__2` is not (`__` is the app's own), for every `n`. A key ending in `_` gets only the number: `foo_` → `foo_2`, `foo_3`, … The toast for three or more copies of a key reads "3 devices each made a property “energy”. The others are now “energy_3” and “energy_4”.", and a pass that repairs several keys gives one sentence per key. Copies of a key that is already invalid ([PROP-22], e.g. `due_time`) get a suffix that is only free, not valid (no suffix can make it valid): they stay flagged for renaming, as the original is (option A, the owner).

### 3. A live subtask under a deleted branch (Q32, [TREE-18], R-54)

- *Settled:* a live task whose parent row exists and is in the Trash or gone for good is moved to the Trash with the parent's `deleted_at` (null included), never `purged_at`; its live descendants follow with the same `deleted_at`; a missing parent row is left alone. Toast: "“Book hotel” was added to “Plan trip” on another device after it was deleted. It’s in the Trash with it." Completing: no repair; [TREE-11] gains "A subtask added on another device while its parent is being completed stays open, as after Only this one." [TREE-13] and [DATA-37] gain the rule.
- *Proposed:* the move uses `lifecycle.ts`'s `trashed(at)` set with the parent's `deleted_at` (so all three columns move together, §4 rule 6); several orphans in one pass get one toast naming the count ("3 tasks were added to deleted tasks on another device…") past the first.

### 4. A task row whose lifecycle columns disagree (ADR 082 decision 3)

- *Proposed:* readers already treat the row by one precedence (gone for good, then the Trash, then live). The repair writes the missing columns of the state it reads as, keeping every stored time: `purged_at` set but `isDeleted` not 1 → `isDeleted: 1`; live (`isDeleted` not 1, no `purged_at`) but `deleted_at` set → `deleted_at: null`. No toast: nothing the person sees changes.
- *Accepted with it (the owner, 2026-10-12):* `isDeleted: 1` with no `deleted_at` is not a mix: it is the legacy "Deleted earlier" state (rows deleted before the Trash existed, [UI-63]), and the repair leaves it alone.

### 5. A value naming an option that no longer exists (Q27, [DATA-12], R-51)

- *Settled:* an option removed on one device while set on a task on another shows as "unknown option" instead of breaking.
- *Proposed:* no repair writes it away (the option may come back with a sync, and the value is the person's); the chip and the panes show "Unknown option" in the muted tone; a filter on that property never matches it; picking an option in the pane replaces it. A test writes such a value as sync would and reads every surface.
- *Decided (the owner, 2026-10-12):* `<property> is empty` doesn't match such a task: it holds a value.

### 6. Multi-select values as rows (ADR 084 decision 6)

- *Settled (2026-10-12):* a table `task_option` (`task_id`, `property_id`, `option_id`, `isDeleted`), id from `task_option:<task>:<property>:<option>` like `task_tag`; `tasks_v` builds the list from the live rows; an empty own set means "not set, so inherit"; select ↔ multi-select ([PROP-08]) converts between the forms; existing JSON values move to rows once, by a repair. Permanent once synced.
- *Proposed, the move:* a `task_prop` row of a multi-select property holding a JSON list is the latest intent for that task (an older version may still write one): the repair makes the task's live rows exactly that list (upserting each, deleting the others) and then writes the JSON value `null`. Every device computes the same rows and ids. Exports carry `task_option` rows; importing an older file moves its lists the same way, through `maintenance()` after the import.

### 7. Not in this ADR: the rest of R-51

R-51 also names a type change racing a value write (a value of the old type stored after the change) and import validating rows through core's checks. *Proposed:* those go in a separate ADR after this one, since neither is a repair: what each reader does today with a value of the old type isn't measured yet (that is that ADR's first step), and import already goes through core's write path (ADR 063) but not through every check. The owner decides whether they belong to step 4. *Decided (2026-10-12):* they do, in their own ADR after this one's units.

### What makes each rule true

Unit (a), built 2026-10-12:
- *Signed `repair`:* `maintenance()` runs every repair through `repairContext(ctx)` (`packages/core/src/maintenance.ts`), whose `device` is `REPAIR_DEVICE` (`packages/core/src/app-info.ts`); the repairs write `updated_by: ctx.device`, so they can't sign with this device, and `repair-outside-maintenance` keeps every other caller out. Tests: `packages/core/src/maintenance.test.ts` (the stored row says `repair`), `tests/sync/convergence.test.ts` (two replicas repairing at once both sign it), `tests/e2e/sync-repair.spec.ts` (the footer).
- *"fixed automatically":* `updatedByText(label)` (`packages/core/src/updated-by.ts`), the store's footer only calls it. Test: `packages/core/src/updated-by.test.ts`.
- *One toast per pass:* `repairToast(report)` joins one sentence per kind (today only cycles). Test: `maintenance.test.ts`.
- *Passes repeat until clean, at most 5, then a warning:* `repeatPasses(ctx, pass)` with `MAX_REPAIR_PASSES`. Tests: `maintenance.test.ts` (sums the passes; stops at the cap and logs).

Unit (b), built 2026-10-12:
- *Lowest id keeps the key; the others `<key>_<n>` and " (n)":* `repairDuplicateKeys` (`packages/core/src/repairs/keys.ts`), reading live rows by id, one pass of `maintenance()`; `freeKey` takes the smallest free `n` that `keyProblem` accepts. Only `key` and `name` are written (`property_def` has no `updated_by`, so there is nothing to sign). Tests: `packages/core/src/repairs/keys.test.ts` (two twins with values, three twins with a suffix taken, a merge import), `tests/sync/keys.test.ts` (made offline on two devices; a rename racing a creation).
- *Readers see only the lowest id before the repair:* `loadProperties` (`packages/core/src/query.ts`) drops the others, so `tasks_v` gets one column. Test: `keys.test.ts` (the schema and an inherited value).
- *The toast:* `keyRepairText`, one sentence per key, in `repairToast`. Test: `keys.test.ts`.

Unit (c), built 2026-10-12:
- *A live task under a deleted parent goes to the Trash with the parent's `deleted_at`, never `purged_at`, its live subtasks with it; a missing parent is no reason:* `repairOrphans` (`packages/core/src/repairs/orphans.ts`), a `maintenance()` pass, writing `trashed(parent's deleted_at)` from `lifecycle.ts` (all three columns, §4 rule 6; `trashed` takes null for a branch deleted before the Trash had times) signed `repair`; the query joins the parent row, so a missing one matches nothing. Tests: `packages/core/src/repairs/orphans.test.ts` (with its subtasks and restored with the branch; under a purged parent, restored to the Inbox; a null `deleted_at`; a missing parent; several), `tests/sync/orphans.test.ts` (an added subtask; a move into the branch; [TREE-11]'s completion, which repairs nothing).
- *The toast:* `orphanRepairText`, the count for several (the owner's wording, 2026-10-12, counting the tasks added or moved, not the subtasks that follow: "3 tasks were added on another device to tasks that had been deleted. They’re in the Trash with them.").

Unit (d), built 2026-10-12:
- *A mixed row is settled as it reads, keeping its times; the legacy row is left alone:* `lifecycleMixed()` (the SQL condition) and `settledLifecycle(row)` (the write: `purged(…)` keeping both times, or `revived('task')`), both in `packages/core/src/lifecycle.ts`, so no lifecycle column is read or written elsewhere (signatures `lifecycle-read`, `lifecycle-write`); `repairLifecycleMixes` (`packages/core/src/repairs/lifecycle-mixes.ts`) applies them, signed `repair`, no toast. Tests: `packages/core/src/repairs/lifecycle-mixes.test.ts` (both mixes; the legacy row and every consistent state untouched; the SQL and the rule agree on all 12 combinations, and settling never changes how a row reads), `tests/sync/lifecycle.test.ts` (settled on two devices at once, alike).

Unit (e), built 2026-10-12:
- *Shown as "Unknown option", muted:* the codec's option label falls back to `UNKNOWN_OPTION` (`packages/core/src/values.ts`), so the chip, the panes and every text show it; `namesUnknownOption(p, v)` says when, and the chip's `muted` tone (`rowChips`, `chipTitle` in `packages/ui/src/logic/format.ts`) and the pane field's `unknown` flag read it. Tests: `packages/core/src/unknown-options.test.ts`, `packages/ui/src/logic/format.test.ts`, `tests/e2e/sync-repair.spec.ts`.
- *A filter never matches it, `no <property>` neither:* filters compare option ids, and "no" tests for no value, so nothing was needed; tested in `unknown-options.test.ts`.
- *A pick replaces it:* every write that rewrites a stored or inherited list starts from `knownOptions(p, list)`: the toggle (`changeOption`), the row edit (`editTaskInRow`), a drop or add rule (`views.ts`). Before, each of them threw on the unknown id ("Context needs one of its options"). A caller's own bogus id still fails in `setPropertyTx`. Tests: `unknown-options.test.ts`, each seen to fail on the old code.
- *Not written away:* no repair touches it; a type change to a type that can't hold an option sets it aside (`orphaned`, [PROP-09]) instead of writing the words "Unknown option" (`convertValue`). Test: `unknown-options.test.ts`.

Unit (f), built 2026-10-12:
- *One row per chosen option, id from `task_option:<task>:<property>:<option>`, permanent:* the table in `packages/storage/src/schema.ts` (with `creation_undone`, as every synced table has, ADR 080 decision 7), `taskOptionId` in `packages/core/src/ids.ts`, pinned to a literal id on both adapters. Tests: `ids.test.ts`, `packages/core/src/task-options.test.ts` (rows written, removed, revived as the same row).
- *Every write of a multi-select goes through the rows:* `setPropertyTx` (`packages/core/src/tasks.ts`), which every writer of a value calls (the toggle, the row edit, the creation path, drop and add rules), hands a multi-select to `writeOptionRows` (`packages/core/src/task-options.ts`): the chosen rows live, the others deleted, writing only what changes, with the step's earlier writes over the stored rows; the signature `task-option-table` keeps the table out of every other file but the projection, the export and storage's `TableName`. Tests: `task-options.test.ts`, `tests/sync/options.test.ts` (two devices adding and removing different options at once: both edits survive; both fail on the old JSON write).
- *An empty own set inherits; `tasks_v` builds the list from the live rows:* `optionList` in `packages/core/src/tasks-view.ts` gives null when there is no live row, so the carried value applies ([DATA-31]); the list is in the property's option order. Tests: `task-options.test.ts`; the projection's tests in `tasks-view.test.ts`, on both adapters.
- *One reader of stored values:* `storedValues(ctx, p, { liveTasks })` (`packages/core/src/properties.ts`), rows first, else a list not yet moved, as `tasks_v` reads it; `propertyUsage`, `optionUsers` (an option still in use can't be removed, [PROP-02]) and the type change read through it. Test: `task-options.test.ts`.
- *select ↔ multi-select converts between the forms ([PROP-08]):* `changePropertyType`'s `writeConverted` (`packages/core/src/operations/properties.ts`): to a multi-select, the value becomes rows and the `task_prop` value is cleared; from one, the rows are deleted and the value goes to `task_prop`, or aside (`orphaned`) when it has several options or doesn't convert; `deleteProperty` deletes the rows (`deleteOptionRows`). Tests: `task-options.test.ts` (both directions, several options set aside, to text, deleting), on both adapters.
- *The move:* `repairOptionLists` (`packages/core/src/repairs/option-lists.ts`), a part of `maintenance()`: each `task_prop` row of a live multi-select holding a JSON list, in id order, makes the task's live rows exactly that list through `writeOptionRows` (unknown options kept, an empty list deleting them all) and clears the JSON value; nothing else, so every device computes the same rows. No toast (nothing the person sees changes); a warning in the log names the rows. An older export carries lists and no `task_option` table: the import writes them as they are, and the `maintenance()` that follows the import's change moves them. Tests: `task-options.test.ts` (the move, a list written after the rows, a non-list left alone, nothing left the second time), `export.test.ts` (an older file imported then moved), `tests/sync/options.test.ts` (both devices moving at once write the same rows).
- *The row edit's preview drops unknown options as the write does (review note F1 of unit e, ADR 075):* `previewRowEdit(row, edit, properties)` applies `knownOptions` to an added list, and `editTaskInRow` writes the preview unchanged. Test: `unknown-options.test.ts` (the preview and the stored value agree; fails on the old preview).
- *Measured before deciding on an optimisation:* `npm run bench` (10,000 tasks) opened a view in 83.6–84.2 ms with rows against 85.3–87.2 ms with the JSON lists (reference 82.1 ms), the requery and the schema load unchanged; `npm run test:perf` passes. The per-row subqueries need no pre-aggregated CTE.

The other units, as they are built: every decision gets a core test (the repair on rows written as sync writes them, `storedRows`), a two-replica test in `tests/sync/` (both devices repair independently and converge), and a test that the repair writes nothing on clean data.

## Where this lives

`packages/core/src/maintenance.ts` (each repair a part of it, the report and `repairToast`), `packages/core/src/cycles.ts`, a new `packages/core/src/repairs/` for the key, orphan, lifecycle and option-move repairs (core's size limits), `packages/core/src/lifecycle.ts`, `packages/core/src/query.ts` (`loadProperties`), `packages/core/src/tasks-view.ts` (`task_option`), `packages/storage/src/schema.ts` (the table), `packages/core/src/app-info.ts`. All core, plus the schema (§2).

## Sync impact

Every repair writes values that every device computes alike from the same rows, signed alike, so two devices repairing at once write the same thing. Where devices see different rows first (a third replica arriving late), last-writer-wins keeps one and the next pass finishes the job; each pass leaves less to repair, so it ends. `task_option` is new and permanent.

## Consequences

- Repairs are visible as "fixed automatically" and, where the person would notice, in a toast.
- The order of the units: (a) the signature, re-signing the cycle repair; (b) keys; (c) orphans; (d) lifecycle mixes; (e) unknown options; (f) `task_option` and the move.

## Revisit if

A repair fires in daily use without a second device (then a writer has a bug, which the repair would hide: the warning in the log is the signal).
