---
areas: [AGENT]
phase: 8
---

# Agent API

`apps/agent` is one program for any MCP client on the machine it runs on (Hermes, Claude Code, the Claude app on a computer): a headless storage replica plus an MCP server, holding a synced copy of the account as a device of it does, and writing through core's operations (ADR 010, ADR 196, ADR 250). Replica and key handling are in [sync-security.md](sync-security.md). Tool schemas are generated from the MCP tool definitions into `docs/generated/agent-tools.md` (ADR 136, ADR 199); this file holds the prose.

## The service

- **[AGENT-18]** One installation is one replica and one device of the account, run as a service (systemd on Linux, a launchd agent on the Mac), however many clients connect; each client connects with a token of its own (ADR 196 decision 3, ADR 250 decision 1). (manual: one service process holds the replica, checked at install)
- **[AGENT-01]** The MCP server speaks MCP's Streamable HTTP transport (2026-07-28, and 2025-11-25 for older clients) on 127.0.0.1 only. Nothing reaches it from another machine unless the person puts a tunnel in front of the port, as the README's advanced section describes, the passage of task text through the AI provider then being the person's choice (ADR 250 decision 21). (manual: confirm the service listens on 127.0.0.1 alone, and no route of the project's own tunnel points at it)
- **[AGENT-19]** Every request carries a token; one without a token the installation holds is refused. The `Host` must be localhost or a host the installation lists; a request with an `Origin` is refused unless that origin is listed. A request arriving on a listed public host may use only a token marked remote. Past the host and origin checks, what a request may do is its token's alone, never decided by a proxy's header (ADR 250 decision 21).
- **[AGENT-02]** The MCP server name is `cinnabar` (ADR 027).

## Tools

Every write tool calls a core operation (`packages/core/src/operations/`, ADR 077), the same one the app's commands call, so the agent and the app follow the same rules. The read tools use core's reads. A token is shown only its preset's tools (ADR 250 decision 6).

| Tool | Purpose | Preset | Core |
|---|---|---|---|
| `get_context` | Today and now in the home time zone, the zone, week start, workdays, time format; the token's name, preset and what is left of its ceiling this hour; the replica's last sync and whether it has caught up | Look | the settings |
| `list_views` | Views with their icon, sidebar section and order, filter as text, grouping, sort, the count choice and both counts, whether pinned ([AGENT-13]), the reason one needs repair | Look | the views |
| `run_view` | Run a view by its id (from `list_views`): its items with their group, the timed section, context rows, counts | Look | the view's list read |
| `query` | An ad-hoc query: filter text, AST or `sql_where` ([AGENT-05]); `explain` returns the canonical filter and the count | Look | the filter's compiler |
| `get_task` | Read one task, as the person reads it, with its open subtasks and, for a series, its recent done copies | Look | the task as read |
| `list_properties`, `list_tags`, `list_trash` | Property definitions; tags and their use; the Trash | Look | the properties, `tagUsage`, `listTrash` |
| `create_task` | Create a task ([AGENT-10]) | Capture | `createTask` |
| `undo` | Take back the token's own recent steps | Capture | the app's revert |
| `update_task` | Change one or several tasks ([AGENT-12], [AGENT-16]) | Assistant | `updateTasks`, `setRepeat`, `removeRepeat` |
| `move_task`, `move_to_view` | Reparent or reorder; move to a view by its rules | Assistant | `moveTasks`, `moveToView` |
| `complete_task`, `reopen_task`, `skip_occurrence` | Complete ([AGENT-11]), reopen, skip a repeat's occurrence | Assistant | `completeTasks`, `reopenTasks`, `skipOccurrence` |
| `delete_task`, `restore_task` | Move a task (and its subtree) to the Trash ([TREE-13]), never forever; restore one | Assistant | `deleteTasks`, `restoreTask` |
| `create_view`, `update_view`, `delete_view` | Manage views ([AGENT-13]) | Organiser | `createView`, `updateView`, `deleteView`, `moveViewToGroup` |
| `rename_tag`, `delete_tag` | Rename a tag on every task ([AGENT-14]); delete one | Organiser | `renameTag`, `deleteTag` |
| `update_property` | A select's options only: add, relabel, reorder | Organiser | `updateProperty` |

