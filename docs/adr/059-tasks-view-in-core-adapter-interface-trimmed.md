# 059. The `tasks_v` projection lives in core; the adapter interface holds only adapter concerns

- Status: accepted (by owner, 2026-10-02, in conversation: decision 1 option (a), decision 2 option (a); decision 3 follows from 1); amended by ADR 179 (a second form of `tasks_v`, for a list of tasks, walked up from them)
- Date: 2026-10-02
- Amends: ADR 017 decision 1 (where `tasksViewCtes` lives: core, not storage)

## Context

The rest of R-17 (ADR 057 did its contract part). Read in the code on 2026-10-02:

- **`tasksViewSql` is on `StorageAdapter`** (`packages/storage/src/adapter.ts`), but both adapters return the same function (`tasksViewCtes`, `sqlite-adapter.ts`, `evolu/adapter.ts`). It is there only because the dependency rules let core import `adapter.ts` and nothing else from storage. The projection decides values ([DATA-14]–[DATA-16], [DATA-31] inheritance, [TREE-08] cycles, `MAX_DEPTH`), and `docs/architecture.md` §2 says storage holds no domain rules. Its only caller is core's `withTasksView` (`query.ts`); its only other user is `storage.test.ts`.
- **`INHERITABLE_FIELDS` is in `adapter.ts`**, but only the projection uses it. R-01 will later derive it from filter's field catalogue.
- **Core re-exports storage's `LocalState`** (`packages/core/src/index.ts`), because ui's `logic/theme.ts` needs the type and ui may not import storage. The app imports it from core too.
- The projection names storage's own columns (`createdAt`, `updatedAt`); core may not (signature `evolu-system-column`, ADR 057), so in core it takes them from `storage.columns`, which ADR 057 added for this.

## Decision

1. **The projection moves into core**, as `packages/core/src/tasks-view.ts` (option (a)), and `tasksViewSql` leaves the `StorageAdapter` interface. Core's `withTasksView` calls it directly. It names no storage column: the creation and change columns come from `ctx.storage.columns` (`created`, `changed`). Its tests move to core, written as core's tests are: stored rows set up the way a sync could leave them, read back through core's reads (`liveTasks`).
2. **The re-export goes** (option (a)): ui's `theme.ts` declares the two methods it uses (`get`, `set`) as its own small interface, which storage's `LocalState` satisfies; the app imports `LocalState` from `@cinnabar/storage/adapter`, where it is owned.
3. **`INHERITABLE_FIELDS` moves with the projection** into core's `tasks-view.ts` (until R-01 derives it from filter's catalogue), with `PropertyColumn`.

### What makes each rule true

- Rule 1: the interface no longer has the member, so the type checker refuses any adapter or caller that uses it; the dependency rule `core-allowed-deps` is unchanged (core still imports only `adapter.ts` from storage), and `storage-no-upward-deps` keeps storage from reaching back into core. The signature `evolu-system-column` keeps `createdAt` and `updatedAt` out of core's projection. The moved code meets every size rule (the projection is split into functions under 60 lines), as `docs/architecture.md` §6 requires of moved code.
- Rule 2: `packages/core/src/index.ts` no longer exports `LocalState`, so an import of it from core fails to type-check.
- Rule 3: `adapter.ts` no longer has it; knip reports an unused export if a copy is left behind.

## Where this lives

- `packages/core/src/tasks-view.ts` (new owner) and `tasks-view.test.ts`: a new row in `docs/architecture.md` §1 ("The `tasks_v` projection"); §2's storage contract loses "the `tasks_v` projection".
- `packages/storage/src/adapter.ts`, `sqlite-adapter.ts`, `evolu/adapter.ts`, `index.ts`: the member and the export go.
- `packages/ui/src/logic/theme.ts`, `apps/app/src/store.ts`: where `LocalState` comes from.
- Searched the tests and code for [DATA-04], [DATA-14], [DATA-15], [DATA-16] and [TREE-08]: their projection tests move from `storage.test.ts` to core's `tasks-view.test.ts`, same rules, same IDs; the other tests citing them are unchanged. ADR 017 keeps its wording (a record); its status line links here.

## Sync impact

None: the projection reads, and its SQL is unchanged.

## Consequences

- One fewer member for every adapter to implement (the agent's replica in Phase 4 included).
- The projection's SQL and core's other SQL now sit in one package, and the R-01 and R-09 work on fields and the tree walk lands in one place.
- Core's tests of the projection run on both adapters: `tasks-view.test.ts` joins `ON_BOTH_ADAPTERS` (`vitest.config.ts`, ADR 049 decision 3), so `npm run test:evolu` runs the projection on Evolu's own columns too (before, it ran only on the stand-in). The generated SQL was checked identical to the old code's for four input shapes before the tests moved.

## Revisit if

A second storage backend needs a different SQL dialect for the projection: then the dialect, not the projection, becomes an adapter concern.
