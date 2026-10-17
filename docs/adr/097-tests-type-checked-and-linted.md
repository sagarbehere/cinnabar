# 097. Every test file is type-checked, and no test leaves a promise floating

- Status: **accepted (by owner, 2026-10-12, in conversation)**: both parts of the guidance log's R-09a proposal, with the hits counted first; the open point answered: `tests/e2e` is in; amended by ADR 122 (`no-floating-promises` runs in the full run); superseded by ADR 134 (the process is in `docs/process.md`)
- Date: 2026-10-12
- Amends: none (extends `docs/architecture.md` §6: the type checker's and ESLint's scope)

## Context

The R-09a entry in the guidance log found two `fc.assert` calls on async properties that weren't awaited, so a counterexample couldn't fail its own test. `@typescript-eslint/no-floating-promises` would have caught both, but it doesn't run on tests. The proposal was to run it on tests, and to first check whether the test folders are even type-checked.

*Measured (2026-10-12, at `5a57aba`):*
- **Type checking.** `npm run typecheck` covers each package's and app's `src` (core, storage, filter and the app include their `*.test.ts`), ui's tests through `tsconfig.scripts.json`, the scripts and their tests, and `tests/e2e` (`tsconfig.e2e.json`, ADR 058). **No project includes `tests/integration`, `tests/sync`, `tests/perf` or `tests/visual`.** Vitest and Playwright only strip their types. A throwaway tsconfig on the same strict base found **11 errors in 5 files**: `tests/integration/fixture.test.ts` (5: `undefined` that `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess` refuse), `tests/sync/views.test.ts` (3) and `tests/sync/builtins.test.ts` (1) (view inputs whose shape doesn't match the input type), `tests/sync/change-signal.test.ts` (1: a `Promise<string>` where `Promise<void>` is declared), `tests/sync/relay.ts` (1: an Evolu `Task` passed where the type says `never`).
- **Floating promises.** `eslint.arch.config.js` leaves out every test file (`NOT_TESTS`), and `arch:check` lints only `apps`, `packages` and `scripts`, never `tests`. The rule, run with `ignoreVoid: false` over all 133 test files (unit tests in packages, the app and scripts; `testing.ts` and `arbitraries.ts`; `tests/integration`, `sync`, `perf`, `visual`), found **2 hits**:
  - `apps/app/src/runner.test.ts:52`: `void enqueue(…)` in the [CMD-47] nested-enqueue test. The test never checks what the outer job's promise settles to after the watchdog releases it.
  - `tests/sync/relay.ts:72`: `void (async () => …)()` for each relay frame. A `throw` inside it (a frame that isn't binary, a protocol error) becomes an unhandled rejection that Vitest reports after the test, not a failure of the test that caused it.
- **End-to-end specs.** The same rule over the 56 files of `tests/e2e` (`tsconfig.e2e.json`): **0 hits**.

## Decision

1. **Every test file is type-checked.** A new `tsconfig.tests.json` (the strict base, Node's types, the DOM library) includes `tests/integration`, `tests/sync`, `tests/perf` and `tests/visual`, and `npm run typecheck` runs it after `tsconfig.e2e.json`. The 11 errors are fixed in the same commit, each read to see whether it hid a wrong test. A view input of the wrong shape, for example, may mean a sync test never wrote what it claims. A test changed that way is seen to fail before its fix.
2. **No test leaves a promise floating.** `no-floating-promises`, with `ignoreVoid: false` and `ignoreIIFE: false` as in product code (the owner, 2026-10-02), runs on:
   - every `*.test.ts` under `packages`, `apps` and `scripts`;
   - `packages/*/src/testing.ts` and `arbitraries.ts`;
   - everything under `tests/` (integration, sync, perf, visual, and e2e).

   It is a block of its own in `eslint.arch.config.js`, with the type information of the project each file belongs to, and `arch:check` lints `tests` as well. The size and complexity limits still don't apply to tests: `NOT_TESTS` stays for those blocks.
3. **The two hits are fixed, not excepted:**
   - the runner test keeps the outer promise and asserts that it resolves to `undefined` after the watchdog (the runner's contract: a failed job's promise resolves to `undefined`);
   - the relay collects the errors its frames raise, and `settled()` in `tests/sync/harness.ts` throws on them as it already throws on Evolu's faults; one that comes after the test's last `settled()` fails it at teardown (`close()`, review F1). A relay error then fails the test that caused it.
4. **The rule starts at zero, so no raise.** Hits never go into the baseline. A new floating promise in a test fails `arch:check` like one in product code.

**The open point, decided by the owner (2026-10-12):** `tests/e2e` is in, though the proposal named unit, integration and sync tests: 0 hits today, and a missing `await` before a Playwright action or assertion is the usual way an end-to-end test passes without checking anything.

## Where this lives

- `tsconfig.tests.json` (new), `package.json`'s `typecheck` script.
- `eslint.arch.config.js` (the new block); `scripts/arch/collect.ts` (`tests` added to the paths ESLint is run on).
- `docs/architecture.md` §6 (the type checker's and ESLint's scope).
- The fixes: the 5 files above, `apps/app/src/runner.test.ts`, `tests/sync/relay.ts`, `tests/sync/harness.ts`.
- Test impact: `pathKind()` already classifies every file these touch (configs are shared ground, so `verify:fast` runs everything for this commit).

## What makes each rule true

- *Every test file is type-checked:* `tsconfig.tests.json` in `npm run typecheck`, which runs in `verify:quick` and in the pre-commit hook. A test in `scripts/lib/paths.test.ts` checks that every tracked `.ts` file under `tests/` falls inside one of the type-checked projects (`tsconfig.e2e.json` or `tsconfig.tests.json`), so a new test folder can't fall outside again. It is seen to fail before the new tsconfig exists.
- *No floating promise in a test:* the ESLint block and `arch:check` over `tests`. A probe line (a `void` promise in a test file) is seen to fail `arch:check` once, then removed.
- *A relay error fails its test:* two tests in `tests/sync/convergence.test.ts` send the relay a frame it can't read (`ws` hands Evolu even a text frame as bytes, so it is Evolu's protocol error, not the relay's own check, that answers) and expect `settled()`, or else `close()` at teardown, to throw with the relay's message. Each is seen to fail on the harness before it.

## Sync impact

None: tests and tooling.

## Consequences

Type errors in integration and sync tests surface on every commit instead of never. `npm run typecheck` gets one more project. A measurement after building goes in the commit. A first test file in a new folder under `tests/` must be in a project, or the paths test names it.

## Revisit if

A test needs a promise left running on purpose: write a reasoned local exception (§7). If three tests need one, the rule's scope is wrong for tests.
