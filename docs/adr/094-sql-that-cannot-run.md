# 094. No SQL that SQLite may refuse ever reaches the database

- Status: **accepted (by owner, 2026-10-12, in conversation)**: option A (a parser in `packages/filter`) and the upstream report (decision 6). **Revisited 2026-10-18:** Evolu fixed the bug (8.22.1); the parser stays (below)
- Date: 2026-10-12
- Amends: none; makes [FILT-11] and [PROP-18] true for a raw SQL fragment SQLite can't parse (R-24's rest)

## Context

R-24's last part was the view editor's preview, which logs `console.warn('preview failed')` and goes blank. Measuring why it fails found a data-loss bug.

**What gets through.** `checkReadOnlySql` (`packages/filter/src/validate.ts`) checks the names a fragment uses and its shape (one expression, no `;`, no writes), not whether SQLite can parse it. On the SQLite stand-in (2026-10-12):

| Fragment | `parseFilter` | `validateFilter` | The query |
|---|---|---|---|
| `sql:"nosuchfunc(title) = 1"` | refused (unknown function) | — | — |
| `sql:"nosuchcolumn = 1"` | refused (unknown column) | — | — |
| `sql:"title = 1 +"` | accepted | no issues | throws `near ")": syntax error` |
| `sql:"title GLOB"` | accepted | no issues | throws the same |

