# 129. The agent's tools: list changes as deltas, unknown fields refused, ids everywhere, a SQL expression

- Status: decisions 1–5 **accepted (by owner, 2026-10-16, in conversation)**: Q38 (a) and Q41 (i)–(iii) of `docs/reviews/2026-10-16-decisions.md`, each the recommendation; decision 6, the new name Q41 (iii) asked for, **accepted (by owner, 2026-10-17, in conversation)**.; amended by ADR 250 (the tool list: 24 tools, by preset)
- Date: 2026-10-17
- Amends: ADR 077's tool mapping (`update_task`, `complete_task`, `run_view`, `query`); [AGENT-05], [AGENT-06], [AGENT-10], [AGENT-11], [DATA-09]

## Context

The 2026-10-16 review found the agent's tool contract out of step with core (R-114, R-96). The agent could change a task's tags or a multi-select only by writing the whole list back, after reading it in another call, so a change another device made meanwhile was undone (§4 rule 2); `create_task` ignored a field it didn't know (`due` for `due_date`) and reported success, where `update_task` refuses one; [AGENT-06] promised `updated_by` on every row the agent writes, which only `task` has; [AGENT-11] promised the ids `complete_task` completed, and `completeTasks` returned only the ids asked for and a count; `run_view(view)` didn't say whether it takes an id or a name, and names aren't unique (§4 rule 5); [AGENT-05] described `read_only_sql` as a query, while the check it goes through accepts one expression over `tasks_v`.

## Decision

1. **List changes are deltas (Q38 (a)).** `update_task`'s patch takes `tags: { add?, remove? }` and, for a multi-select property, `props.<key>: { add?, remove? }`, which `updateTask` hands to `changeTags` and `changeOption`, the operations the app's commands call ([CMD-25], [CMD-34]), each delta whole, so the list is written once (an add and a remove in one call both hold; R-126, 2026-10-20). A whole list for either is refused, naming the delta form; `null` clears it (as built: the app's Clear for a multi-select sends `null` through the same operation, review F1 of `61f9ba0`), removing the rows this device has, so one another device added meanwhile stays. `create_task` still takes lists: a new task has nothing to lose.
2. **`create_task` refuses a field it doesn't know (Q38),** as `update_task` does, through one check of a task input's fields in core.
3. **[AGENT-06] means every task the agent creates or changes (Q41 (i)):** `updated_by = "hermes"`, and `created_by` on creation; other tables have no `updated_by` ([DATA-09] says the same).
4. **`run_view` takes a view's id (Q41 (ii));** `list_views` gives each view's id.
5. **`complete_task` returns every id it completed (Q41):** the tasks asked for that were open, and with `subtasks: "all"` the open subtasks below them. `completeTasks` returns them.
6. **`read_only_sql` is renamed `sql_where` (Q41 (iii) (a)):** a WHERE-expression over `tasks_v`, checked as a raw `sql` filter node is ([FILT-11], [FILT-18]). Not chosen: `sql_expression` (says less about where it goes), `sql` (reads as a whole query).

## Sync impact

Decision 1 removes a read-modify-write: two devices changing different tags or options of one task both keep their change, as `tests/sync/options.test.ts` shows for the app; a two-replica test drives `updateTask`'s deltas.

## Consequences

- The agent and the app make the same list changes through the same operations.
- A mistyped field fails loudly on create as on update.
