# 179. `tasks_v` for known tasks is built from their own branches, and lists are grouped in one pass

- Status: accepted (by owner's delegation, 2026-10-20), D46; the owner asked that every query be free of noticeable delay (2026-10-23: "near instantaneous … a user should not noticeably perceive any delays"); amended by ADR 183 (a refresh reloads only the rows in view)
- Date: 2026-10-23
- Amends: ADR 059 (`tasks_v` gets a second form, for a list of tasks)

## Context

After ADR 178, a view's first open at 10,000 tasks takes 116–377 ms in the browser (B-51). A CPU profile of the page (Chromium, Upcoming, 389 ms) showed two costs:
- **157 ms in one function on the main thread:** `groupByDate` (`packages/ui/src/logic/rows.ts`) grew each group by copying its array for every item (`[...group, item]`), the square of the group's size. The same form is in five more places in core: `groupedContext` (`display.ts`), the schema's titles (`query.ts`), the key repair (`repairs/keys.ts`), a multi-select's rows (`task-options.ts`) and undo's rows by table (`undo-rows.ts`, run over every row an import writes).
- **About 150 ms waiting on the database**, of which the read of the 60 rows a screen shows is about 45 ms in native SQLite: `tasks_v` walks the whole tree from every root to give 60 tasks their inherited values. The same whole walk serves a new task's inherited values (`passedDown`, on every new task), a drop's matching and its rows (`matchingIds`, `applyViewToTasksTx`), and every `queryTasks`/`queryOutline` call with `ids`.

## Decision

1. **One `groupBy`** (`packages/core/src/group-by.ts`): one pass, each group an array pushed to. The six places use it, and signature `quadratic-group` refuses the copying form (`m.set(k, [...m.get(k) …])`) in product code, scripts and tests (R-243).
2. **`tasks_v` for known tasks** (`withTasksViewOf(ctx, schema, ids)` in `query.ts`; `tasksViewCtes`' `forIds`): the tree walked *up* from each wanted task to its top-level task, so the cost is those tasks' depth. A task's effective value is the first own value on the way up, a flag's parent's value the first from the parent up, and a walk that meets a loop, a task that isn't live or `MAX_DEPTH` before a top-level task gives no tree row: exactly the whole projection's rows for those tasks. The ids go as one JSON parameter (`json_each`), so the projection meets no limit on parameters (the open-subtask count beside it still binds one per id, as before). A read through a filter holding raw SQL ([FILT-18]) reads the whole projection instead (`tasksViewFor`): a fragment may read `tasks_v` as a table, and must find every task there (review F1 of 3f52bce). Every read of `tasks_v` for given ids uses it; `withTasksView` (the whole tree) stays for reads over every task (a view's outline, its counts).
3. **A property's columns read its value by a scalar subquery**, not a `LEFT JOIN task_prop` per property. SQLite can't drop a left join it can't prove unique, so every query over `tasks_v` paid six lookups per task for columns it never read (the outline of every view: 52 → 39 ms of native SQLite at 10,000 tasks); a scalar is computed only for a query that selects it. The values are the same wherever `task_prop` holds one live row per task and property, as every write makes it (its id is `taskPropId`'s), read through `storedPropValue`'s test (live, valid JSON, ADR 124 decision 5). An import keeps a file's row ids, so a file could hold two: the join listed that task twice, with each value; the scalar lists it once, with one of them.
4. **A view's outline carries only what it lays out** (`queryOutlineMarked`): the matches, the lingering tasks and their ancestors, chosen in SQL (`marked AS MATERIALIZED`, read three times, built once), where it carried every task across the worker's messages to the page and dropped the rest there. The layout used no other row.
5. **The proof is a property test** in `tasks-view.test.ts`, on both adapters: for any forest of up to ten tasks (loops, a task its own parent, deleted, purged and missing parents, every inheritable field and a text, a select and a multi-select property inherited) and any subset, `queryTasks(…, { ids })` equals the whole projection's rows for those ids; and a chain past `MAX_DEPTH`. A filter whose raw SQL reads `tasks_v` as a table has its own test ([FILT-18]).

## Sync impact

None: reads only. The rows are the whole projection's, so what a write decides from them is unchanged.

## Consequences

- ADR 178's benchmark, before → after (Chromium; WebKit): first opens Today 116 → 94 (98), Inbox 123 → 96 (124), Someday 166 → 109 (122), Upcoming 367 → 136 (148), Anytime 245 → 152 (171) ms; a completion 101 → 44 (54) ms (both [TREE-11]'s question opening, not a completion: ADR 183; a real one takes 311–332 ms, B-59); the start 0.88 → 0.83 s. In Node on Evolu, a screen's rows 47 → 20–26 ms. The benchmark's budgets for every other open and the completion fall to about twice these (350 and 120 ms).
- Two forms of `tasks_v` to keep equal: the property test is their guard; a column added to one is added to both, since `tasks_v`'s select is shared and only the tree differs.
- After decision 4 (Chromium; WebKit): Inbox 96 → 76 (65), Someday 109 → 90 (96), Today 94 → 101 (109), Upcoming 136 → 130 (144), Anytime 152 → 166 (163) ms: a view with few matches gains most; one with about 2,800 matches is its SQL (about 60 ms native) and laying out and drawing that many rows (B-51 continues).