**What it does on Evolu** (the app's storage). Evolu's database worker runs a query batch with no `catch` (`loadQueries` in `@evolu/common/dist/src/local-first/Db.js`), so SQLite's error escapes the worker:
- **In the app** (Chromium, the dev build, 2026-10-12): typing `open & sql:"title = 1 +"` into a view's filter, *without saving*, makes the preview's query fail (an uncaught `SQLITE_ERROR` in the page). Reads still answer afterwards, but **every write from then on is lost**: a new task never appears, no error is shown, and after 10 s the queue's watchdog shows [UI-73]'s "Something went wrong saving your data … Quit and reopen Cinnabar." A direct query with the same fragment leaves even later reads pending.
- **In Node** (the agent's storage in Phase 4): the error crashes the process.
- **On the stand-in** the query rejects normally, so no unit test could have seen this (pattern G: a double more lenient than the real store).

So a fragment SQLite can't parse must never be sent to Evolu at all: a check that runs it (with `LIMIT 0`, say) would break the app the same way. The same holds for a view with such a fragment that is saved (`checkView` accepts it today), or arrives by sync or import: opening it, or the sidebar's counts (one query for every view), would wedge the database.

[FILT-11] already says an invalid fragment is rejected with an error shown in the editor, and [PROP-18] that a view needing repair never affects the rest of the app. The spec stands; the code breaks it.

## Decision

1. **A fragment is parsed before it can be stored or run.** Options for the owner:
   - **(A) A parser for SQLite's expression grammar in `packages/filter`** (pure TypeScript, on `scanSql`'s tokens): literals, names, operators with SQLite's precedence, function calls, `CASE`, `IN (…)`, `BETWEEN`, `LIKE/GLOB … ESCAPE`, `IS [NOT]`, `COLLATE`, parentheses, and `(SELECT …)` only as far as [FILT-11] already allows. Anything else is refused with "This SQL can't be read: <where>". Its agreement with SQLite is held by a corpus and a property test on the stand-in (better-sqlite3): every fragment the parser accepts, SQLite prepares; and a list of fragments SQLite refuses, the parser refuses too (the "share the test" pattern of R-08). *Recommended*: it keeps the check pure, in the layer that already validates fragments, and works in the app, the agent and an import alike.
   - **(B) A second, throwaway SQLite** (sqlite-wasm in the browser, better-sqlite3 in Node) with `tasks_v`'s columns, used only to prepare fragments. Exact, but a second WebAssembly database to load in the app and the PWA, behind an async check in every validation path.
   - **(C) Drop raw SQL fragments** (amending ADR 034): the filter language would need to cover what people write SQL for. A product change, not recommended.
2. **The writes refuse it** (`checkView`, so creating, updating and importing a view, ADR 088), with the message under the editor's field ([FILT-11]).
3. **The editor's preview never runs a refused filter**; it shows the message instead, and nothing goes only to the console (R-24's leftover).
4. **A stored view whose fragment is refused needs repair** ([PROP-18]): `viewProblems` reports it (the check is pure, so it stays synchronous), so its query is never run: no count, no list query, not a drop target.
5. **The class:** every query core sends is SQL the compiler wrote, plus raw fragments; with fragments checked, nothing else can carry SQLite syntax errors into Evolu. A test runs every compiled filter of the fixture's views and the filter test corpus on Evolu (`npm run test:evolu`) so the compiler's own output is covered too.
6. **Upstream** (needs the owner's go-ahead, as it is outward-facing): report to Evolu that a failing query in `loadQueries` escapes the database worker and stops later writes, with the reproduction.

## What makes each rule true (for option A)

- *1:* `sqlGrammarProblem` in `packages/filter/src/sql-grammar.ts` and the function table in `packages/filter/src/sql-functions.ts`, called by `checkReadOnlySql` (`packages/filter/src/validate.ts`), which `parseFilter`, `validateFilter` and `compileFilter` all ask. Tests: `packages/filter/src/sql-grammar.test.ts` (each refusal and its message); `tests/integration/sql-grammar.test.ts` (a property: every one of 4,000 generated fragments the check accepts runs over the fixture's rows through core's `tasks_v`, seen to fail at once with the parser switched off; every allowed argument count runs); `tests/e2e/sql-fragments.spec.ts` (the app's SQLite has every function and count).
- *2, 4:* `validateFilter` → `viewProblems` → `checkView` and `viewNeedsRepair`. Tests: `packages/core/src/operations/views.test.ts` (saving is refused), `packages/core/src/view-counts.test.ts` (a stored one needs repair, the others keep their counts); both fail with the parser switched off.
- *3:* the editor's text goes through `parseFilter`. Test: `tests/e2e/sql-fragments.spec.ts` types the fragment, sees the message, then adds a task that is saved (fails with the parser switched off).

## Built (2026-10-12): what building it found and settled

None of these changes a decision; each follows from "no SQL SQLite may refuse reaches the database".
- **Errors while running, not only while reading.** A query that fails on a row goes through the same uncaught path in Evolu's worker. So the parser also refuses what can fail while running: `abs()` and `sum()` (integer overflow; `max(x, -x)` and `total()` instead), `json()` and the JSON-changing functions, `likelihood()`, a JSON function over a column that may not hold JSON (only `tags`, `ancestor_ids` and multi-select properties do, `tasksViewColumns`), a JSON path not written as a valid path, a `LIKE`/`GLOB` pattern or `ESCAPE` not written as text (a long column as a pattern fails). And what SQLite refuses only by scope or arity: a column out of scope, a function's argument count, an aggregate in the wrong place, `(SELECT …)` returning more than one column as a value, a column number after `GROUP BY`/`ORDER BY`, a `LIMIT` that isn't a number. [FILT-18] says so.
- **One check.** The earlier name check (`sqlNames` against the columns) is folded into the parser, which finds each name in its scope; the messages stay ("Unknown column …", "Unknown SQL function …").
- **Decision 2, for an import:** ADR 088 lets an imported view that needs repair through, since readers keep it from running; a view with a refused fragment is such a view (decision 4), so an import keeps it as needing repair rather than refusing the file. Saving one in the app is refused.
- **Decision 3:** `parseFilter` already validates, so the editor shows the parser's message under the field and never previews a refused filter. A preview that still fails is a real fault and goes through `problemOf` as a toast, like any job (ADR 052), not to the console alone.
- **Decision 5's test:** the compiler's own SQL is already run by `packages/filter/src/compile.test.ts` (2,000 random filters on better-sqlite3) and by core's tests on Evolu (`npm run test:evolu`); no separate test was added.
- **The table may be stricter than SQLite, never looser.** better-sqlite3 has SQLite 3.53.2 and the app's Evolu build 3.54.0 (since @evolu/web 3.6); the integration test checks every allowed argument count runs on the first, the end-to-end test that the second prepares each function with those counts (`sqliteRefusedCalls` in `tests/e2e/support/device.ts`; Evolu's build has no `pragma_function_list`).

## Sync impact

None: nothing new is written; a stored view with a refused fragment is shown as needing repair, never changed ([PROP-12]).

## The owner's answers (2026-10-12)

1. Option A: a parser for SQLite's expression grammar in `packages/filter`, held to SQLite by tests.
2. Yes: report the bug to Evolu, with the reproduction. Filed 2026-10-12 as [evoluhq/evolu#734](https://github.com/evoluhq/evolu/issues/734).

## Revisit if

Evolu catches query errors in its worker (then a wrong parse costs a failed query, not a wedged database, and the parser could be looser).

## Revisited, 2026-10-18: Evolu catches query errors

The condition above is met. Since `@evolu/common` 8.22.1 (evoluhq/evolu#734), a query SQLite refuses rejects, and later writes are stored. A wrong parse now costs a failed view, not lost writes; ADR 096's contract case holds that on both adapters. The parser stays as it is: it still keeps a fragment SQLite would refuse out of every view, the sidebar's counts and the agent's queries, and it says in the editor what to write instead ([FILT-11]). It could be loosened now without risking data, but nothing calls for that.

