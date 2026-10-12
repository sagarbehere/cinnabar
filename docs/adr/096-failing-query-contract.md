# 096. The adapter contract covers a failing query; Evolu's case runs apart until #734 is fixed

- Status: **accepted (by owner, 2026-10-12, in conversation)**: the guidance log's proposal of the ADR 094 entry, with the mechanism changed after measuring (a child process for Evolu); following evoluhq/evolu#734 at each Evolu upgrade
- Date: 2026-10-12
- Amends: ADR 049 decision 2 (what the contract suite covers: a failing query too)

## Context

ADR 094 found that a query SQLite refuses stops Evolu's later writes (evoluhq/evolu#734), and that no test could see it: the contract suite (`packages/storage/src/contract.test.ts`, ADR 049) checks what each adapter returns, not what a failing query does to the adapter afterwards. The guidance log proposed a "failing query" case on both adapters, starting as a known failure on Evolu; the owner accepted (2026-10-12).

*Measured before building* (Evolu in Node, `openEvoluNode`, memory only, 2026-10-12): `SELECT id FROM task WHERE title = 1 +` neither rejects nor resolves. Evolu's worker throws an uncaught `SqliteError` ("near \")\": syntax error"), the query's promise never settles, and a write after it never runs (nothing in 15 s). Inside Vitest, the uncaught error fails the run and the hang ends in a timeout, so an expected-to-fail test in the same process can't hold it. The owner chose to run Evolu's case in a child process (2026-10-12).

## Decision

1. **The case:** a query SQLite refuses rejects, and a write after it is stored. On the SQLite stand-in it runs in the suite like every other case.
2. **On Evolu, apart, as a known failure:** the case runs a short script in a child process with a 10 s limit, which reports what the query did (rejected, resolved, or never settled) and whether the write after it was stored, or dies on the uncaught error. The test asserts today's broken result (the write isn't stored after a failing query), naming #734; when an Evolu upgrade fixes it, that assertion fails with a message saying to make it the ordinary case on both adapters.
3. **Following #734:** read the issue at each Evolu upgrade (`docs/progress.md` → "Resuming a session"). The test also says so by failing. ADR 094's SQL check stays either way: it also protects the agent, and an app that never sends such SQL doesn't depend on Evolu's fix.

## Where this lives

`packages/storage/src/contract.test.ts` (the case, both adapters; the child's script is written to a temporary file by the test, so no product file exists only for a test). The owner row "Sync tests" in `docs/architecture.md` §1 (the contract suite) gains the case.

## What makes each rule true

- *A failing query rejects and leaves writes working (stand-in):* the case in `contract.test.ts`, run in the suite.
- *Evolu's known failure is seen, and its fix is noticed:* the Evolu case in `contract.test.ts` runs the script twice: first without the failing query, where the write must be stored (so a broken script can't pass as "still lost"), then with it, where the write must not be (today's result). That first run is the outcome a fix would give, so the second assertion is seen to fail on it.

## Sync impact

None: a test.

## Consequences

About 2 s more in `npm test` (the child starts Node and Evolu). An Evolu upgrade that fixes #734 fails a test on purpose, once.

## Revisit if

Evolu fixes #734: the case becomes ordinary on both adapters, and this ADR is amended.
