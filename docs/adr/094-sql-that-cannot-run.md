# 094. No SQL that SQLite may refuse ever reaches the database

- Status: **accepted (by owner, 2026-10-12, in conversation)**: option A (a parser in `packages/filter`) and the upstream report (decision 6)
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

- *1:* `sqlProblem(sql)` in `packages/filter/src/sql.ts` (beside `scanSql`), called by `checkReadOnlySql`. Tests in `packages/filter/src/sql.test.ts`; the agreement test in `tests/integration/sql-scanners.test.ts` (with better-sqlite3), where storage's splitter is already held to the same corpus.
- *2, 4:* `validateFilter` → `viewProblems` → `checkView` and `viewNeedsRepair`. Tests: core tests of saving, importing and a stored view with `sql:"title = 1 +"`; the [PROP-18] end-to-end test with such a view written by `syncedChange`.
- *3:* the store's `editorChange` asks the editor's check before previewing. Test: an end-to-end test typing the fragment, then adding a task that is saved (it fails on today's code: the task is lost).

## Sync impact

None: nothing new is written; a stored view with a refused fragment is shown as needing repair, never changed ([PROP-12]).

## The owner's answers (2026-10-12)

1. Option A: a parser for SQLite's expression grammar in `packages/filter`, held to SQLite by tests.
2. Yes: report the bug to Evolu, with the reproduction. Filed 2026-10-12 as [evoluhq/evolu#734](https://github.com/evoluhq/evolu/issues/734).

## Revisit if

Evolu catches query errors in its worker (then a wrong parse costs a failed query, not a wedged database, and the parser could be looser).
