# 058. End-to-end helpers by job; the chooser follows what a spec loads in Node

- Status: accepted (by owner, 2026-10-02, in conversation: decisions 1–4, and option A for code the helpers run in Node); superseded by ADR 134 (the process is in `docs/process.md`); amended by ADR 205 (the chooser's Node route retired)
- Date: 2026-10-02
- Amends: ADR 042 decision 2 (`tests/e2e/support.ts` is no longer shared ground); ADR 048 decision 4 (end-to-end support is a kind of its own, chosen by import, not shared)

## Context

ADR 042 named `tests/e2e/support.ts` as shared ground: any change to it runs every end-to-end test. Since R-41 it holds every helper, so it changes often. Measured in the run log on 2026-10-02 (`~/.cache/cinnabar/test-impact/runs.jsonl`, 67 `verify:fast` runs):

| What the run did | Runs | Median time |
|---|---|---|
| Ran every end-to-end test | 50 | 156 s |
| Ran a chosen subset | 5 | 38 s |
| Nothing to run | 5 | 12 s |
| Docs only | 7 | 1 s |

25 of the 50 full runs happened only because `support.ts` changed. The rest: `schema.ts` (8), the package and lock files (8), the Playwright configs (4), choices over 50% (3). `support.ts` was in 17 of the last 100 commits.

A second, older gap: the coverage map records only what ran in the browser. Code a spec runs in Node is invisible to it. Measured: a change to `packages/storage/src/sqlite-adapter.ts` chooses no end-to-end test, though `largeExport` runs it for [UI-29] (ADR 056). The same holds for the lines of `export.ts` that only run in Node, and for the recording code in `scripts/test-impact/` that every spec loads.

Measured closures (every repo file loaded in Node, followed through imports, type-only imports left out): `support.ts` loads 34 files: 23 app files (the seed, `export.ts`, `tx.ts`, `tasks.ts`, `query.ts`, `settings.ts`, the filter package, the SQLite stand-in, `tasks-view.ts`), 6 shared (the seed and fixture data, the schema) and 5 tooling (`record.ts`, `coverage.ts`, `runlog.ts`, `scripts/test-impact/paths.ts`, `scripts/lib/git.ts`; together in 8 of the last 100 commits). `registry.ts` loads nothing more (its imports are types).

## Decision

1. **The helpers live in `tests/e2e/support/`, one module per job**, and `support.ts` goes:
   - `fixtures.ts`: the `test` fixture (coverage recording, `app`, `keyboardOnly`), `expect`, `APP`, `EMPTY_APP`, `openApp`;
   - `keys.ts`: `mod`; `shown-keys.ts`: `shownKeys` (it loads the command registry, which `mod` doesn't need);
   - `rows.ts`: `row`, `activeTitle`, `taskPane`, `listRowCount`;
   - `entry.ts`: `entryOpen`, `enterTasks`, `pickerOpen`, `pinAsView`;
   - `queue.ts`: `holdQueue`, `releaseQueue`;
   - `device.ts`: `syncedChange`, `storageFault`, `storedTask`;
   - `import.ts`: `importFile`; `dataset.ts`: `largeExport` (it loads the seed, export and the stand-in);
   - `timing.ts`: `lingerMs`.

   Every spec imports `fixtures.ts`, so a change there still runs everything (through the 50% rule), which is right. There is no barrel module: a spec imports each helper from its own module. [UI-29]'s test moves into its own spec file, `large-list.spec.ts`, so the code `dataset.ts` loads chooses that test alone.
2. **A new path kind, `e2e-helper`**, for `tests/e2e/support/`. A change to a helper chooses every spec that loads it, directly or through another helper. Other files under `tests/e2e/` that aren't specs stay shared ground.
3. **A deleted or renamed helper runs everything**: the specs that loaded it at the map's commit aren't known.
4. **Text a helper looks for counts for the specs that load it.** Today a template change that removes text chooses the specs that mention it; a helper that mentions it (`importFile` names the Settings buttons) chooses the specs that load the helper.
5. **(Option A) What a spec loads in Node counts as part of it.** Each spec's Node closure (its helpers, and every repo file they and the spec load, through relative imports and workspace package exports, type-only imports left out) is computed from the current files. A change to any file in a spec's closure chooses that whole spec file, alongside what the coverage map chooses. That covers the helpers (decision 2), the product code they run in Node (`sqlite-adapter.ts`, `export.ts`, …), and the recording code every spec loads (`record.ts` and what it loads: a change there runs everything, through the 50% rule). Shared ground still runs everything first.

### What makes each rule true

- Rule 1: the files themselves; `docs/architecture.md` §1 ("E2E helpers") names each helper's module. The signatures `e2e-wait-literal`, `e2e-platform`, `e2e-app-handle` and `e2e-storage` allow `tests/e2e/support/**`.
- Rule 2: `pathKind()` in `scripts/lib/paths.ts` returns `e2e-helper` for `tests/e2e/support/`; `choose()` chooses by closure (rule 5), with tests in `scripts/test-impact/choose.test.ts`, the escape case first (a spec that loads a changed helper, directly or through another, is chosen; one that doesn't isn't).
- Rule 3: `runsEverything()` in `choose.ts`, with a test.
- Rule 4: `gather()` passes the helpers' text with the specs'; `byRemovedText()` turns a helper that mentions the text into the specs that load it, with a test.
- Rule 5: `nodeClosure()` in `scripts/test-impact/imports.ts` (TypeScript's syntax tree, not a regex; an import it can't resolve throws, so a missed file can't pass silently), unit-tested; `gather()` computes each spec's closure; `choose()` uses it.

## Where this lives

- `scripts/lib/paths.ts` (`pathKind`), `scripts/test-impact/imports.ts` (new), `gather.ts`, `choose.ts`: the "Which tests a change can affect" row of `docs/architecture.md` §1.
- `tests/e2e/support/*.ts`: the "E2E helpers" row.
- Searched for [UI-29] in tests and code: its test moves from `layout.spec.ts` ("state and scale", now "state") to `large-list.spec.ts` unchanged; `dev.ts` keeps `?seed=large` for manual use.
- ADR 042 decision 2 and ADR 048 decision 4: their status lines link here. ADR 056 and ADR 057 name `support.ts` as where `largeExport`, `importFile` and `syncedChange` lived; they keep their wording (a record of the decision), and the map row says where each helper is now.

## Sync impact

None: test tooling only.

## Consequences

- A change to a helper runs the specs that use it: from one spec (`holdQueue`, `largeExport`) to 33 (`row`, `mod`, which then run everything through the 50% rule).
- A change to core's write path (`tx.ts`, `tasks.ts`) also runs `large-list.spec.ts` (one test, ~3 s), because `seedLarge` runs it in Node.
- A change to the recording code in `scripts/test-impact/` runs every end-to-end test, as it should: every spec loads it.
- The chooser now reads every helper and follows imports at each `verify:fast` (a few dozen files, parsed once each).

## Revisit if

Most helper changes still end up running everything (a helper used by most specs changing often): then split that helper further, or reconsider the 50% rule.
