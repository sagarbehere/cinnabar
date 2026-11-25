---
areas: [AGENT]
phase: 8
---

# Agent API (Hermes)

`apps/agent` is a Node service on a machine the person runs (a VPS, for the owner's deployment): a headless storage replica plus an MCP server, so the Hermes agent can fully manage tasks (ADR 010). Replica and key handling are in [sync-security.md](sync-security.md). Tool schemas are generated from the MCP tool definitions into `docs/generated/agent-tools.md` in Phase 8 (ADR 136, ADR 199); this file holds the prose.

## Transport

- **[AGENT-01]** The MCP server is exposed over stdio (preferred) or localhost HTTP. Nothing is exposed through the Cloudflare tunnel. (manual: confirm no tunnel route points at the agent)
- **[AGENT-02]** The MCP server name is `cinnabar` (ADR 027).

## Tools

Every write tool calls a core operation (`packages/core/src/operations/`, ADR 077), the same one the app's commands call, so the agent and the app follow the same rules. The read tools use core's reads.

| Tool | Purpose | Core operation |
|---|---|---|
| `list_views` | List views, each with its id and whether it is pinned ([AGENT-13]) | (read) |
| `run_view(view_id, limit?)` | Run a view, by its id (from `list_views`), and return its tasks | (read) |
| `query(filter_text \| filter_ast \| sql_where, limit?)` | Ad-hoc query | (read) |
| `get_task(id)` | Read one task | (read) |
| `create_task({...})` | Create a task ([AGENT-10]) | `createTask` |
| `update_task(id, patch)` | Patch a task; never its status to done ([AGENT-12]); tags and multi-select options by `{ add, remove }` ([AGENT-16]) | `updateTask` (`changeTags`, `changeOption`), `reopenTasks` |
| `move_task(id, parent_id \| null, position?)` | Reparent / reorder | `moveTasks` |
| `complete_task(id, subtasks?)` | Complete a task; `subtasks`: `"all"` or `"only_this"` ([AGENT-11]) | `completeTasks` |
| `delete_task(id)` | Move a task (and its subtree) to the Trash ([TREE-13]) | `deleteTasks` |
| `create_view(..., pinned?)`, `update_view`, `delete_view` | Manage views ([AGENT-13]) | `createView`, `updateView`, `deleteView` |
| `rename_tag(from, to, merge?)` | Rename a tag on every task; into an existing tag only with `merge` ([AGENT-14]) | `renameTag` |
| `list_properties` | List property definitions | (read) |

- **[AGENT-03]** The server provides exactly the tools in the table above.
- **[AGENT-04]** Every write tool calls a core operation (ADR 077), never a command or a `…Tx` function, and there is no write SQL. When an operation needs a choice the person would make in the app (open subtasks, a tag merge), it writes nothing and returns what is needed; the tool returns that as an error saying how to call again ([AGENT-11], [AGENT-14]). An operation given a task that isn't live (in the Trash, or deleted forever, here or on another device meanwhile) refuses it before writing anything, its tags, values and lists included (R-321).
- **[AGENT-05]** `query` with `sql_where` takes one WHERE-expression over `tasks_v`, never a whole query, and goes through the same check as a raw `sql` filter node ([FILT-11], [FILT-18]) (ADR 129).
- **[AGENT-06]** Every task the agent creates or changes carries `updated_by = "hermes"` (and `created_by = "hermes"` on creation); other rows have no such column ([DATA-09], ADR 129).
- **[AGENT-07]** Every tool call is appended to a JSON-lines audit log with its arguments and resulting ids.
- **[AGENT-08]** `npm run docs:check` fails if `docs/generated/agent-tools.md` doesn't match the tool definitions.
- **[AGENT-10]** `create_task` puts a top-level task in the Inbox (own `inbox` = yes) unless the call passes `inbox: false`, or gives it a do date, tags or Someday without passing `inbox: true`, which creates it processed ([DATA-63]); a task created with a parent inherits from it ([VIEW-13]). A field `create_task` doesn't know (`due` for `due_date`) is refused before anything is written, as `update_task` refuses one (ADR 129). Both take the task's fields, a date's time of day with it (`do_time`, `due_time`, `deadline_time`: `HH:MM`, set in the clock's zone, [DATA-46]), the flags, `tags` and `props`. Until Phase 8 specifies it, `create_task` takes no repeat (ADR 204 decision 9): the tool refuses a `repeat` field, though `createTask` takes one from quick entry ([CMD-60]; R-436). (phase 8)
- **[AGENT-11]** `complete_task` on a task with open subtasks needs `subtasks`: without it the tool writes nothing and returns an error naming them, e.g. "“Plan trip” has 4 open subtasks. Call complete_task again with subtasks: "all" to complete them too, or "only_this" to complete only this task.", with their ids. Without open subtasks the argument is ignored. On success it returns every id it completed: the tasks asked for that were open, and with `subtasks: "all"` the open subtasks below them (ADR 129). "All" means the open subtasks the agent's replica has at that moment (Q34, ADR 077). (phase 8)
- **[AGENT-12]** `update_task` refuses `status: "done"` and points to `complete_task`; `status: "open"` reopens, which never asks ([TREE-11]). (phase 8)
- **[AGENT-13]** `create_view` takes `pinned`, default no: a view the agent makes is in Settings → Views and the palette, and in the sidebar only when the call asks for it (the sidebar is shared by every device). `list_views` says whether each view is pinned, so the agent can say where to find what it made (N3, ADR 077). (phase 8)
- **[AGENT-14]** `rename_tag` renames a tag on every task that has it, those in the Trash included, and leaves views alone ([UI-65]). Into a tag that some task outside the Trash already has, it merges only with `merge: true`. Without it, the tool writes nothing and returns an error naming the tag and how many tasks have it, e.g. "#work is already on 7 tasks. Call rename_tag again with merge: true to merge #wrk into it." (ADR 077, R10). (phase 8)
- **[AGENT-15]** The agent's clock is in the home time zone ([DATA-42]): its "today", and every relative date it reads or sets, are the owner's, wherever the VPS is. With no home time zone set, a tool that needs "today" (a view or filter with a relative date, a relative date it sets) writes nothing and says "Set a home time zone in Settings → General first." (ADR 128) (phase 8)
- **[AGENT-16]** List changes are deltas: `update_task` changes a task's tags with `tags: { add, remove }` and a multi-select property with `props.<key>: { add, remove }`, through the operations the app's commands use, so a tag or option another device changed meanwhile keeps its change (§4 rule 2); a whole list for either is refused, naming the delta form, and `null` clears it (the options or tags the task has go; one another device added meanwhile stays), as the app's Clear does. `create_task` takes lists (ADR 129). (phase 8)
- **[AGENT-17]** A write tool whose write storage reports as failed returns an error saying the change may not have been stored, and the agent reads before trying again; it never says the change failed for certain (Q72, R-141). (phase 8)
- **[AGENT-09]** End to end, Hermes can run `run_view` on Today's view id (ADR 129), `create_task` and `move_task` against the VPS replica and see the results on the Mac. (manual: Phase 8 exit check)
