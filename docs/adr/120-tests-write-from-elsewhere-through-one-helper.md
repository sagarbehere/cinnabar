# 120. Tests write "from elsewhere" through one helper, signed by another device

- Status: **accepted (by owner, 2026-10-16, in conversation)**: every point marked **Asked** as recommended. `docs/reviews/2026-10-16-decisions.md` named "ADR 049 (test writes)" for R-102 without settling its details.
- Date: 2026-10-16
- Amends: ADR 049 decision 1 (it settled how tests read rows, not how they write them); carries R-102 of the 2026-10-16 review

## Context

ADR 049 gave tests one way to read rows that no core read shows (`storedRows()` in `packages/core/src/testing.ts`) and E2E one way to write as another device (`syncedChange()`, `tests/e2e/support/device.ts`). Unit and sync tests got no such owner for writes. At 24b0de5:
- In the guard's proposed scope (decision 5), `storage.query` or `storage.mutate` appears on 63 lines of 24 files (counted by `git grep -c -P` with `:(glob)` pathspecs, which a probe on `tasks-view.test.ts` showed are needed): 61 writes (23 in `tasks-view.test.ts`), one counting wrapper, and two reads in `tests/sync/change-signal.test.ts`; one more write outside it, `tests/integration/fixture.test.ts:88`. Among them are six local helpers that do the same thing under four names: `synced` (`cycles.test.ts`, `tree.test.ts`, two signatures), `elsewhere` (`undo-rows.test.ts`), `deletedElsewhere` (`repairs/orphans.test.ts`), `stored` (`repairs/statuses.test.ts`, `repairs/lifecycle-mixes.test.ts`).
- Every one of them writes a row as sync, an older version or a newer version would leave it: a parent cycle, a parent deleted alone, a stored status neither open nor done, mixed lifecycle columns, a JSON list in `task_prop`, a view or setting another device changed.
- Only one (`tx.test.ts:36`) signs its row with another device (`updated_by: 'iphone'`). The others leave `updated_by` as this device wrote it, or empty, which a synced row never is. Rules keyed to the signer (§4 rule 9: undo puts back only what still holds what the step left; repairs sign `repair`) are exercised only on rows this device seems to have written.
- `syncedChange()` doesn't sign either: it writes `values` and nothing else.
- The guard is one-sided: `test-reads-storage` (`scripts/arch/signatures.ts`) matches `storage.query` only, in core's and the apps' tests; it doesn't see a write, and doesn't look at `tests/sync/`.

## Decision

1. **One helper writes a row from elsewhere**, in `packages/core/src/testing.ts` beside its read twin `storedRows()`:
   `writtenElsewhere(t, table, id, values, { device = OTHER_DEVICE } = {})`, one `upsert` straight to storage, outside any command and any check, with `updated_by: device` added. `OTHER_DEVICE` is `'other-device'`, exported beside it. A batch is `writtenElsewhere(t, [{ table, id, values }, …], o)`, one mutation, for tests whose rows must arrive together (the projection's).
   - *Why upsert:* on both adapters an update of a missing row creates it, and an insert of an existing id updates the given columns (ADR 049 decision 2), so one kind covers every case the 61 writes need.
   - **Asked:** sign every such write with another device by default? (Recommended: yes. A test that needs this device's label, or none, passes `device` explicitly; `updated_by: null` is then a value the test chose.)
2. **`storedAs(t, values, { title })`**: a live task created through core, then `values` written from elsewhere: "a task an older version or another device left like this". It replaces the two `stored` helpers; `deletedElsewhere`, which writes a parent that already exists, becomes a `writtenElsewhere` call.
   - **Asked:** keep this second helper (recommended: yes, three helpers fold into it), or only `writtenElsewhere`?
3. **The local helpers and the raw writes go**, file by file, into these two. `maintenance.test.ts:16`'s counting wrapper (it wraps `mutate` to count a repair's writes; it writes nothing itself) stays, with an `arch-exception` and that reason.
4. **`tasks-view.test.ts`'s row builder stays in that file**, building the `{ table, id, values }` list that `writtenElsewhere` takes. The projection needs rows core can't write (cycles, a parent gone, values left in old shapes), and no other file builds raw task rows, so a shared `rawTask()` in `testing.ts` would have one caller. Its ids (`idFromString('tasks-view <name>')`) and its shared `order_key: 'a0'` are R-103's (one id scheme), not this ADR's.
   - **Asked:** agree it stays local? (R-102's migration step 3 offered moving it to `testing.ts` as `rawTask()` only if the projection needs it; recommended: local, by the one-caller rule.)
5. **The guard covers writes**: the signature `test-reads-storage` becomes `test-storage`, pattern `\bstorage\??\.(query|mutate)\b`, scope `packages/*/src/**/*.test.ts`, `apps/*/src/**/*.test.ts` and `tests/sync/**/*.ts`, allowed `packages/core/src/testing.ts`. `tests/sync/change-signal.test.ts`'s two `SELECT 1` reads (they set the change counter's baseline, a test of the adapter's signal) get `arch-exception`s with that reason. `packages/storage`'s own tests and `tests/integration/` stay outside: they test the adapter and SQLite themselves (the contract suite, `sql-grammar.test.ts` runs fragments on real rows).
   - **Blind spot (to confirm on the old code before the limit is set):** an adapter held under another name (`a.mutate`, `adapter.mutate`, a destructured `mutate`) isn't seen; today only storage's contract suite and `tests/integration/evolu-adapter.test.ts` write that way, both outside the scope.
   - **Asked:** include `tests/sync/` (recommended: yes, R-102's step 4; one write there is an older version's status, the kind this helper is for)? `tests/integration/fixture.test.ts`'s one write moves to the helper too, though its folder stays outside the scope.
6. **`syncedChange()` signs too** (the same class in E2E): it adds `updated_by: 'other-device'` to what it writes, unless `values` names `updated_by`.
   - **Asked:** include it in this unit (recommended: yes; fix the class, not the case)?

## Where this lives

- `packages/core/src/testing.ts`: `writtenElsewhere`, `storedAs`, `OTHER_DEVICE` (`docs/architecture.md` §1, "A core for tests").
- `scripts/arch/signatures.ts`: `test-storage`; its catch and let-through cases in `scripts/arch/arch.test.ts`.
- `tests/e2e/support/device.ts`: `syncedChange()`.
- `docs/architecture.md` §2 "Tests": tests write rows only through `writtenElsewhere`/`storedAs`.

## Tests

- `packages/core/src/testing.test.ts` (new): `writtenElsewhere` stamps `updated_by` with `OTHER_DEVICE`, and with a given device; the batch is one mutation.
- `scripts/arch/arch.test.ts`: `test-storage` catches `t.storage.mutate(` and `mac.storage.query(` in scope, lets `testing.ts` and `packages/storage/src/contract.test.ts` through.

## Sync impact

None for the app. Tests of rules keyed to the signer start running on rows signed as a synced row is.

## Consequences

- Phase 4's sync-shaped writes have one way in; a test that writes "from elsewhere" says so by name.
- Tests that relied on `updated_by` being this device's after a raw write show it: each is read and fixed, not patched with `device`.
- R-103 (one test core and clock) and R-109 (the two-replica tests) build on these helpers.

## Revisit if

A test needs a raw write the helper can't express (a delete of a row, a write that must fail half-way): then the helper grows, never a raw write beside it.