- **[AGENT-03]** The server provides exactly the tools in the table above, 24 of them (ADR 250 decisions 3 and 4).
- **[AGENT-04]** Every write tool calls a core operation (ADR 077), never a command or a `…Tx` function, and there is no write SQL. When an operation needs a choice the person would make in the app (open subtasks, a tag merge), it writes nothing and returns what is needed; the tool returns that as an error saying how to call again ([AGENT-11], [AGENT-14]). An operation given a task that isn't live (in the Trash, or deleted forever, here or on another device meanwhile) refuses it before writing anything, its tags, values and lists included (R-321).
- **[AGENT-05]** `query` with `sql_where` takes one WHERE-expression over `tasks_v`, never a whole query, and goes through the same check as a raw `sql` filter node ([FILT-11], [FILT-18]) (ADR 129).
- **[AGENT-06]** Every task an agent creates or changes carries `updated_by = "agent:<name>"` (and `created_by` the same on creation), `<name>` being the name of the token its client connected with: one installation signs with as many names as it has tokens. The prefix `agent:` is kept for agents: no device's name may start with it ([DATA-09]). Other rows have no such column (ADR 129, ADR 196 decision 2, ADR 250 decision 1).
- **[AGENT-07]** Every tool call is appended to an audit log on disk that holds no task text ([SYNC-09]): its time, the tool, the token's id and name, the outcome (refusals included), the step's id and the ids it touched. The log is rotated after 90 days and readable only by the user the service runs as (ADR 250 decision 24).
- **[AGENT-08]** `npm run docs:check` fails if `docs/generated/agent-tools.md` doesn't match the tool definitions.
- **[AGENT-10]** `create_task` puts a top-level task in the Inbox (own `inbox` = yes) unless the call passes `inbox: false`, or gives it a do date, tags or Someday without passing `inbox: true`, which creates it processed ([DATA-63]); a task created with a parent inherits from it ([VIEW-13]). A field `create_task` doesn't know (`due` for `due_date`) is refused before anything is written, as `update_task` refuses one (ADR 129). Both take the task's fields, a date's time of day with it (`do_time`, `due_time`, `deadline_time`: `HH:MM`, set in the clock's zone, [DATA-46]), the flags, `tags` and `props`. Until Phase 8 specifies it, `create_task` takes no repeat (ADR 204 decision 9): the tool refuses a `repeat` field, though `createTask` takes one from quick entry ([CMD-60]; R-436). (phase 8)
- **[AGENT-11]** `complete_task` on a task with open subtasks needs `subtasks`: without it the tool writes nothing and returns an error naming them, e.g. "“Plan trip” has 4 open subtasks. Call complete_task again with subtasks: "all" to complete them too, or "only-this" to complete only this task.", with their ids (`"only-this"`, core's and the app's spelling). Without open subtasks the argument is ignored. On success it answers per task with the step's completions, as the app's toast reads them (ADR 200 decision 26, ADR 250 decision 4): done; or, for a repeating task, advanced to its next date with its done copy; or the series ended; with `subtasks: "all"` the open subtasks below them among them (ADR 129). "All" means the open subtasks the agent's replica has at that moment (Q34, ADR 077). (phase 8)
- **[AGENT-12]** `update_task` refuses `status: "done"` and points to `complete_task`; `status: "open"` reopens, which never asks ([TREE-11]). (phase 8)
- **[AGENT-13]** `create_view` takes `pinned`, default no: a view the agent makes is in Settings → Views and the palette, and in the sidebar only when the call asks for it (the sidebar is shared by every device). `list_views` says whether each view is pinned, so the agent can say where to find what it made (N3, ADR 077). (phase 8)
- **[AGENT-14]** `rename_tag` renames a tag on every task that has it, those in the Trash included, and leaves views alone ([UI-65]). Into a tag that some task outside the Trash already has, it merges only with `merge: true`. Without it, the tool writes nothing and returns an error naming the tag and how many tasks have it, e.g. "#work is already on 7 tasks. Call rename_tag again with merge: true to merge #wrk into it." (ADR 077, R10). (phase 8)
- **[AGENT-15]** The agent's clock is in the home time zone ([DATA-42]): its "today", and every relative date it reads or sets, are the owner's, wherever the agent's machine is. With no home time zone set, a tool that needs "today" (a view or filter with a relative date, a relative date it sets) writes nothing and says "Set a home time zone in Settings → General first." (ADR 128) (phase 8)
- **[AGENT-16]** List changes are deltas: `update_task` changes a task's tags with `tags: { add, remove }` and a multi-select property with `props.<key>: { add, remove }`, through the operations the app's commands use, so a tag or option another device changed meanwhile keeps its change (§4 rule 2); a whole list for either is refused, naming the delta form, and `null` clears it (the options or tags the task has go; one another device added meanwhile stays), as the app's Clear does. `create_task` takes lists (ADR 129). (phase 8)
- **[AGENT-17]** A write tool whose write storage reports as failed returns an error saying the change may not have been stored, and the agent reads before trying again; it never says the change failed for certain (Q72, R-141). (phase 8)
- **[AGENT-09]** End to end, Hermes (on the VPS) and Claude Code (on the Mac) can each run `run_view` on Today's view id (ADR 129), `create_task` and `move_task` against their machine's agent and see the results on the Mac (`docs/phases.md`, Phase 8's exit; ADR 196, ADR 250). (manual: Phase 8 exit check)
