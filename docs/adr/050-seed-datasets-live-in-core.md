# 050. Seed datasets live in core and are built through its Tx functions

- Status: accepted (by owner, 2026-10-01: Q22 of `docs/reviews/2026-10-01-decisions.md`, whose recommendation the owner accepted in advance; this ADR records it); decision 5 amended by [056](056-large-dataset-through-import.md)
- Date: 2026-10-02

## Context

`?seed=fixture` and `?seed=large` fill an empty database with sample data for development and the end-to-end tests. The data is written as raw rows by code in `tests/` (`tests/fixtures/dataset.ts`, `tests/perf/dataset.ts`), so (R-39):
- it holds rows the app would never write ("Old idea" is deleted with no `deleted_at`; no task has `created_at`);
- it copies core's id formulas for tag and value rows;
- the "Paper mock" properties are defined six times, differently;
- the app imports from `tests/` (`apps/app/src/dev.ts`), and no dependency rule looks at `apps/`.

Phase 4's import and sync tests need data that obeys core's rules. Pattern G ("test data not made the way the app makes it") and R-51 ("rules enforced only by the writer") say the same.

## Decision

1. **Where.**
   - `packages/core/src/seed/fixture.ts` and `seed/large.ts`, exported as the subpath `@cinnabar/core/seed` (not from `index.ts`). `core-allowed-deps` treats `seed/` like `testing.ts`.
   - `FIXTURE_PROPERTIES` (data only: key, name, type, option labels, chip) and `FIXTURE_TODAY` move to `packages/filter/src/testing.ts`, the lowest layer. Filter's tests, core's seed, core's `testing.ts` and `scripts/docs-gen/filter-grammar.ts` all use that one list.
   - `tests/fixtures/dataset.ts` and `tests/perf/dataset.ts` are deleted.
2. **How.**
   - The seed runs core's Tx functions (`createPropertyTx`, since ADR 077 the operation `createProperty`, `createTaskTx`, `completeTaskTx`, `deleteTaskTx`, …), one `inTx` per task, because a Tx can't read its own writes (a parent must exist; siblings get keys from what is stored).
   - It uses its own context: a settable clock (so `completed_at` and `created_at` get the fixture's fixed instants, each task a distinct `created_at`), `device` per task ("hermes" where the fixture says so), and a deterministic id source.
   - **Ids:** `createContext` gets an `ids: () => string` option (default `storage.createId`), used by `Tx.insert` and `createPropertyTx` (now `createProperty`). The seed passes a sequence, `storage.idFromString('seed:<dataset>:<n>')`. It returns a name ↔ id map; `docs-examples.test.ts` and `fixture.test.ts` translate ids to names through it, so `docs/spec/filters.md` keeps its readable names. Option ids come from the schema. This removes `mapId` and the copied id formulas.
3. **The legacy row.** "Old idea" is created and deleted through `deleteTaskTx`, so it gets a `deleted_at`. [UI-63]'s "deleted before the Trash existed come last as 'Deleted earlier'" is covered by a core test of `listTrash` with an explicit legacy row (written raw, labelled as pre-[DATA-37] data) and by `format.test.ts`. `trash.spec.ts` expects a date for "Old idea".
4. **The app.** `dev.ts` returns at once unless `import.meta.env.DEV`, before the dynamic `import('@cinnabar/core/seed')`, so the production build leaves the seed out. `lint:deps` covers `apps`, with a rule "apps never import tests/".
5. **Speed.** One commit per task costs time: a few seconds for 10,000 tasks on SQLite in Node (perf). For `?seed=large` on Evolu in the browser (2,000 tasks), measure; if it is too slow for the 30 s wait in `layout.spec.ts`, lower the count for the browser. Don't go back to raw rows.
   **Measured 2026-10-02:** 1.4 s for 10,000 tasks on SQLite in Node; 42 s for 2,000 on Evolu in Chromium (~21 ms a task). So `?seed=large` seeds 600 tasks (~13 s; 157 match Anytime, still far more than the list keeps in the DOM), and `layout.spec.ts` waits up to 60 s for it.
   **Amended 2026-10-02 by ADR 056:** the end-to-end test no longer seeds in the browser. It builds 2,000 tasks with `seedLarge` in Node and loads them through import; `?seed=large` (600) stays for manual use.
6. `choose.ts`'s shared ground gets `packages/core/src/seed/` and `packages/filter/src/testing.ts` in place of `tests/fixtures/`.

## Where this lives

`docs/architecture.md` §1, "Fixture and seed data" (`@cinnabar/core/seed`; `FIXTURE_PROPERTIES`, `FIXTURE_TODAY` in `packages/filter/src/testing.ts`), and "Deterministic ids" (the seed's id source; R-55 owns the formulas). The seed is test support inside core, kept out of the main export like `testing.ts`.

## Sync impact

None for real accounts: the seed runs only on an empty database in a development build. Its rows are the rows the app writes, so sync and import tests built on it start from valid data.

## Consequences

- A change to a Tx function shows up in the seed's own tests, and the end-to-end data obeys every rule core enforces.
- Seeding is slower (one transaction per task).
- Test data lives in a product package, outside its main export.

## Revisit if

Seeding through Tx makes `?seed=large` too slow even at a lower count in the browser.
