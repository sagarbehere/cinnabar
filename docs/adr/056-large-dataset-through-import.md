# 056. The browser gets the large dataset through import

- Status: accepted (by owner, 2026-10-02, in conversation); amended by ADR 060 (a note on decision 4)
- Date: 2026-10-02
- Amends: ADR 050 (decision 5: how the end-to-end tests get the large dataset, and how many tasks)

## Context

[UI-29]'s end-to-end test ("the list is virtualized") seeds 600 tasks with `?seed=large`, through core in the browser on Evolu: ~13 s, and 16.8 s for the whole test, the slowest end-to-end test. ADR 050 cut the count from 2,000 to 600 for that reason.

The proposal in the guidance log was to seed in batches, many tasks per transaction. Measured on Evolu in Node before building it (2026-10-02, 300 tasks): 32 ms a task, of which 71% is reads (1,297 queries, ~4.3 a task at ~5.3 ms: the parent, the siblings' order keys, the transaction's snapshots of what it changes) and 27% writes (399 mutations at ~6.6 ms). Batching the writes would save at most a quarter, and it needs a `Tx` that can read its own pending writes through raw SQL, which would change every command's write path.

Two things are already fast: core builds the same dataset on the SQLite stand-in in Node (1.4 s for 10,000 tasks, ADR 050), and core's import writes in batches of 500 (2,000 tasks in 0.6 s on Evolu, ADR 053). The stand-in and Evolu make the same ids (`idFromString` is Evolu's formula), and import keeps ids and every domain column.

## Decision

Settled with the owner in conversation, 2026-10-02:

1. **The end-to-end test builds the large dataset in Node and loads it through import.** `seedLarge` runs through core's Tx functions on the SQLite stand-in (as ADR 050 requires: no raw rows), `exportData` turns it into an export file, and the test loads it with the app's own "Import into an empty account" button ([EXP-02]).
2. **2,000 tasks**, as ADR 050 first intended for the browser.
3. **`?seed=large` stays** for trying the app by hand, at 600 tasks, seeded in the browser as before.
4. **No batching** of the seed's writes, and no change to `Tx`.
   - *Note, 2026-10-10 (ADR 060):* this rules out batching the seed's writes. Import's bulk capture of originals (Q17, R-28 unit 3) is a different change to `Tx` and isn't ruled out.

### What makes each rule true

- Rule 1: the helper `largeExport(tasks)` in `tests/e2e/support/dataset.ts` (support.ts until ADR 058 split it) is the only way an end-to-end test gets the large dataset, and it calls `seedLarge` and `exportData`: the data is what core writes. `importFile(page, file)` goes through the button, so the test also covers the import path at scale.

## Where this lives

- `tests/e2e/support/dataset.ts`: `largeExport`; `tests/e2e/support/import.ts`: `importFile` (one support.ts until ADR 058) (the "E2E helpers" row of `docs/architecture.md` §1).
- `tests/e2e/layout.spec.ts`: [UI-29] opens an empty app and imports.
- Searched for [UI-29] in tests and code: only `layout.spec.ts` uses the large seed in the browser; `dev.ts` keeps `?seed=large` (600) for manual use, with its comment unchanged.

## Sync impact

None: test data only.

## Consequences

- The virtualization test should take a few seconds instead of ~17, with more rows than before.
- The import path is exercised with 2,000 tasks in every full run.
- The dataset a test sees and the one `?seed=large` shows by hand differ in size (2,000 against 600); both come from `seedLarge`.

## Revisit if

A test needs data that import can't carry (something local-only, or rows deleted forever), or reads on Evolu get much cheaper, making seeding in the browser fast enough again.
