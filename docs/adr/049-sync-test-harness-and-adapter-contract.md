# 049. Testing on Evolu: an adapter contract, two-replica sync tests, and tests that read through core

- Status: accepted (by owner, 2026-10-02, in conversation: decisions 2–5 as proposed, the stand-in behaving like Evolu, both adapters in `npm test` within 10 s, the in-process relay with `ws`, the stand-in's simulated sync removed; decision 1 was already binding under ADR 046); amended by ADR 096 (the contract covers a failing query); amended by ADR 120 (tests write rows from elsewhere through one helper, signed by another device); amended by the owner's answer to Q60 (2026-10-16, in conversation, `docs/reviews/2026-10-16-decisions.md`): decision 3's list is derived; amended by ADR 123 (an Evolu-only failure is counted as its own kind of escape); amended by ADR 162 (the tests run on `@evolu/nodejs`'s own `createRelay`, from `infra/relay`'s install)
- Date: 2026-10-02
- Amends: ADR 014 (G6, two-replica merge tests run on the SQLite stand-in), [SYNC-06] (how convergence is tested)

## Context

The architecture review (R-40) found that the tests check sync behaviour on a stand-in, not on Evolu:
- Every core test runs on `createSqliteAdapter` (`packages/core/src/testing.ts`). Only one smoke test runs core on Evolu (`tests/integration/evolu-adapter.test.ts`).
- The stand-in differs from Evolu where it matters for Phase 4:
  - it simulates sync with its own last-writer-wins (`merge` in `packages/storage/src/sqlite-adapter.ts`);
  - an update of a missing row throws, while Evolu creates a partial row;
  - `updatedAt` means something else;
  - it doesn't quarantine changes from a drifting clock or an unknown column, as Evolu does.
- [TREE-10]'s convergence test runs on two SQLite replicas (`packages/core/src/cycles.test.ts`).
- About 25 core tests and three E2E helpers read storage tables with raw SQL. They use three different "deleted" predicates.

Step 4 of the review's order of work (R-45 to R-54: seeding, cycle repair, lifecycle columns, order keys, JSON merges, invariants, undo, orphans) can't be tested without a harness that syncs real Evolu replicas. `docs/architecture.md` §4 rule 10 already requires a two-replica test for every new write path "once the harness exists".

Evolu's relay logic is in `@evolu/common`, which we already depend on: `createRelaySqliteStorage`, `createRelayStorageTables` and `applyProtocolMessageAsRelay`. The separate `@evolu/relay` package (used by the Phase 0 spike, G4) wraps them in a WebSocket server. It depends on `@evolu/nodejs` (installable at the root since Evolu 8.24, ADR 162's note), whose optional peer dependencies npm couldn't resolve then; so `packages/storage/src/evolu/node.ts` adapted its SQLite driver instead of depending on it, until Evolu 8.24 (it runs @evolu/nodejs's driver since).

## Decision

1. **Tests read through core** *(already binding: `docs/architecture.md` §2, ADR 046)*. Core's tests and the E2E helpers assert through core's reads (`getTask`, `queryTasks`, `listTrash`) and a few helpers in `packages/core/src/testing.ts`, never through storage tables. The three `getTask` wrappers and the three E2E `stored()` helpers become one each. In E2E, values are read through the app's dev-only handle, which calls core's `getTask`. The handle is R-41's `appHandle()`, built here if R-41 hasn't built it yet.
2. **One adapter contract suite** runs on both adapters: the SQLite stand-in and Evolu in Node (memory mode). It covers what core relies on:
   - insert, update and read back, including `isDeleted`;
   - an update of a row that doesn't exist;
   - which columns an update writes;
   - `createId` and `idFromString`;
   - change notification (once R-46 defines it).

   Where the two adapters differ, **the stand-in changes to behave like Evolu.** For example, an update of a missing row creates the partial row, as Evolu does. The reason: a unit test on the stand-in must never pass where the app on Evolu would do something else.

   **Measured on 2026-10-02:** an insert sets `createdAt` and leaves `updatedAt` and `isDeleted` null; an update keeps `createdAt` and sets `updatedAt`; an update of a missing row creates it with no `createdAt` (since Evolu 8.23.1, with `createdAt` set and `updatedAt` null: ADR 096, revisited); an insert of an existing id updates the given columns. The stand-in now does all of these. **One exception, the owner's choice (2026-10-02, in conversation):** Evolu silently accepts a column the schema doesn't have (it quarantines the value). Here the Evolu adapter changes instead, and **both adapters refuse it** (`checkMutation` in `packages/storage/src/schema.ts`, `UnknownColumnError`), checking the whole mutation before writing any of it, values included (Evolu throws halfway through a batch on a value it can't store). An import that meets such a column is refused whole with a clear message ([EXP-08], the owner's choice, 2026-10-02).
