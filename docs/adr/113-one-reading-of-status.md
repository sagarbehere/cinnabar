# 113. One reading of a task's status, typed, with a repair (R-07's last part)

- Status: **accepted (by owner, 2026-10-15, in conversation)**, as written here after the owner read it. Settled first in conversation (option (a)): a stored status other than `done` reads as `open` everywhere, by one reader in core; `TaskRow.status` is typed through the store's rows and the four components; a repair in `maintenance()` writes `open` into such rows, signed `repair`, with a two-replica test. Then accepted as proposed: the names, the SQL reader and its guard, the repair's write set (`completed_at` with `status`), and no toast. Amended by ADR 251 if accepted (the repair removed).
- Date: 2026-10-15
- Amends: ADR 112 (decision 5's unit 4: R-07's typing of `status` is built by this ADR, before the loading and rows move)

## Context

R-07's last part (ADR 112 decision 5, unit 4) asks for a task row's `status` typed from `STATUS_VALUES` (`open`, `done`; [DATA-06]) instead of `string`. But sync and import can store anything (`docs/architecture.md` §4 rule 3): core's write check (`taskFieldProblem`) and the import's check refuse any other value, so only another device or an older version could write one, and nothing repairs it. Measured 2026-10-15, such a value reads three ways today:

- core's readers ask either "is it open" (overdue, `isOverdue`; the open-subtask counts, `tasks_v.open_child_count` and `query.ts`; the open subtasks a completion asks about, `tasks.ts`; the drop-rule samples, `drop-rules.ts`) or "is it done" (a task's state, `query.ts`; a tag's done count, `tags.ts`; the bulk pane's "all done"): a stray value is neither;
- filters compare `status` in SQL as stored, so `open` and `done` both leave it out;
- the list's checkbox (`Checkbox.vue`) shows no tick and says "Complete", but sets `aria-checked` (it asks `!== 'open'`).

A type on `status` would lie about such a row unless one reader decides what it means.

## Decision

1. **One reading** ([DATA-06], amended): a stored status reads as `done` only when it is `done`; anything else, `NULL` included, reads as `open`. That is what the list's tick and strike-through show today.
   - In SQL, `statusIs(state, alias)` (`packages/core/src/status.ts`) gives the test (`status IS 'done'`, `status IS NOT 'done'`), used by every query on `task` that reads `status`; `tasks_v` projects the read value (`CASE WHEN … IS 'done' THEN 'done' ELSE 'open' END`), so filters, the outline and every reader through it agree.
   - In code, `statusOf(value): Status` (same module) for a raw row (the schema's scan).
   - Guards: in SQL, the ownership signature `status-read` flags a comparison of `status` (`status = '…'`, `<>`, `IS`, `IN`) outside `status.ts`, in core (a regex can't see types, so it guards the SQL only; the exact pattern is set when built, run first on a case it must catch and one it must let through). In code, the type: a row from `tasks_v` carries `Status`, already read, so comparing it is fine; a raw row's status (the schema's scan) is typed `unknown` and becomes a `Status` only through `statusOf`.
2. **Typed**: `Status` moves to `packages/filter/src/fields.ts` beside `STATUS_VALUES` (core re-exports it); filter's `TaskRow` gains `status: Status` (rows from `tasks_v` always have it); `decodeTaskRow` keeps it typed. ui's `RowData` and `DetailTask`, the props of `TaskRow.vue`, `Checkbox.vue` and `DetailPane.vue`, their stories, and the app's `linger.ts` take `Status`. Type checking is the test that no `string` is left; `Checkbox.vue`'s `aria-checked` asks `=== 'done'` like its tick.
3. **A repair** (§4 rule 3): `repairStatuses` (`packages/core/src/repairs/statuses.ts`), in `maintenance()`'s passes: every task row whose status is neither `open` nor `done`, in id order, gets `status: 'open'` and `completed_at: null` (§4 rule 6: they move together), signed `repair`. Nothing the person sees changes (every reader already shows it open), so it has **no toast**, like the lifecycle repair (ADR 087); a warning goes to the log.
4. **Tests**: `status.test.ts` (each reading, `NULL` and a stray value; `statusIs` against SQLite on both adapters); the repair's unit test and a two-replica test (`tests/sync/`); a filter `open` matching a row stored with a stray value (`tasks-view.test.ts`).

### Built

- This unit's commit: `packages/core/src/status.ts` (`statusIs`, `readStatus`, `strayStatus`, `statusOf`) with `status.test.ts`; `tasks_v` projects the read status and counts open children by `statusIs` (`tasks-view.ts`); the drop-rule samples, the open-descendant counts, the open subtasks a completion asks about and a tag's done count moved onto `statusIs`; the schema's scan and the outline rows read through `statusOf`, as does `decodeTaskRow`. `Status` in filter's `fields.ts`, on `TaskRow`; ui's `RowData`, `Checkbox.vue`, `TaskRow.vue`, `DetailPane.vue`, the Checkbox story (over `STATUS_VALUES`) and the app's `linger.ts` take it; `Checkbox.vue`'s `aria-checked` asks `=== 'done'`. `repairStatuses` in `maintenance()` (`MaintenanceReport.statuses`). Signature `status-read` (`scripts/arch/signatures.ts`, its catch and let-through cases in `scripts/arch/arch.test.ts`). Tests: `tasks-view.test.ts` (both adapters: the row, the filters, the counts), `repairs/statuses.test.ts`, `tests/sync/status.test.ts` (two replicas). [DATA-06] amended.

## Where this lives

- `docs/spec/data-model.md` [DATA-06]: one more sentence (the reading and the repair).
- `docs/architecture.md` §1: a new row "A task's status: how a stored value reads" (owner `packages/core/src/status.ts`); the repairs row names `repairStatuses`; the signature `status-read` in `scripts/arch/signatures.ts`.
- Layer: core (it decides what a stored value means, §2); ui and the app only take the type.
- `git grep -n '\[DATA-06\]'`: the tests naming it stay; the new tests name it too.

## Sync impact

A new write path, the repair: any device may make it, all compute the same write (`status: 'open'`, `completed_at: null`) for the same rows, so concurrent repairs agree; a later write of a valid status by a person wins as any write does. Two-replica test as above (§4 rule 10). Reading writes nothing.

## Consequences

- `status` is typed end to end, and R-07 is done; ADR 112's unit 4 is the loading and rows move only.
- One owner for what a status means, in SQL and in code, with a guard.

## Revisit if

The app gains a third status (ADR 024 removed `cancelled`): the reading and the repair then name it.