3. **A test core on either adapter** (built as `openTestCore({ adapter: 'sqlite' | 'evolu', clock })` and `testCore()`; `createTestCore()` stays the synchronous stand-in). `commands.test.ts` and `tasks.test.ts` run on both adapters in `npm test`, if the Evolu run adds under 10 s on the Mac. Otherwise the Evolu run moves to the full run only. **Amended (Q60, 2026-10-16):** `testCore()` means both adapters: every test file that calls `await testCore(` runs on Evolu, derived in `vitest.config.ts` (`ON_BOTH_ADAPTERS`), not listed by hand; `tests/integration/both-adapters.test.ts` compares it with git's own listing. The Evolu run is in the full run only (`npm run test:evolu`; 21.4 s before the four files the hand list missed joined, 21.8 s after, on the Mac).

   **Built 2026-10-02:** `openTestCore({ adapter })` and `testCore()` in `testing.ts` (`createTestCore()` stays the synchronous stand-in). The Evolu run took about 13 s on the Mac, so it is the full run's own step, `npm run test:evolu` (the Vitest project `evolu`, which sets `TEST_ADAPTER=evolu`), not part of `npm test`.
4. **Sync tests use real Evolu replicas and a relay inside the test process:**
   - a harness in `tests/sync/harness.ts`: `createReplicas(n)` opens `n` Evolu replicas in Node (`openEvoluNode`, memory mode, one owner), connected to a relay built from `@evolu/common`'s relay functions behind a `ws` WebSocket server on a random localhost port;
   - `ws` becomes a direct devDependency (today it is only in the tree through happy-dom, which Q20 removes);
   - the harness can take a replica offline and back (close its relay connection), and can wait until all replicas have the same rows (`settled()`), so tests don't sleep;
   - the alternative, running the real `@evolu/relay` as a child process, matches production more closely. But it needs `@evolu/nodejs`, which npm can't install here, and a process per test file. The relay functions it would run are the same ones in `@evolu/common`.
   **Built 2026-10-02:** `tests/sync/relay.ts` (adapted from `@evolu/nodejs`'s relay, MIT) and `tests/sync/harness.ts` (`createReplicas`, `settled`, `concurrently`; the relay's `hold`/`release` stand in for offline periods: they hold every replica at once, not one device; per-device offline comes when a test needs it). Measured: replicas in one process shared Evolu's shared worker, locks and broadcast channels, as browser tabs do, so a write reached the other replica without the relay. `openEvoluNode({ isolated: true })` gives a replica its own shared worker and its own namespace for locks and channels; with it, held edits stay apart until released. The sync tests take under a second and run in `npm test`.
5. **The stand-in stops pretending to sync.** `merge` and `columnHistory` leave `createSqliteAdapter`; Q25 removes `columnHistory` anyway. [TREE-10] and every convergence test move to the harness. The stand-in stays for fast unit tests of one device. (Built 2026-10-02: `merge`, `importChanges` and `exportChanges` are gone; `columnHistory` stays until R-47 builds Q25's repair, because [TREE-09]'s current rule still reads it.)
6. **[SYNC-06] is reworded:** "Covered by integration tests with two or more Evolu replicas syncing through a relay in the test process (`tests/sync/`), including offline periods and reparent races, and a scripted chaos test."

**The order of work** inside R-40:
1. the core read helpers, and rewriting the raw SQL in tests (decision 1, already binding, so it can start before this ADR is accepted);
2. the contract suite and the stand-in changes;
3. `createTestCore` by adapter;
4. the harness, with [TREE-10] moved onto it as its first user.

## Where this lives

- `packages/core/src/testing.ts`: `createTestCore`, the read helpers (`docs/architecture.md` §1, "A core for tests").
- `packages/storage/src/contract.test.ts`: the contract suite, run on both adapters (`describe.each`).
- `tests/sync/`: the harness and the sync tests (the map's "Sync tests" row).

## Sync impact

None for the app. This is what will test the sync impact of every later write path (§4 rule 10).

## Consequences

- Step 4 of the review can be tested on Evolu, and each of its fixes gets a two-replica test.
- Tests stop depending on table layouts, so the storage changes in step 4 don't break unrelated tests.
- `npm test` gets slower by the Evolu runs. The 10 s limit in decision 3 keeps that bounded.
- The in-process relay is ours to keep working when `@evolu/common` changes its relay API, though it is a few dozen lines.

## Revisit if

The in-process relay can't be built from `@evolu/common` as described, or behaves differently from `@evolu/relay` (then run the real relay as a child process, with its dependencies installed outside npm's resolution). Or the Evolu runs make `npm test` too slow for the fast tier.
