# Phase 8 design: the investigations and critiques behind ADR 250

Three investigations (2026-12-05) checked the earlier Phase 8 documents against the app as it is, and MCP as it is; their notes follow, as written. The critique rounds of ADR 250 are added after them.


---

## Phase 8: what the planned MCP tools can't do, against the app as of 299b05b (2026-12-05)

Read-only investigation. Planned tools: `docs/spec/agent-api.md:19-32` (13 tools), ADR 129. `apps/agent` holds only `.gitkeep`.
Paths are relative to the repo root (`/Users/sagar/experiments/cinnabar`).

### 0. Headline findings

1. **About 34 of core's 53 operations have no tool**, including several an agent plainly needs: setting, skipping and removing a repeat (`operations/repeats.ts:32,99,125`), *Move to…* a view (`moveToView`, `operations/tasks.ts:234`), restoring from the Trash (`operations/trash.ts:16`), deleting a tag (`operations/tags.ts:42`), and adding an option to a select property (`updateProperty`, `operations/properties.ts:228`).
2. **The agent can't list tags, the Trash, sidebar groups or counts.** No tool reads `tagUsage` (`tags.ts:69`), `listTrash` (`trash.ts:63`), `loadSidebarGroups` (`views.ts:435`) or `viewCounts` (`view-counts.ts:105`).
3. **`run_view` can't be built from core alone.** The app puts together how a view is read (grouping, sort, times first, the repair check) in `apps/app/src/state/loading.ts:91-101,139-150`. Core's "for the agent" helper `displayFilter` (`display.ts:472`) takes a filter, not a view, and drops `groupCounts` and `shownBelow`. The agent would have to copy the app's code, which breaks rule 1. Core needs one "a view's list" read that both the app and the agent call.
4. **`complete_task` would misreport a repeating task.** Completing it moves the series forward and leaves it open with the same id ([DATA-17]). `Completed` (`operations/tasks.ts:105-110`) carries only ids. The app's toast reads the outcome from the step's ChangeSet (`set.completions`, architecture §3). As planned, the tool would say "completed" while the task is still open with a new date.
5. **The spec has drifted from later ADRs and code:**
   - [AGENT-01] still says stdio is preferred. ADR 196 decision 3 chose one service per machine over localhost HTTP.
   - [AGENT-06] still says `"hermes"`. ADR 196 decision 2 gives each installation its own `agent:<label>`; `app-info.ts:24` still has `AGENT_DEVICE = 'hermes'`.
   - [AGENT-11] says `"only_this"`; core says `'only-this'` (`tasks.ts:344`).
   - [AGENT-15] depends on [DATA-42], the home time zone, which **isn't built**. There is no `home_time_zone` in `SETTINGS` (`settings.ts:46-66`) and no "Set home time zone…" command; the only trace is a comment at `context.ts:26`.
6. **Quick entry is reusable as is.** `parseQuickEntry(text, {properties, today, weekStart})` (`quick-entry.ts:146`) is pure. `quickTaskFields` (`quick-entry.ts:154`) turns its result into `createTask` input, repeat included. The same line could serve `create_task` (and, through `editTaskInRow`, an edit), with a dry run that returns what was read.

### 1. Inventory (counted)

#### 1a. Core operations: `packages/core/src/operations/*.ts`, 53 exported `async` writers

| File | Operations | n |
|---|---|---|
| tasks.ts | createTask 95, completeTasks 116, reopenTasks 137, moveTasks 154, dropTasks 177, moveAmongSiblings 212, moveToView 234, deleteTasks 252, updateTask 309, updateTasks 322, editTaskInRow 373, indentTasks 415, outdentTasks 429 | 13 |
| views.ts | createView 97, updateView 142, deleteView 165, setViewGrouping 174, setViewPinned 187, setViewIcon 196, resetView 202, restoreBuiltinViews 224, createSidebarGroup 246, renameSidebarGroup 261, deleteSidebarGroup 269, moveSidebarGroup 275, moveView 287, moveViewToGroup 297, pinTaskAsView 312 | 15 |
| properties.ts | createProperty 115, renamePropertyKey 152, updateProperty 228, changePropertyType 266, writeInForm 305 (internal helper), deleteProperty 332 | 6 |
| settings.ts | setWeekStart 25, setWorkday 35, setTimeFormat 50, setMorningTime 57, setInherited 64, setBuiltinChip 77, setPProperty 89 | 7 |
| repeats.ts | setRepeat 32, skipOccurrence 99, removeRepeat 125 | 3 |
| task-lists.ts | changeTags 63, changeOption 113, setPropertyValue 145 | 3 |
| trash.ts | restoreTask 16, purgeTask 43, emptyTrash 51 | 3 |
| tags.ts | renameTag 22, deleteTag 42 | 2 |
| import.ts | importData 171 | 1 |

Other exported writers outside `operations/` are internal `…Tx` steps (task-tags, task-values, done-copy, completions, decisions), the start and repairs (`maintenance.ts:97`, `seedNewAccount` `views.ts:248`, `repairCycles`), undo (`revert`/`reapply`, `undo-rows.ts:111,141`) or device-local state (`renameDevice` `device.ts:77`, `setRelay` `relay.ts:84`). None of them is a tool candidate: [AGENT-04] forbids `…Tx`.

#### 1b. Commands: `createDefaultRegistry()` registers 146

I counted these by running the registry (`commands/defaults.ts:26-59`). By prefix: task 34, view 32, settings 19, selection 9, help 9, sync 8, property 6, group 6, trash 4, data 4, app 4, tag 3, tree 2, edit 2, detail 2, pane 1, palette 1.

About 60 are UI-only and have no data meaning for an agent: selection, tree, detail, pane, palette, app, help, `view.jump.*`, `view.fold*`, `view.collapseAll`/`expandAll`, `view.quickFilter`, `view.showViews`, theme, text size, `settings.open`. Every command that changes data calls one of the operations above.

#### 1c. Core reads an agent might need (about 35)

- **Tasks:** `queryTasks` (`query.ts:440`), `getTask` 489, `openTaskTitles` 473, `descendantIds` 510.
- **Views:** `loadViews` (`views.ts:327`), `getView` 331, `loadSidebarGroups` 435, `sidebarOrder` (`sidebar-order.ts:83`), `viewProblems` and `listNeedsRepair` (`views.ts:366,417`), `viewCounts` and `countChoice` (`view-counts.ts:105,32`), `displayOutline` and `displayFilter` (`display.ts:194,472`), `listGroupingOf` (`grouping.ts:134`), `sortingOf` (`sorting.ts:53`), `destinationsOf` (`destinations.ts:25`).
- **Tags:** `tagUsage` (`tags.ts:69`), `viewsMentioningTag` 86.
- **Trash:** `listTrash` (`trash.ts:63`).
- **Properties:** `loadProperties` and `loadSchema` (`query.ts:71,196`), `propertyUsage` (`properties.ts:21`), `previewTypeChange` 126.
- **Settings:** `weekStart`, `timeFormat`, `morningTime`, `readPBinding`, `inheritedFields`, `builtinChipDefaults`, `storedWorkdays` and `workdays` (`settings.ts:141-257`).
- **Repeats:** `parseRepeat` and `formatRepeat` (`repeat-phrase.ts:62,283`), `previewNewTaskRepeat` (`typed-tasks.ts:152`).
- **Quick entry:** `parseQuickEntry` and `quickTaskFields` (`quick-entry.ts:146,154`), `newTaskInputAt` (`typed-tasks.ts:136`), `CREATING_HELP_*` (`creating-help.ts`).
- **Filter language:** `parseFilter` (`filter/src/parse.ts:44`, which returns `{ok:false, error:{message,line,column}}`), `formatFilter` (`format.ts:37`), `validateFilter` and `checkReadOnlySql` (`validate.ts:44,254`), `readQuickFilter` (`quick-filter.ts:23`), `FILTER_HELP` (`filter-help.ts:23`).
- **Reminders and morning:** `reminderTasks` and `upcomingReminders` (`reminders.ts:315,349`), `todayMornings` (`morning-summary.ts:106`). Both are per device.
- **Data and account:** `exportData` (`export.ts:33`), `accountSize` (`account.ts:107`).
- **Device and sync:** `deviceLabel` (`device.ts:62`), `syncShown` (`sync-status.ts:49`).
- **Undo:** the in-memory, per-device stack (`commands/undo.ts:1`: "never synced").

### 2. Coverage

Key: **F** fully covered, **P** partly, **–** not covered. "Need" is how much an agent plausibly needs it.

#### Tasks

| Operation or read | Tool | Cov | Need | Note |
|---|---|---|---|---|
| createTask | create_task | P | high | The spec lacks `view_id` (the view's add rules), `group` and `keepParent` (`typed-tasks.ts:29-36`) and `position` (`tasks.ts:46`). `repeat` is refused on purpose ([AGENT-10], ADR 204 d9), although `NewTaskInput` takes one (`typed-repeat.ts:19`). |
| updateTask | update_task | F | high | Fields allowed: `PATCHED_FIELDS` (title, notes, status, do_date, do_time, due_date, deadline; `filter/src/fields.ts:139-237`) plus `TIME_FIELDS` (`date-group.ts:87`), the flags, `tags`/`props` deltas. No repeat. |
| updateTasks (many ids) | – | – | med | Triage is a bulk job ("mark these 12 processed"). Today that means one call per task. |
| completeTasks | complete_task | P | high | The result has no repeat outcome (headline 4). |
| reopenTasks | update_task status open | P | med | `Reopened.series.next` (`reopened-series.ts`) is lost. |
| moveTasks, moveAmongSiblings, indentTasks, outdentTasks | move_task | F | – | Indent and outdent are move_task with a parent. |
| dropTasks | – | – | low | Drag; its `into` a group is `update_task props`. |
| **moveToView** (*Move to…*) | – | – | **high** | "Put it in Today / Someday / This week" applies the view's rules ([DROP-01], [DATA-63]); a field patch is not the same thing. Returns `needsChoice` when a rule completes the task (`operations/tasks.ts:234-249`). |
| editTaskInRow (a natural-language edit line) | – | – | med | "Move to fri #errands every week" as one line; takes `Changed<RowEdit>` (`row-edit.ts:13`). |
| deleteTasks | delete_task | F | high | |
| **setRepeat / skipOccurrence / removeRepeat** | – | – | **high** | `setRepeat` takes the same phrase the app's *Repeat…* takes (`repeats.ts:32-84`). Skip is [DATA-61]. |
| Done copies (`repeat_of`, `repeat_date`, `copy_of`) | get_task, query | P | med | Present in `tasks_v` (`tasks-view.ts:390`), but nothing tells the agent what they mean. |
| Due and deadline zones | create/update_task | P | low | A time always takes the clock's zone ([DATA-46], `date-group.ts:91`). The agent can't say "5 pm New York time". `do_time` floats; due and deadline times are fixed instants. |

#### Tags

| Operation or read | Tool | Cov | Need |
|---|---|---|---|
| changeTags (deltas) | update_task | F | |
| renameTag | rename_tag | F | |
| **deleteTag** (`tags.ts:42`; no confirmation, Trash included) | – | – | med |
| **tagUsage** (list tags with counts) | – | – | **high**: the agent can't see which tags exist except by scanning tasks |
| viewsMentioningTag | – | – | low; rename_tag's answer could include it |

#### Properties

| Operation or read | Tool | Cov | Need |
|---|---|---|---|
| loadProperties | list_properties | F | |
| changeOption, setPropertyValue | update_task props | F | A select is set by **option id** (`quick-entry.ts:25`: "option ids for selects"), so the agent must map labels itself. |
| **updateProperty** (add, relabel or reorder options) | – | – | **med-high**: "add project X to the Project select" |
| createProperty | – | – | med |
| renamePropertyKey, changePropertyType, deleteProperty | – | – | low; destructive or view-breaking |
| propertyUsage, previewTypeChange | – | – | low |

#### Views and the sidebar

| Operation or read | Tool | Cov | Need | Note |
|---|---|---|---|---|
| createView / updateView / deleteView | create/update/delete_view | P | high | `updateView` takes `Changed<ViewPatch>`. Only the two editor diffs may brand one (`changed.ts:1-3`, signature `changed-brand`), so the agent needs a sanctioned third maker. The spec doesn't say whether the filter is text or an AST. |
| setViewGrouping, setViewPinned, setViewIcon | update_view | P | med | `ViewPatch` already holds `group_by`, `pinned`, `icon` (`views.ts:348-363`). |
| Count choice (`layout_opts.count`, ADR 248) | update_view | P | low | It sits inside `layout_opts`. A tool should name it (`count: off \| excluding \| including`). |
| **moveViewToGroup** | – | – | med | The one writer of a view's group once it is made ([DATA-66]); `updateView` never writes `sidebar_group_id` (`views.ts:192`). |
| moveView, sidebar group create/rename/delete/move | – | – | low | The person's arrangement. |
| resetView, restoreBuiltinViews | – | – | low | |
| pinTaskAsView | create_view with `under:` | P | low | |
| **loadSidebarGroups, sidebarOrder** | list_views | – | med | list_views gives only id and pinned ([AGENT-13]). |
| **viewCounts** (rest + someday split) | – | – | **med-high**: "how many in my Inbox?" |
| viewProblems / needs repair | – | – | med | run_view on a broken view should say why. |

#### Trash, undo, settings, the rest

| Area | Tool | Cov | Need | Recommendation |
|---|---|---|---|---|
| listTrash | – | – | med | add |
| restoreTask | – | – | **high**: the agent's own mistakes | add |
| purgeTask, emptyTrash | – | – | low | leave out: cannot be undone |
| Undo (per-device in-memory stack; `revert` works on any ChangeSet) | – | – | high | Decide in B-228's ADR (session undo). Every write tool should return a step id now. |
| Synced settings: week_start, workdays, time_format, morning_time, p_property, inherited:*, chip:* | – | – | read: med | Read-only context. The agent's quick entry and repeats already read week_start and workdays inside core. |
| Home time zone ([DATA-42]) | – | – | **high** | Not built. A prerequisite of [AGENT-15]. |
| Device-only settings: notifications, morning summary on/off, theme, text size, detailed timing, device label | – | – | none | Not the agent's. |
| Export / import | – | – | low | Leave out. The replica already holds everything; import is a file-level, destructive act. |
| Sync status / controls | – | – | low | Leave controls out. Report the replica's freshness in a context read ([AGENT-17]'s "read before trying again"). |
| Reminders | – | – | – | Nothing to call, but it matters. Each device plans reminders from synced rows: an open, non-Someday task with its own timed date in the next 7 days (`reminders.ts:309-345`). An agent that sets a time therefore schedules a notification on the owner's phone and Mac. A do time is planned in each device's zone; a due or deadline time is fixed in the agent's clock zone. Date-only tasks reach the morning summary through Today. Tool descriptions should say this. |
| Morning summary | run_view Today | F | | |
| Quick entry | – | – | **high** | See §4. |
| Filter helpers | query | P | med | `parseFilter` returns a message with line and column. Expose them, plus `formatFilter`'s canonical text, as an explain or dry run. Serve `FILTER_HELP` and `CREATING_HELP_*` as MCP resources, not tools. |

**Tally:** 13 operations fully or directly covered (createTask, updateTask, completeTasks, reopenTasks, moveTasks, deleteTasks, createView, updateView, deleteView, renameTag, changeTags, changeOption, setPropertyValue). 6 equivalently covered (moveAmongSiblings, indent, outdent, setViewGrouping, setViewPinned, setViewIcon). 34 not covered. On reads, the 5 read tools cover tasks, views (partly) and properties; tags, the Trash, sidebar groups, counts, settings and the home zone are not readable.

### 3. The tool spec against current code

- **Task columns** (`packages/storage/src/schema.ts:25-57`): parent_id, order_key, title, notes, status, completed_at, do_date, do_time, due_date, deadline, recurrence, created_by, updated_by, inbox, someday, created_at, deleted_at, purged_at, creation_undone, due_time, due_zone, due_at, deadline_time, deadline_zone, deadline_at, repeat_done, repeat_of, repeat_date, copy_of. Plus task_tag, task_prop and task_option rows.
  - Writable through create/update_task: title, notes, status (create only; update refuses done), the three dates, the three times, inbox, someday, parent (create; otherwise move_task), tags, props.
  - **Not writable:** `recurrence`/`repeat_done` (no repeat tool), zones (always the clock's), position on update (move_task). Everything else is derived or lifecycle, which is right.
- **Repeat rules:** not expressible in any tool. `createTask` accepts `repeat` (a `NewRepeat`, the typed phrase) and `setRepeat` takes a phrase. Phase 8 can expose the phrase, the same grammar as *Repeat…* and quick entry ([CMD-59]), and needn't expose the RRULE.
- **Times and zones:** `do_time`/`due_time`/`deadline_time` as `HH:MM` match `TIME_FIELDS`. They resolve in `ctx.clock`'s zone, which for the agent must be the home zone. That zone doesn't exist yet (headline 5).
- **`query.sql_where` over `tasks_v`:** still right. `tasks_v` is still the name (`tasks-view.ts:374-403`). [FILT-11] and [FILT-18] still apply, and `:now` ([FILT-19]) lets it compare `due_at`. The sql help's column list (`filter-help.ts:140`) omits the time, instant and repeat columns, though the check allows them.
- **`run_view` against what a view shows now:** a view has its grouping (`groupValue`, `groupCounts`; [VIEW-18], ADR 212), the times-first "At a set time" section (`timed`, `time`; [VIEW-20]), context rows dimmed with breadcrumbs, `shownBelow` per parent ([UI-10]), sort values, and a count split into rest and Someday (ADR 248, `ViewCount`).
  - `displayFilter` returns only `items` and `count`.
  - Lingering and held rows are UI only and should stay out.
  - A view that needs repair lists nothing (`listNeedsRepair`); the tool should return the reason (`viewProblems`).
  - Done copies are ordinary done tasks in the Logbook and come through.
- **`get_task` shape:** `DecodedTask` (`query.ts:373`) is the raw `tasks_v` row.
  - `recurrence` is raw JSON, not the phrase (`formatRepeat`).
  - Selects are option ids, not labels.
  - Effective vs own Inbox/Someday are `x` and `x__own`.
  - `updated_by` is the raw label.
  - A tool-facing shape (in core, beside `DecodedTask`) should give the repeat phrase, labels, own vs inherited, done-copy links, the parent's title, and times with their zone.
- **`complete_task`:** see headline 4. Also `only_this` vs `only-this`.
- **`create_view` and `list_views`** predate sidebar groups (ADR 218), view icons (ADR 228), counts (ADR 248) and grouping by property (ADR 212). [AGENT-13] knows only `pinned`.
- **`update_view`:** see the `Changed<>` point in §2.
- **[AGENT-06] and the reserved-label rule:** ADR 196 decision 2 is not reflected in `device.ts:11` or `updated-by.ts:7`, which still hard-code `hermes` and show it as "Hermes".

### 4. Quick entry as an agent input

- Parser: `parseQuickEntry(text, ctx: QuickEntryContext)` (`quick-entry.ts:146`; context `quick-scan.ts:67-77`: `properties`, `today`, `weekStart`, optional `literal` spans and `noRepeat`). It returns `{title, values, spans}`.
- To task fields: `quickTaskFields(values)` (`quick-entry.ts:154`) gives the dates, times, flags, tags, props and `repeat`. The app's path is `newTaskInputAt` (`typed-tasks.ts:136`), then `createTask` (`commands/task-entry.ts:66-73`).
- Previews: `previewNewTaskRepeat` and `previewNewTaskGroup` (`typed-tasks.ts:152,175`).
- Risk: "Call Mom about Friday" loses "Friday" to the do date. The app guards against this by showing spans as you type and by the `literal` ranges ([CMD-41]). The tool should:
  - take `text` as an alternative to fields,
  - accept optional `literal` ranges or a `dry_run`,
  - always return what it read: title, fields, repeat phrase.
- Edits: `editTaskInRow` takes the same parse for an existing task (`RowEdit` `row-edit.ts:13`; `clear` for removed tags and fields), under the same `Changed<>` caveat.

### 5. Candidate tool list for Phase 8

#### Reads (8)

| Tool | Status | What |
|---|---|---|
| `get_context` | **new** | Today and now in the home zone, the home time zone (or the [AGENT-15] refusal), week start, workdays, time format, morning time, the agent's label, the replica's last sync. Read-only settings. |
| `list_views` | change | Id, name, icon, built-in, pinned, sidebar section (group id and name) in sidebar order, filter as text (`formatFilter`), grouping, sort, count choice, counts `{rest, someday}`, needs-repair reason. This also covers listing sidebar groups. |
| `run_view(view_id, limit?, offset?)` | change | Through a new core read shared with the app (headline 3). Rows: depth, matched or dimmed, group, timed section, breadcrumb; `groupCounts`, `{rest, someday}`; tasks in `get_task`'s shape. |
| `query(filter_text \| filter_ast \| sql_where, mode?, limit?, explain?)` | change | Parse errors with line and column. `explain` returns the canonical text and the count without rows. |
| `get_task(id)` | change | The shape in §3. |
| `list_properties` | keep | Options with id and label, type, inherited, chip. |
| `list_tags` | **new** | `tagUsage`. |
| `list_trash` | **new** | `listTrash`. |

Optionally fold `list_properties`, `list_tags` and `list_trash` into one `list(kind)`. Serve the filter and quick-entry help as MCP resources.

#### Writes (13)

| Tool | Status | What |
|---|---|---|
| `create_task` | change | Either fields or `text` (a quick-entry line, returns what it read; `dry_run`). Add `view_id` (add rules), `group`, `position`, `repeat` phrase. Accept a select's option label as well as its id. |
| `update_task(ids…, patch)` | change | Many ids (`updateTasks`). `repeat: phrase \| null` (setRepeat / removeRepeat). Optionally `text`, an edit line (`editTaskInRow`). |
| `move_task` | keep | Allow ids (a block, ADR 081). |
| `move_to_view(ids, view_id, subtasks?)` | **new** | `moveToView`: the app's *Move to…*. |
| `complete_task(ids, subtasks?)` | change | Per-task outcome: done / advanced (next date, done-copy id) / series ended. Fix `only_this`. |
| `skip_occurrence(ids)` | **new** | `skipOccurrence`. |
| `delete_task` | keep | Allow ids. |
| `restore_task(id)` | **new** | `restoreTask`. |
| `create_view` / `update_view` / `delete_view` | change | Filter as text or AST; `group_by`, `sort`, `icon`, `count`, `pinned`, `group` (create; `moveViewToGroup` on update). |
| `rename_tag` | keep | |
| `delete_tag(tag, confirm?)` | **new** | Without `confirm`, writes nothing and returns how many tasks and views use the tag ([AGENT-14]'s pattern). |
| `update_property(key, options…)` | **new**, narrow | Add, relabel or reorder a select's options (`updateProperty`), so the agent can set a new value. |

That's 21 tools in all (8 + 13), up from 13.

#### Leave out on purpose (one line each)

- **purge_task / empty_trash:** can't be undone. The person empties the Trash.
- **Settings writes** (week start, workdays, time format, morning time, inherited, chips, P binding): the person's preferences, shared by every device.
- **Device-only settings** (notifications, morning summary on/off, theme, text size, device label, detailed timing): there's no device behind the agent.
- **Sync controls** (set up, pause, join, remove, add device) and **erase:** the replica's install is the owner's (ADR 196 d4).
- **Export / import:** the replica is the data; an import is a destructive, file-level act.
- **Sidebar group create/rename/delete/move, moveView, restoreBuiltinViews, resetView:** the person's arrangement. A view the agent makes is unpinned unless asked ([AGENT-13]).
- **createProperty, renamePropertyKey, changePropertyType, deleteProperty:** schema changes that break views or orphan values. Leave them to the app, or add them later behind a confirmation.
- **dropTasks, indent/outdent, moveAmongSiblings:** drawn-list gestures; `move_task` covers them.
- **Undo as a tool:** decide in B-228's ADR (session undo). Meanwhile every write returns a step id so that ADR can build on it.

#### Core work the agent needs first (rule 1: extend the owner)

- The home time zone setting and its command ([DATA-42]).
- A core "a view's list" read that both the app (`loading.ts:91-150`) and `run_view` call.
- A completion outcome on `completeTasks`' result, the same one the toast reads.
- A sanctioned `Changed<>` maker for an agent's patch, or `updateView` and `editTaskInRow` entries the agent can call.
- A task's tool-facing shape (repeat phrase, labels).
- The spec fixes: [AGENT-01] HTTP, [AGENT-06] `agent:` label, [AGENT-11] spelling, [AGENT-03]'s list.

---

## Phase 8 (the agent) documents: what is stale, contradictory or missing

Read-only audit of the Cinnabar repo at 299b05b0 (2026-12-05). No repo file was changed.
Paths are relative to `/Users/sagar/experiments/cinnabar`.

The documents and code checked: `docs/spec/agent-api.md`; ADRs 010, 027, 129, 136, 196 and 199; `docs/phases.md` Phase 8; `docs/product.md`; `docs/spec/sync-security.md`; `docs/spec/data-model.md`; `docs/backlog.md`; `docs/open-questions.md`; `docs/runbooks.md`; `packages/core/src/{app-info,device,updated-by,context}.ts`; `scripts/docs-gen/generators.ts`; and `apps/agent`, which holds only `.gitkeep`. They were checked against ADRs 200–249 and today's core.

**The main point.** ADR 196 (accepted 2026-11-04) says what it changes: [AGENT-01], [AGENT-06], [SYNC-13], [DATA-09]'s reserved labels, a new [AGENT-NN] for one replica per machine, `AGENT_DEVICE`, `device.ts` and `updated-by.ts` (ADR 196:24-27). None of those has been changed. So the spec and the code still describe ADR 010's single agent, "hermes", on stdio, under a `cinnabar-agent` user. The spec also predates Phase 6 (repeats, times, done copies) and ADR 216's Inbox and Someday rules. It does not mention the security questions the owner raised in B-222/B-223.

---

### 1. Stale statements

| # | Where | What it says | What it should say now |
|---|---|---|---|
| S1 | `docs/spec/agent-api.md:12` [AGENT-01] | "exposed over stdio (preferred) or localhost HTTP" | ADR 196 decision 3: one service per machine (systemd, launchd), reached by every client over MCP's HTTP transport on localhost. Stdio was explicitly not chosen (ADR 196:17). B-222 (backlog:31) adds that every connection authenticates with its token, the server listens on 127.0.0.1 only, and it refuses requests from web pages. |
| S2 | `agent-api.md:37` [AGENT-06] | `updated_by = "hermes"` / `created_by = "hermes"` | ADR 196 decision 2: each installation has its own label, chosen at install, stored with the reserved prefix `agent:` (`agent:Hermes`, `agent:Claude (Mac)`). |
| S3 | `agent-api.md:6,8` | "Agent API (Hermes)", "so the Hermes agent can fully manage tasks (ADR 010)", "on a VPS" | ADR 196: one program for any MCP client on the machine it runs on (Hermes on the VPS; Claude Code and the Claude desktop app on the Mac). |
| S4 | `agent-api.md:48` [AGENT-09] | Exit check: Hermes only, "against the VPS replica" | `docs/phases.md:83` and ADR 196:27 also require Claude Code on the Mac to run the same three tools. |
| S5 | `agent-api.md` (missing) | — | ADR 196:24 promises a new [AGENT-NN]: one replica per machine, run as a service, however many sessions. It doesn't exist. |
| S6 | `agent-api.md:45` [AGENT-15] | "the owner's [today], wherever the VPS is" | The agent can also run on the Mac (ADR 196). The sentence should name the agent's machine, not the VPS. |
| S7 | `agent-api.md:41` [AGENT-11] | Returns "every id it completed" | ADR 200 decision 26 (`docs/adr/200-*.md:48`) amends it: `complete_task` reads the step's `completions` (`done`/`advanced`/`copied`/`ended`/`inert`, with next date and skipped count). With *all* on a recurring parent, subtasks that stay open are among the ids (as copies). A completed series stays open with a new date. The spec text doesn't say any of this. |
| S8 | `agent-api.md:40` [AGENT-10] | "Until Phase 8 specifies it, `create_task` takes no repeat … (phase 8)" | It is now Phase 8. The repeat for `create_task`, and the `setRepeat`/`skipOccurrence`/`removeRepeat` tools ADR 200:207 and ADR 204:19,26 promise to the agent, need specifying. Core's `NEW_TASK_FIELDS` already takes `repeat` (`packages/core/src/operations/tasks.ts:61`), so today the refusal would live in the tool. |
| S9 | `docs/spec/sync-security.md:56` [SYNC-13] | One user, `cinnabar-agent`; "Its device label is `hermes`"; check "on the VPS" | ADR 196 decision 4: any installation's files. On the VPS that is user `cinnabar-agent`; on the Mac it is the owner's own account. The label is the installation's `agent:` label. |
| S10 | `docs/spec/data-model.md:55` [DATA-09] | "`repair` and `hermes` (the agent's) are reserved" | ADR 196 decision 2: the reserved prefix `agent:` (plus `repair`). |
| S11 | `data-model.md:40` | `created_by, updated_by` example `hermes` | `agent:Hermes` |
| S12 | `packages/core/src/app-info.ts:23-24` | `AGENT_DEVICE = 'hermes'` | ADR 196:25: "`AGENT_DEVICE` goes." |
| S13 | `packages/core/src/device.ts:10-11` | `RESERVED = [AGENT_DEVICE, REPAIR_DEVICE]` (exact match, case-folded) | A prefix check for `agent:`. Today a person can name a device `agent:Hermes`. |
| S14 | `packages/core/src/updated-by.ts:4-7` | Maps `'hermes'` to "updated by Hermes" | Show any `agent:` label "as an agent's change" (ADR 196:16). The wording is undecided. |
| S15 | `packages/core/src/context.ts:24` | "e.g. `Mac`, `hermes`" | `agent:Hermes` |
| S16 | `docs/spec/ui.md:25` [UI-05] | Footer example "updated by Hermes" | It stays valid only if the agent-label wording keeps this form. It needs deciding with S14. |
| S17 | `docs/spec/filters.md:161` [INV-16]; `packages/core/src/seed/fixture.ts:113,129`; tests `tasks.test.ts:149-153`, `updated-by.test.ts:7,12`, `views.test.ts:342,471`, `device.test.ts:76-84`, `invert.test.ts:201`; signature `literal-device-label` (`scripts/arch/signatures.ts:636,640`) | All hard-code `hermes` | All of these are in the sweep when the label changes (CLAUDE.md rule 3). |
| S18 | `docs/phases.md:18` | `apps/agent` "MCP server for Hermes" | "for any MCP client on its machine". |
| S19 | `docs/phases.md:82` | "systemd unit" | Also launchd on the Mac (ADR 196 decision 3). |
| S20 | `docs/phases.md:82` | "built beside the owner's Phase 5 week, deployed and joined to the real account only after it" | The week ended long ago (Phase 6's exit merged it, `phases.md:72`). Decide what "throwaway accounts first" means now (see Q-ROLLOUT). |
| S21 | `docs/phases.md:82` | "times of day, fixed due and deadline times and `now` (ADR 035's other decisions) come later" | They were built in Phase 6 (ADR 200, [DATA-45]–[DATA-50], [FILT-23]). Only the home time zone ([DATA-42]) remains. |
| S22 | `docs/product.md:17` (rollout order) | "2. The Linux VPS: relay and the Hermes agent service", listed before the iPhone | The iPhone shipped first (ADR 136/199/207). The agent is Phase 8 and also runs on the Mac. |
| S23 | `docs/adr/027-*.md:8,20,24` | "the agent is Phase 4 work"; "After Phase 4 ships"; "Revisit if … before the agent ships (Phase 6, ADR 136)" | Phase 8 (ADR 199). The *Revisit if* line is still in force, so its phase matters. Decision 13's "agent system user on the VPS" is now one case of ADR 196 decision 4. |
| S24 | `docs/adr/010-*.md:14,18` | "Hermes runs as a full replica on the VPS … holds the owner's keys"; "a dedicated system user" | Amended by ADR 196 (status line says so). The body still reads as the single-agent design. This is acceptable for an ADR, but the spec must not follow it. |
| S25 | `docs/open-questions.md:156` (OQ-18) | "the Hermes agent (Phase 6, ADR 136)" | Phase 8 (ADR 199). The status line at :154 already says so. |
| S26 | `docs/open-questions.md:135` (OQ-15, resolved) | Agent's `create_task` skips the Inbox for "a do date, a tag or an unflagged parent" | [AGENT-10] and ADR 216: a do date, tags or Someday, unless `inbox: true`; a parent → inherit. The resolved OQ is now contradicted (see C9). |
| S27 | `packages/core/src/reminders.ts:2` | "the Mac's scheduler, a later phone and the agent plan alike" | The agent has no notifier and no spec says it plans reminders. Drop the agent, or specify it (Q-REMIND). |
| S28 | `docs/adr/016-*.md:21` | "a small push sender inside the agent service" (for iPhone reminders) | Superseded by the native iOS app (ADR 207) and the proposed relay pushes (ADR 213/214). |
| S29 | `docs/adr/247-*.md:30` | "the owner's own accounts (his and his family's, and Hermes, ADR 010)" | An agent is a device of the owner's account (same owner id), not an account. Correct wording: "the owner's and his family's accounts (with every device of them, the agent's included)". |
| S30 | `docs/adr/228-*.md:33` | "the agent has no view writes yet" (`VIEW_ICONS` kept in ui) | `create_view`/`update_view` are agent tools ([AGENT-13]). If the agent may set an icon, `VIEW_ICONS` moves to core (the ADR says so). It must be decided. |
| S31 | `docs/runbooks.md` | No Hermes or Mac agent install notes | ADR 196 decision 5 puts the owner's installs here (none yet, so this is a to-do, not an error). `runbooks.md:9` and ADR 135:9,14 record that Hermes runs as user `hermes` with its own tunnel `hermes-webui`, and that user `dev` runs remote Claude sessions on the same VPS. That matters for Q-SEC. |
| S32 | `scripts/docs-gen/generators.ts:34-39` | `agent-tools.md` has `source` and `arrives` but no `generate` | Once `apps/agent/src/tools.ts` exists, `render` throws ("exists but docs-gen has no generator", :50). The generator is Phase 8 work, and the `tools.ts` path is fixed here. |

Still true: [AGENT-02] (`cinnabar`, `MCP_SERVER_NAME`); `AGENT_SYSTEM_USER = 'cinnabar-agent'` as the Linux case; every core operation the tool table names exists (`createTask`, `updateTask`, `changeTags`, `changeOption`, `reopenTasks`, `moveTasks`, `completeTasks`, `deleteTasks`, `createView`, `updateView`, `deleteView`, `renameTag` in `packages/core/src/operations/`); `refuseUnknownFields` ([AGENT-10]/[AGENT-12], `operations/tasks.ts:74-96`); the Node replica (`packages/storage/src/evolu/node.ts`, `docs/owners.md:86`). B-141's paths are still right (`apps/app/src/changes.ts`, `runner.ts`).

---

### 2. Contradictions between the documents

- **C1. Transport.** [AGENT-01] (`agent-api.md:12`, "stdio preferred") contradicts ADR 196 decision 3 (HTTP service, stdio rejected) and `phases.md:82` ("a service per machine reached over localhost HTTP").
- **C2. Reach beyond the machine.** ADR 196 decision 1 says no client reaches the agent from another machine (`196:15`, and "Revisit if: a client must reach an agent from another machine"). B-222's shape (backlog:31) lets a self-hoster put a public tunnel or gateway in front of the localhost port, documented in the README. That needs ADR 196 amended, which B-222 says ("A proposed ADR amending ADR 196 and [AGENT-01]"). It hasn't been written.
- **C3. Label per installation or per connection.** ADR 196 decision 2 gives each installation, a device, its own label. B-223 (backlog:30) gives each connection its own label (`agent:Hermes`, `agent:Claude`) through its token, so one replica signs with several labels. Core allows that (`ctx.device` is per context), but "each installation is its own device, with its own label" no longer holds. One rule is needed.
- **C4. The audit log and "never logs decrypted data".** [SYNC-09] (`sync-security.md:38`) says the agent never logs decrypted task data, and the audit log records "tool names, arguments and resulting ids only". [AGENT-07] (`agent-api.md:38`) says the log has "its arguments". Arguments *are* decrypted task data: a `create_task` title, notes, a `query` filter text, a `rename_tag` name. The same conflict exists with ADR 232 decision 7's "no user text in the log" principle for diagnostics.
- **C5. The audit log as the base for undo.** B-228 (backlog:23) builds "revert everything this agent did in that session" on the audit log and §4 rule 9's revert: only rows that still hold what the agent wrote. Rule 9 needs the before and after values (`ChangeSet`, `packages/core/src/commands/undoable.ts`). A log of ids only (SYNC-09) can't provide them. A log that keeps them holds decrypted data in the clear.
- **C6. The tool list, and code that expects more tools.** [AGENT-03] says "exactly the tools in the table". The table has no property, setting, repeat, sidebar-group or Trash tools. Core's comments expect agent callers of property and setting operations: `operations/properties.test.ts:1` ("what the agent and Settings → Properties both call"), `operations/settings.ts:36,51,58,70,79` ("the agent … send any text"), `operations/tags.test.ts:1`. ADR 200:207 and ADR 204:19 promise repeat tools.
- **C7. Exit criteria.** [AGENT-09] (Hermes only) differs from `phases.md:83` (Hermes and Claude Code).
- **C8. Separate users or the same user.** [SYNC-13] (one dedicated user) contradicts ADR 196 decision 4 (the owner's own account on the Mac). [SYNC-21] keeps the native apps' phrase in the Keychain (ADR 207 decision 3), but ADR 196 decision 4 keeps the agent's in a plain 0600 file. On the Mac that file sits in the same account that runs Claude Code, the MCP client, which can read it.
- **C9. When `create_task` skips the Inbox.** OQ-15 (`open-questions.md:135`: "an unflagged parent") contradicts [AGENT-10] and ADR 216 (do date, tags, Someday; `inbox: true` wins; a parent → inherit).
- **C10. Who is limited, under a shared user.** B-223's per-connection limits assume the client can reach data only through the tools. Under ADR 196 decision 4 on the Mac, the client runs as the same user that owns the phrase file and the unencrypted database (0700 owner = the owner). Limits then bind only well-behaved clients, not a client that reads the files.
- **C11. Home time zone.** [DATA-42] is marked phase 8 (`data-model.md:147`) and isn't built: no `home_time_zone` anywhere in `packages/` or `apps/`, no `settings.setHomeTimeZone`. ADR 200 decision 17 deferred it "until the agent", which is consistent. But [DATA-42] says it is written "when a device creates an account". Every account that exists today, the owner's included, predates that, so the agent refuses "today" until the person sets it ([AGENT-15]). The Phase 8 plan doesn't list setting it as a step.
- **C12. Undo is per device.** §4 rule 9 (`architecture.md:53`) says undo reverts rows "signed by this device", from that device's own stack. [CMD-16]'s step stack is the app's. Nothing lets a person undo an agent's change from the app. ADR 196 implies the owner can tell which agent changed what, but nothing lets them act on it beyond editing by hand.

---

### 3. Questions a Phase 8 design must settle

**What the person sees and does**
- Q-SEE. What the person sees when an agent changes things. Today the only sign is the footer's "updated by …" ([UI-05]), on task rows only. Views, properties, settings, sidebar groups and tags (`task_tag`) carry no `updated_by` ([DATA-09]: "no other table has the column"). An agent's `rename_tag`, `create_view` or `update_view` is therefore unattributed. Options: an activity list per agent, a toast "Hermes changed 12 tasks", a filter field. Can a person filter "made by any agent"? `created_by = agent:Hermes` names one label; the filter language needs a prefix or an `agent` predicate.
- Q-UNDO (B-228). What a "session" is: an MCP session id, a token, a time window. Where the before values live (C5). What the revert UI is: a command in the app, an agent tool, or both. How it treats rows changed since by people (§4 rule 9's skip) and done copies ([DATA-57]), whose ids are deterministic and which a revert of a completion must delete. Also whether the agent's own `create_task`/`complete_task` get an "undo last call" tool.
- Q-LIMITS (B-223). Where limits are kept (local to the service, never synced?), their default (read-only?), how the owner changes them (a CLI, a file, the app's Settings?), and how they are shown. The audit log records refusals. C10 decides whether limits are a security boundary or a courtesy.
- Q-LINKS (B-227). The task address scheme (`cinnabar://task/<id>` on macOS and iOS, a web route). It must open through ADR 239's one way of opening a task from outside the list (`openPicked`: placed as a jump, Today tried first) and handle a done, deleted or repeating task as reminders do ([UI-110]). Also a built-in link field versus a `url` property ([PROP-25]), and agent tools to find a task by link.
- Q-IPHONE (B-222). Whether the Claude app reaches the VPS agent through a gateway (C2). The owner's plan and custom connectors.

**Security of a localhost HTTP MCP server (Q-SEC)**
- Who may call it. On the VPS, every local user can reach a 127.0.0.1 port: `dev`, which runs remote Claude sessions on other projects (ADR 135:9), `hermes`, and the relay and tunnel users. A token per connection (B-222) is the minimum. The questions:
  - Where each client's token is stored (a Claude Code `.mcp.json` or settings file in plain text).
  - How a token is issued and revoked.
  - Whether a Unix socket with file permissions would be the better gate where clients support it.
  - DNS rebinding and browser `fetch` to localhost: check `Host` and `Origin`, refuse any `Origin` (B-222 says "refuses requests from web pages"; it needs to be a spec ID).
- Whether tool answers (task text) may pass to the client's model provider. This is inherent to the design, but the README should say so (ADR 196 decision 4 says it only for the copy on disk).

**Joining and removing the agent's replica (Q-JOIN)**
- How the phrase reaches the installation: pasted into an install command, a file written by hand, or *Add a device*'s code ([UI-23], ADR 171)?
- The relay's address is device local state ([SYNC-19]): how the agent gets it.
- How the agent's device label is chosen, and stored in its local state ([DATA-13]).
- First sync of a large account (10,000 tasks) before the tools answer: the tools must say "not yet synced" rather than answer from a partial replica ([AGENT-11]'s "the open subtasks the agent's replica has at that moment").
- Removal. Cinnabar has no device list and no revocation, and a recovery phrase can't be rotated. Removing an agent means deleting its files. A phrase that leaked is revoked only by moving to a new account: erase ([CMD-53]) plus joining every device again. The install text should say so. Is a "forget this agent" step needed: stop the service, delete the database, phrase and audit log, revoke the tokens?
- Reinstall. ADR 209/234 make a reinstalled native app start a fresh account and a restored backup a second device under its own session id. What does a reinstalled agent with its phrase file intact do (join again, a new Evolu replica)? And an agent's database restored from a VPS backup?

**Versions (Q-VERSION; ADR 235, ADR 240, ADR 153)**
- The agent is a separate program installed from a checkout and updated by hand, so it will lag or lead the person's apps. Questions:
  - Does it carry `APP_VERSION` and a build line, as About does ([UI-117]), report it in its MCP server info, and log it?
  - ADR 240 decision 4 (a new stored form waits for a native release that reads it): does it apply to the agent as to the web app? An agent built from `main` between releases can write forms the iPhone can't read yet. The rule could be "the agent runs a released version", or "the web gate".
  - An older agent reading newer forms gets §4 rule 3's tolerant readers, but then:
    - A view whose filter uses words it doesn't parse (ADR 221 calendar periods, ADR 227) "needs repair" for the agent, so `run_view` refuses.
    - Worse, `update_view` writes approved whole values (layout options, sort, grouping, chips, drop rules: §4 rule 2) from the old version's reading, which can drop keys a newer app wrote, such as ADR 248's `layout_opts.count: 'excluding'`. Is a version gate needed: refuse writes to a view this version can't read whole?
  - Repairs: an older agent runs `maintenance()` (B-141) and could "repair" something a newer version considers valid.
  - Evolu protocol: [SYNC-23] and `deploy:relay` check the web build against the relay, not the agent. An upgrade of the relay's Evolu can strand the agent.

**The relay with an agent device (Q-RELAY; [SYNC-20], ADR 247)**
- No allow-list change is needed: the agent syncs under the account's owner id. Say so in [SYNC-13] or the README, and fix ADR 247:30's wording.
- Its always-on connection counts against ADR 247's proposed connection cap (30 upgrades a minute per owner) and storage quota (25 MB proposed). An agent making many small writes grows the account's relay bytes faster. Measure an agent's write volume before choosing A and B. The owner is exempt, other people running agents on the free relay are not.

**Reminders and the morning summary (Q-REMIND)**
- Agent writes reach devices by sync. Each device plans again after a change ([UI-108]), but the iPhone is woken only by background refresh (ADR 208), or by pushes if ADR 213 is accepted. ADR 213's "push on any write" would fire on agent activity, coalesced to one per 15 minutes. So a task the agent makes at 03:00 with a do time, or due today, may be missing from the iPhone's 09:00 summary (ADR 225 plans the summary in advance from Today's filter). Is that acceptable, and is it said anywhere?
- Does the agent itself ever remind, for example Hermes sending a morning brief? `reminders.ts:2` implies it plans; no spec says so.
- Times the agent sets: [AGENT-10] sets a time "in the clock's zone", which for the agent is the home zone. [AGENT-15] covers only "today". A fixed due time also needs a zone (`due_zone`, [DATA-46]). With no home zone set, should `create_task` with `due_time` be refused too?

**The audit log (Q-AUDIT)**
- Where it lives: the data directory (0700, beside the database) or the journal? How long it is kept and whether it rotates (an always-on service grows it forever)? What it holds (C4/C5)? Who reads it: only the owner on the machine, or surfaced in the app via an agent tool or a synced row? And whether removing the agent deletes it.
- Does it follow ADR 232 decision 7's "no user text" so it can be shared with support?

**The home time zone (Q-TZ)**
- [DATA-42] and ADR 128 decisions 5–6 aren't built: the setting, Settings → General's picker, the palette command, and the written-at-account-creation rule. Which unit builds it, and does it ship in a native release before the agent (ADR 240 decision 4: a new setting row older apps ignore, which is probably safe but should be checked)?
- The owner's account has no row (made before it), so the person must set it before the agent works. Where is the person prompted: the agent's error, or the app?
- Which zone governs the agent's `setRepeat`'s "today" (DATA-54: "else this device's", for the agent the home zone)?

**Rollout (Q-ROLLOUT)**
- ADR 196 decision 6 (throwaway accounts until the owner's week ends) no longer has a week to wait for. What gate admits the agent to the real account: a soak on a throwaway account, a chaos test with the agent as a replica, an export taken first?
- ADR 196's status says "implementation not started until the owner says so", and the spec still predates it. Should the spec catch-up (S1–S17) be the first Phase 8 unit, before or with the first ADR that settles B-222/223/227/228?

---

### 4. Things built since, which the agent design must account for

- **Repeating tasks and done copies** (ADR 200, 204, 210):
  - Completing a series advances it, so it stays open, and writes a done copy with a deterministic id ([DATA-17], [DATA-56], [DATA-57]). `complete_task`'s answer must word the outcome; core's toast words exist ([DATA-58], `undoable.ts`).
  - Copies appear in `query` and `run_view` (Logbook) with `repeat_of`/`copy_of`. Questions: whether `get_task` names a copy's series, whether `update_task status: "open"` on a copy reopens its series' occurrence (`reopenedSeries`, `operations/tasks.ts:145`), and what `delete_task` on a series reports (`repeating` count, `tasks.ts:257-271`).
  - Repeat phrases depend on the synced Workdays setting (ADR 210).
  - A task created done is not a completion ([DATA-58]: "the agent, quick entry"). `create_task` with `status: done` is therefore allowed, since `status` is in `CHECKED_TASK_FIELDS` for creation, but [AGENT-10] doesn't say so.
- **Inbox and Someday rules** (ADR 216, [DATA-63], [VIEW-12]):
  - A decision (do date, tag, Someday, a move onto a view) clears the Inbox for good. A do date and Someday exclude each other (ADR 216 decision 3). "What a view asks for" is decided by one check.
  - An `update_task` that sets a do date can therefore also change `inbox` and `someday`. The tool's answer should report every change the step made, in core's one describer (`describeChange`, ADR 229), or the agent will believe only its patch applied.
  - `create_task`'s `viewId` (`NEW_TASK_FIELDS`) applies a view's add rules ([DROP-01]) and the ADR 216 amendment's check. The tool table doesn't expose `viewId`.
- **Times of day** (ADR 200; [DATA-45]–[DATA-50], [FILT-23]): `now`, hours, fixed zones and instants. [AGENT-10] already names `do_time`/`due_time`/`deadline_time`. The agent's zone rules (Q-TZ) must cover fixed times. Time-first sort in manual views (ADR 203: "the agent, which has no list, works in the stored order").
- **Sidebar groups and view details** (ADR 218, [DATA-66]; ADR 228 icons; ADR 248 counts; ADR 212 grouping by a choice; ADR 245 the flat Logbook):
  - `createView` takes `sidebar_group_id`, `icon`, `layout_opts.count` (`packages/core/src/views.ts:348-363`). [AGENT-13]'s "pinned, default no" now also needs a group, which changes ⌘ numbers on every device.
  - The agent needs group and order read tools to say where it put a view. `moveViewToGroup` is the one writer of a view's group.
- **Views written through `Changed<ViewPatch>`** (§4 rule 1): `updateView` takes `Changed<ViewPatch>` (`operations/views.ts:146`), a branded type only `changedFields`/`rowEditOf` make, which live in ui (B-19, backlog:133). The agent's `update_view` needs B-19 done, and B-142's rules-as-words (backlog:80).
- **The queue and repairs** (B-141, backlog:79): the serial queue (`apps/app/src/runner.ts`) and the repair schedule (`apps/app/src/changes.ts`) are still in the app. The agent's replica must run `maintenance()` after each change it hears and serialise tool calls. This is a precondition listed "at Phase 8's start". The agent shows no repair toast and only logs repairs (ADR 087:21). Diagnostics' "Repaired: <kind>" lines (ADR 243 decision 12) suggest an equivalent agent log line.
- **Completions have one writer** (ADR 200 decision 26, [DATA-58]): a step that wrote a column the writer writes is refused, naming the task. Agent tools that combine writes in one step (an update plus a complete) must not, and must relay that refusal.
- **The click guard and nothing moving under the pointer are UI-only** (ADR 241, ADR 242). Agent writes count as "another device's change": each opens the guard's window and moves rows under the person's pointer. An agent making bursts of writes while the person works could make clicks be ignored (if the guard stays on, B-238) or rows jump. Should the agent pace or batch writes into one step?
- **Diagnostics** (ADR 232, 243): a per-device log with "no user text", its error and sync lines, and the account size line. The agent needs its own equivalent for support (sync status, last sync, version, repairs), kept apart from the audit log and following the same privacy rule. Help → Diagnostics on the person's devices won't show anything about the agent.
- **Morning summary from Today's own filter** (ADR 225): the agent's `run_view` on Today's id gives the same list the summary uses, which is good for an agent's morning brief. But a person's Today narrowed to `#work` changes what the agent sees too.
- **Recovery phrase and device lifecycle** (ADR 207 decision 3 Keychain; ADR 209 reinstall starts fresh; ADR 211 storage cleared; ADR 234 backup restore is a second device): the agent's plain-file phrase is weaker than the native apps' and its reinstall behaviour is unspecified (Q-JOIN).
- **Versions** (ADR 235 `APP_VERSION`, build line; ADR 240 cadence and the stored-form rule; ADR 219 the Mac app updates itself; ADR 153 one Evolu protocol): see Q-VERSION. ADR 235's licence list leaves out storage's Node-only adapters (`@evolu/nodejs`, `better-sqlite3`). The agent's own distribution needs its notices.
- **The relay's owner gate and the free relay** ([SYNC-20], ADR 135, proposed ADR 247): see Q-RELAY.
- **The open-source rule** (CLAUDE.md fixed points; ADR 196 decision 5): `apps/agent`'s README uses placeholders. The owner's `hermes` user, tunnels and labels go only in `docs/runbooks.md`.
- **Spec status**: `docs/status.json` is still `{"phase": 7}` (`docs/progress.md:12`: it stays until the owner starts Phase 8). AGENT IDs already have core tests for [AGENT-04], [AGENT-10]–[AGENT-12] and [AGENT-16] (`operations/tasks.test.ts`, `live-tasks.test.ts`, `tests/sync/options.test.ts:47`).

---

## MCP in late 2026: research for Cinnabar's Phase 8 agent service

Researched 2026-12-05 for the design of `apps/agent` (ADR 196, `docs/spec/agent-api.md`, backlog B-222, B-223). Every claim has a URL. **(uncertain)** marks a claim from a third-party source only, or one where sources conflict.

### 0. What matters most for the design (summary)

1. **The spec changed shape in 2026.** The current revision is **2026-07-28**. It removes protocol sessions (`Mcp-Session-Id`), the `initialize` handshake, the GET stream and SSE resumability. Every request carries its version and client capabilities in `_meta`, and there is a new mandatory `server/discover`. Server-to-client requests (elicitation, sampling, roots) are replaced by "multi round-trip requests" (`input_required` results that the client answers by retrying). Sampling, Roots and Logging are deprecated, and so is Dynamic Client Registration (in favour of Client ID Metadata Documents). This suits a single long-lived service with one replica: there is no per-connection state to keep, and the caller's identity comes from each request's credentials. [changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
2. **Serve both eras.** Claude Code negotiates 2026-07-28. claude.ai connectors document only the 2025 authorization revisions, and most other clients (Hermes included) are unconfirmed. TypeScript SDK v2 (`@modelcontextprotocol/server` 2.4.0) serves both from one factory with `createMcpHandler(factory)`, which by default answers 2025-era traffic statelessly. [SDK migration doc](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/migration/support-2026-07-28.md), [client table (uncertain)](https://mcpstepbystep.com/learn/mcp-client-support/)
3. **ADR 196 needs a correction about the Claude desktop app.** Its chat side cannot point at a localhost HTTP URL:
   - Its local servers (`claude_desktop_config.json`, or `.mcpb` desktop extensions) run over **stdio**.
   - Its "custom connectors" are called **from Anthropic's cloud**, so they cannot reach 127.0.0.1.
   - What works: a small stdio-to-localhost proxy, packaged as an `.mcpb` that holds the token in the OS keychain. Anthropic's docs name "secure proxies to internal MCP servers" as a common MCPB use. `npx mcp-remote http://127.0.0.1:PORT/mcp --allow-http` also works.
   - The desktop app's **Code** tab runs Claude Code, which takes HTTP directly.
   - Sources: [MCPB docs](https://claude.com/docs/connectors/building/mcpb.md), [custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), [mcp-remote pattern (third-party)](https://startdebugging.net/2026/05/fix-http-mcp-server-url-wont-connect-in-claude-desktop/)
4. **B-222 is feasible without building OAuth.** Claude custom connectors accept a **static credential in a request header** (Authorization, x-api-key or x-auth-token; up to four headers) on Free, Pro, Max, Ultra, Team and Enterprise plans. The iPhone app uses connectors already added on web or desktop. The server must be public HTTPS on port 443, and calls come from Anthropic's cloud. That matches B-222's "a token per connection, the agent trusting the token alone". OAuth (CIMD/DCR) is still an option, for example through Cloudflare Access "Managed OAuth". [auth for connectors](https://claude.com/docs/connectors/building/authentication.md), [add unlisted](https://claude.com/docs/connectors/custom/add-unlisted.md)
5. **Limits per connection (B-223) fit the spec.** In 2026-07-28, `tools/list` "MUST NOT vary per-connection" but "MAY vary by the authorization presented on the request". So a read-only token can simply not be shown the write tools. [tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools)
6. **Keep "error with how to call again" as the baseline for choices** ([AGENT-11], [AGENT-14]). Elicitation works in Claude Code (form and URL) and in Hermes (form only). claude.ai is unconfirmed, and the protocol moved elicitation to the retry pattern anyway. Use annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`). Claude Code adds `_meta["anthropic/requiresUserInteraction"]` to force a prompt on every call (a candidate for `delete_task`).

---

### 1. Specification versions and transports

#### Versions
- **Revisions:** 2024-11-05 → 2025-03-26 (Streamable HTTP introduced) → 2025-06-18 → 2025-11-25 → **2026-07-28 (current)**. [2026-07-28 changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog), [2025-11-25 changelog](https://modelcontextprotocol.io/specification/2025-11-25/changelog)
- **Nothing newer than 2026-07-28 was found** as of 2026-12-05. A deprecation policy now promises at least 12 months between a feature's deprecation and its removal. [feature lifecycle](https://modelcontextprotocol.io/community/feature-lifecycle.md)

#### 2025-06-18
From memory, consistent with the 2025-11-25 changelog's baseline; the 2025-06-18 changelog itself was not fetched (uncertain):
- Structured tool output (`outputSchema`, `structuredContent`)
- Elicitation (form)
- Resource links in tool results
- The `MCP-Protocol-Version` header
- Batching removed
- OAuth: the server is a resource server with Protected Resource Metadata (RFC 9728), and clients must send RFC 8707 resource indicators

Source: [changelog index](https://modelcontextprotocol.io/specification/2025-06-18/changelog)

#### 2025-11-25
[changelog](https://modelcontextprotocol.io/specification/2025-11-25/changelog)
- **Authorization:**
  - OIDC discovery
  - Incremental scope consent via `WWW-Authenticate`
  - **Client ID Metadata Documents (CIMD)** become the recommended client registration
- **Tools and features:**
  - Icons
  - Tool-name guidance
  - **URL-mode elicitation**
  - Sampling with tools
  - Experimental **tasks**
- **Errors and transport:**
  - Input validation errors returned as tool execution errors (`isError`), not protocol errors
  - **HTTP 403 for an invalid Origin**
  - SSE polling

#### 2026-07-28
[changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog)

**The protocol is now stateless:**
- **No sessions.** The `Mcp-Session-Id` header and DELETE are gone. State that spans calls uses explicit handles passed as tool arguments (SEP-2567).
- **No initialize handshake.** Each request carries `_meta` with `io.modelcontextprotocol/protocolVersion`, `clientCapabilities` and (SHOULD) `clientInfo`. Servers **MUST** implement `server/discover` (SEP-2575).
- **New HTTP headers.** `Mcp-Method` and `Mcp-Name` are required on POSTs. Servers must reject a mismatch between header and body with 400 and `HeaderMismatch` (-32020). Tool parameters may be mirrored into headers with `x-mcp-header`.

**Server-to-client traffic:**
- **The GET stream and `resources/subscribe` are replaced** by a single `subscriptions/listen` POST stream for list-changed notifications and resource updates.
- **Multi Round-Trip Requests (MRTR).** A server returns `resultType: "input_required"` with `inputRequests` (an elicitation, a sampling request or roots). The client retries with `inputResponses` and `requestState`. Every result has a `resultType` field (SEP-2322).
- **Removed:** `ping`, `logging/setLevel`, and SSE resumability (`Last-Event-ID`). A broken stream loses the in-flight request, and the client re-issues it.
- **Tasks** move to an extension (`io.modelcontextprotocol/tasks`).

**Deprecated:**
- **Roots, Sampling and Logging** (SEP-2577)
- **HTTP+SSE** (the 2024-11-05 transport), formally reclassified as Deprecated (SEP-2596)
- **Dynamic Client Registration**, in favour of CIMD (PR #2858)

**Caching and ordering:**
- `ttlMs` and `cacheScope` are required on list and read results.
- Servers SHOULD list tools in a deterministic order (this helps prompt caching).

#### Transports
- **stdio:** still a standard transport. The client spawns the server, and only that client can talk to it. [transports](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports)
- **Streamable HTTP:** one endpoint that takes POSTs. Each request gets a JSON reply or a per-request SSE stream.
  - **Cancellation:** closing the stream cancels the request; there is no `notifications/cancelled` over HTTP.
  - **Proxies:** servers SHOULD send `X-Accel-Buffering: no` on SSE.
  - **Older clients:** a 2026-only server receiving 2025-era traffic answers GET or DELETE with 405 and ignores `Mcp-Session-Id`.
  - Source: [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)
- **SSE (HTTP+SSE, 2024-11-05):** deprecated, with removal possible in a future revision. Claude Code tries HTTP first and falls back to SSE. [Claude Code MCP](https://code.claude.com/docs/en/mcp)

#### Session handling: implications for Cinnabar
- **Per-device state:** ADR 196 decision 3 (one service per machine, many sessions) fits stateless MCP. The label and limits come from the token on each request, never from a session.
- **Writes that need a choice:** [AGENT-11] and [AGENT-14] already avoid state: the call writes nothing and returns how to call again. This is the spec's recommended shape for stateful tools ("explicit handles", errors that let the model recover). [tools: Stateful Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools)
- **Retries:** because a broken SSE stream loses the request and clients re-issue it, write tools should tolerate a repeat (see §6, idempotency).

---

### 2. Authorization and local security

#### MCP authorization (HTTP transports)
[authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
- **Optional.** Authorization is OPTIONAL. HTTP implementations SHOULD conform to the authorization spec, and stdio implementations SHOULD NOT (they take credentials from the environment).
- **Based on OAuth 2.1.** The MCP server is a resource server.
  - It **MUST** serve Protected Resource Metadata (RFC 9728).
  - It answers 401 with `WWW-Authenticate: Bearer resource_metadata=…`.
  - Clients use PKCE and **MUST** send `resource` (RFC 8707).
  - Servers **MUST** validate that a token's audience is themselves, and **MUST NOT** accept or pass through other tokens.
  - Tokens are never sent in the query string.
- **Client registration order:** CIMD (SHOULD), then a pre-registered client, then DCR (MAY, deprecated in 2026-07-28). [client registration](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration.md)
- **New in 2026-07-28:**
  - The `iss` check (RFC 9207, a defence against mix-up attacks)
  - `application_type` in DCR
  - Credentials keyed by issuer
- **Scopes:** least privilege, with step-up via 403 `insufficient_scope`. [authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)

#### Claude's OAuth client (for B-222's OAuth option)
[auth for connectors](https://claude.com/docs/connectors/building/authentication.md)
- **Spec revisions:** follows the 2025-03-26, 2025-06-18 and 2025-11-25 authorization revisions; 2026-07-28 is not listed. [build overview](https://claude.com/docs/connectors/building/index.md)
- **Registration:** DCR by default. CIMD only when the authorization server metadata advertises `client_id_metadata_document_supported: true` and `none` in `token_endpoint_auth_methods_supported`.
- **Callback URLs:**
  - Hosted surfaces (web, desktop, mobile, Cowork): `https://claude.ai/api/mcp/auth_callback`
  - Claude Code: a loopback redirect on any port, for both `localhost` and `127.0.0.1`
- **Sign-in requires a `401`.** Claude ignores `WWW-Authenticate` on a 200. Refresh tokens should rotate.
- **Static credential (`static_headers`):** available on all plans for custom connectors.
  - Standard header names (`authorization`, `x-api-key`, `x-auth-token`) work without approval; any other name needs Anthropic's approval.
  - Up to four headers. Values are sent exactly as entered (include `Bearer `).
  - On Team and Enterprise, everyone shares the one value.
  - Source: [add unlisted](https://claude.com/docs/connectors/custom/add-unlisted.md)

#### What a localhost server should do
- **Spec MUSTs for Streamable HTTP:**
  - Validate `Origin` on every request, and answer **403** when it is present and invalid.
  - SHOULD bind to **127.0.0.1**, not 0.0.0.0.
  - SHOULD authenticate every connection.
  - Without these, "attackers could use DNS rebinding to interact with local MCP servers from remote websites." [Streamable HTTP: Security](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)
- **Security best practices for local servers:** use stdio, or if using HTTP, "require an authorization token" or use unix domain sockets or IPC with restricted access. [security best practices](https://modelcontextprotocol.io/specification/2026-07-28/basic/security_best_practices)
  - Unix sockets: Claude Code and Hermes take URLs, not sockets, so a token on 127.0.0.1 is the practical choice. Hermes supports `headers` with a bearer from `~/.hermes/.env`, and mTLS. [Hermes MCP](https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp)
- **SDK helpers (TypeScript v2):**
  - `@modelcontextprotocol/server` exports `hostHeaderValidationResponse`, `originValidationResponse`, `localhostAllowedHostnames()` and `localhostAllowedOrigins()`. `createMcpHandler` is "deliberately validation-free", so put them in front of it.
  - `@modelcontextprotocol/express` 2.0.2 offers `createMcpExpressApp()` (default host 127.0.0.1 with DNS-rebinding protection), `hostHeaderValidation([...])`, `localhostHostValidation()`, `requireBearerAuth({verifier})` and `mcpAuthMetadataRouter`.
  - Sources: package README and type declarations read from npm on 2026-12-05 ([npm @modelcontextprotocol/express](https://www.npmjs.com/package/@modelcontextprotocol/express), [npm @modelcontextprotocol/server](https://www.npmjs.com/package/@modelcontextprotocol/server))
- **Recommendation for Cinnabar (B-222's "refuses requests from web pages"):**
  - **Requests and headers:**
    - Bind to 127.0.0.1.
    - Validate `Host` (only `127.0.0.1:PORT` and `localhost:PORT`).
    - Reject any request carrying an `Origin` header with 403. CLI and Node clients send none; a browser always does on a cross-origin POST, so the agent, which has no web page of its own, can refuse all of them.
    - Require `Authorization: Bearer <per-connection token>` on every request (or `x-api-key`; see §4 for Cloudflare). Compare in constant time.
  - **Tokens on disk:**
    - Store only a hash of each token server-side.
    - On the VPS, other local users can reach 127.0.0.1, so the token (not the bind address) is the boundary.
    - Claude Code can avoid storing the token in `~/.claude.json` by reading it at connect time via `headersHelper` (for example, `cat` a 0600 file). [Claude Code MCP](https://code.claude.com/docs/en/mcp)

#### Known attacks to design against
- **Confused deputy.** Applies to MCP proxy servers that use a static client id towards a third-party authorization server. Cinnabar is not such a proxy unless it runs its own OAuth in front. [security best practices](https://modelcontextprotocol.io/specification/2026-07-28/basic/security_best_practices)
- **Token passthrough.** Forbidden: accept only tokens issued for this server. Relevant if Cloudflare Access sits in front: the agent must still check its own token and never trust a proxy's header (B-222 already says so). [same](https://modelcontextprotocol.io/specification/2026-07-28/basic/security_best_practices)
- **State handle hijacking.** Possession of a handle is never authentication: bind handles to the caller's verified identity. [same](https://modelcontextprotocol.io/specification/2026-07-28/basic/security_best_practices)
- **Local server compromise via DNS rebinding.** See above. [same](https://modelcontextprotocol.io/specification/2026-07-28/basic/security_best_practices)
- **Tool poisoning and "rug pulls".**
  - The attack: hidden instructions in tool descriptions, or descriptions changed after approval. [Invariant Labs](https://invariantlabs.ai/blog/mcp-security-notification), [CSA whitepaper](https://labs.cloudsecurityalliance.org/research-rb/csa-whitepaper-mcp-security-tool-poisoning-20260506-csa-styl/)
  - Output-side injection is the variant that matters to Cinnabar: task titles and notes written on another device, by a person or another agent, flow into the model as tool results. [CyberArk](https://www.cyberark.com/resources/home/poison-everywhere-no-output-from-your-mcp-server-is-safe)
  - **Mitigations:**
    - Return task text clearly as data (structured fields, not prose that mixes instructions with content).
    - Keep descriptions static and generated from the code (Cinnabar's [AGENT-08] already does this).
    - Gate destructive tools.
    - Anthropic's directory review rejects descriptions that instruct Claude how to behave. [review criteria](https://claude.com/docs/connectors/building/review-criteria.md)
- **Tool-level MUSTs:** validate all inputs, enforce access controls, rate limit, sanitize outputs. Clients SHOULD log tool use for audit. [tools: Security](https://modelcontextprotocol.io/specification/2026-07-28/server/tools)

---

### 3. Server features beyond tools, and client support

**Spec status (2026-07-28):**

| Feature | Status | Source |
|---|---|---|
| Tools, resources, prompts | Active | [changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog) |
| Elicitation | Active, now via MRTR (`input_required`). Modes: form and URL. URL mode's `elicitationId` and completion notification removed | [changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog) |
| Sampling | **Deprecated** (use the LLM provider's API instead) | [changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog) |
| Roots, Logging | **Deprecated** | [changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog) |
| Structured output | `outputSchema` plus `structuredContent` (any JSON value since 2026-07-28). A tool returning structured content SHOULD also return the serialized JSON as text | [tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) |
| Tool annotations | `title`, `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`. Clients **MUST** treat annotations as untrusted unless the server is trusted | [tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) |
| Progress | `notifications/progress` on the request's own SSE stream | [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http) |
| Cancellation | Close the stream (HTTP), or `notifications/cancelled` (stdio) | [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http) |
| Tasks (long jobs) | Extension | [changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog) |

**Client support** (sources at the end of each row):

| Client | Transports | Tools | Resources | Prompts | Elicitation | Sampling | Annotations used | Notes |
|---|---|---|---|---|---|---|---|---|
| **Claude Code** (v2.1.337, 2026-12-04) | stdio, HTTP, SSE (fallback), ws; headers, `headersHelper`, OAuth | yes | yes (@-mentions) | yes (slash commands) | **form and URL** (on 2026-07-28, and on 2025 revisions for user-configured servers from v2.1.287) | not documented | `readOnlyHint` (runs in parallel, safe to retry), `idempotentHint` (one retry after a dropped connection); `_meta["anthropic/requiresUserInteraction"]` forces a prompt every call | Negotiates 2026-07-28 (`MCP_PROTOCOL_NEGOTIATION=auto\|legacy`); output above 25k tokens triggers a warning, and text above 50k chars is saved to a file unless `_meta["anthropic/maxResultSizeChars"]` is set (up to 500k); tool idle timeout 5 min over HTTP. [Claude Code MCP](https://code.claude.com/docs/en/mcp), [changelog](https://code.claude.com/docs/en/changelog) |
| **Claude desktop, chat** (local) | **stdio only** (config file or `.mcpb`) | yes | ? | ? | ? | ? | ? | Reaching an HTTP server needs a stdio proxy (an MCPB or `mcp-remote`). [MCPB](https://claude.com/docs/connectors/building/mcpb.md); stdio-only per third-party sources ([1](https://startdebugging.net/2026/05/fix-http-mcp-server-url-wont-connect-in-claude-desktop/)) **(uncertain: no official statement found that the config file rejects `url`)** |
| **claude.ai, desktop and mobile custom connectors** | Streamable HTTP, SSE (legacy); called from Anthropic's cloud | yes | yes | yes | **unconfirmed** (one third-party report says yes since 2025-11-24) | **no** | `readOnlyHint` and `destructiveHint` drive whether a call asks for confirmation, subject to user and org settings | No resource subscriptions; result size about 150k chars; 240 s per call; MCP Apps (interactive UI) supported. [build overview](https://claude.com/docs/connectors/building/index.md), [review criteria](https://claude.com/docs/connectors/building/review-criteria.md), [EveryInfra (uncertain)](https://everyinfra.com/en/blog/claude-custom-connector-remote-mcp) |
| **Hermes Agent** (Nous Research) | stdio, HTTP (`url`, `headers`, mTLS), SSE legacy; OAuth (tries CIMD first, then DCR) | yes (named `mcp_<server>_<tool>`) | via wrapper tools | via wrapper tools | **form**; URL mode declined | yes (on by default, rate-limited) | not stated | Elicitation times out after 300 s; per-server tool include/exclude lists. [Hermes MCP docs](https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp) |
| **ChatGPT** | Remote HTTPS only, or "Secure MCP Tunnel" | yes | ? | ? | ? | ? | confirms writes by its own rules | See §4. [OpenAI help](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt) |
| Others (Cursor, VS Code, Gemini CLI, Zed and so on) | various | yes | varies | varies | Cursor yes | rare | | Most are unconfirmed on 2026-07-28, so a server should still answer the 2025-era `initialize`. [client table (uncertain)](https://mcpstepbystep.com/learn/mcp-client-support/) |

**What this means for Cinnabar:**
- **Build on tools.** Return text plus `structuredContent` with an `outputSchema`, and set annotations on every tool.
- **Resources and prompts:** optional extras for the clients that use them (Claude Code shows prompts as slash commands; Hermes and claude.ai support them less fully). A prompt such as "plan my day" could be one.
- **Keep the error-and-retry pattern** for the choices in [AGENT-11] and [AGENT-14]. An elicitation form, where the client supports one, can come later; it must never be the only path.
- **Don't use sampling** (deprecated, and claude.ai lacks it).

---

### 4. Remote MCP from mobile (B-222)

#### Claude on the iPhone
- **Connectors work on mobile.** The same connector infrastructure backs claude.ai, Desktop, **mobile**, Cowork and Claude Code. [build overview](https://claude.com/docs/connectors/building/index.md)
  - Adding a custom connector is done on web or desktop. Installing connectors on mobile is in beta. [support article (snippet)](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) **(uncertain: wording only seen in search snippets)**
- **Plans:**
  - Custom connectors by URL are available on Free (one connector), Pro, Max, Ultra, Team and Enterprise. Pro, Max and Ultra add them to their own account; on Team and Enterprise an Owner adds them. [add unlisted](https://claude.com/docs/connectors/custom/add-unlisted.md)
  - An older FAQ said Free had no connectors; the current page supersedes it.
- **Network:**
  - Calls come **from Anthropic's cloud**, so the server must be reachable from the public internet **on port 443**; a URL with another port is refused.
  - An alternative is to allowlist Anthropic's IP ranges.
  - "MCP tunnels" (outbound-only) are an **Enterprise-only research preview**, so they don't fit the owner.
  - Sources: [add unlisted](https://claude.com/docs/connectors/custom/add-unlisted.md), [MCP tunnels](https://claude.com/docs/connectors/mcp-tunnels/overview.md)
- **Authentication:** OAuth (CIMD or DCR, or your own client id and secret), **a static header (API key or bearer)**, or none. Authentication settings can't be edited later; remove the connector and add it again. [add unlisted](https://claude.com/docs/connectors/custom/add-unlisted.md)
- **Approvals:**
  - Users and organizations set each tool to always allow, needs approval, or blocked.
  - There is a reported bug (since about 2026-10-30) where read-only tools on org-level custom connectors always ask. [issue #1223](https://github.com/anthropics/claude-ai-mcp/issues/1223) **(user report)**
- **Data path:** task text passes through Anthropic (already noted in B-222).

#### ChatGPT
[OpenAI help](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt), seen 2026-12-05 ("updated 2 days ago")
- **Plans:**
  - Full MCP (write actions) is for **Business and Enterprise/Edu**, created by admins.
  - **Pro**: custom MCP servers with **read/fetch only**.
- **Web only:** custom MCP connections are not available on mobile.
- **Network:** a public HTTPS endpoint, or OpenAI's **Secure MCP Tunnel** for private servers.
- **Authentication:** OAuth documented (ask for `offline_access` to get refresh tokens).
- **Bottom line:** ChatGPT can't be the owner's phone path for writes unless he has a Business plan.

#### Exposing the VPS agent safely
- **The public address:**
  - A Cloudflare Tunnel hostname (the owner already runs `cloudflared` for the relay, `docs/runbooks.md`) that routes to `127.0.0.1:<agent port>/mcp`. Port 443 comes for free.
  - Answer `/.well-known/oauth-protected-resource` only if OAuth is used.
- **Option A, static token (simplest; matches B-222 and B-223):**
  - Claude stores `Authorization: Bearer <token for "agent:Claude (phone)">` and sends it on every call. The agent maps the token to its label and limits.
  - Defence in depth: rate limiting, and blocking non-Anthropic sources at Cloudflare (Anthropic publishes IP ranges; [add unlisted](https://claude.com/docs/connectors/custom/add-unlisted.md)).
  - **Turn off Cloudflare's "Block AI bots"** on that hostname: it can silently break MCP clients. [oddbit (third-party)](https://oddbit.id/en/articles/cloudflare-block-ai-bots-mcp-server)
- **Option B, Cloudflare Access with a service token:**
  - Access can read a service token from a **single header** (`read_service_tokens_from_header: "Authorization"`). The value is a JSON object `{"cf-access-client-id": "…", "cf-access-client-secret": "…"}`. [CF service tokens](https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/)
  - Claude would send that in `Authorization` and the agent's own token in `x-api-key`. Both are standard names, so no approval is needed.
  - The agent still checks its own token.
  - **(Untested combination; verify.)**
- **Option C, Cloudflare Access "Managed OAuth":**
  - Access acts as the OAuth 2.0 authorization server for MCP clients: RFC 8414, RFC 9728 and RFC 8707, with DCR and loopback redirects. CIMD is not mentioned.
  - The origin must validate the `Cf-Access-Jwt-Assertion` JWT.
  - Tokens are opaque.
  - Status and plan are not stated on the page (page modified 2026-11-03; first added around March 2026 per a third-party source).
  - Sources: [Managed OAuth](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/managed-oauth/), [Secure MCP servers](https://developers.cloudflare.com/cloudflare-one/access-controls/ai-controls/secure-mcp-servers/), [Zenn write-up (third-party)](https://zenn.dev/tomodo_ysys/articles/cloudflare-access-managed-oauth-mcp?locale=en)
  - With this option, the identity is the person (an Access policy, for example the owner's email), and the agent still maps the connection to a label and limits. B-222's rule "trust the token alone, never a proxy's header" conflicts with relying on the Access JWT. If Option C is chosen, the agent must **verify the JWT's signature and audience itself**: treat it as a token, not a header.
- **The public endpoint must answer 2025-era requests:** the hosted Claude client documents only the 2025 authorization revisions ([build overview](https://claude.com/docs/connectors/building/index.md)). Mixed evidence on its MCP protocol version: the client table above. **(uncertain)**

---

### 5. Official SDKs and packaging

#### TypeScript SDK
Versions from npm on 2026-12-05:
- `@modelcontextprotocol/server` **2.4.0**
- `@modelcontextprotocol/client` 2.4.0
- `@modelcontextprotocol/node` 2.1.2
- `@modelcontextprotocol/express` 2.0.2
- The v1 line, `@modelcontextprotocol/sdk` 1.32.2, **will not get 2026-07-28**

Sources: [npm](https://www.npmjs.com/package/@modelcontextprotocol/server), [migration doc](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/migration/support-2026-07-28.md)

**The API:**
```ts
import { createMcpHandler, McpServer, hostHeaderValidationResponse, originValidationResponse,
         localhostAllowedHostnames, localhostAllowedOrigins } from '@modelcontextprotocol/server';
import { toNodeHandler } from '@modelcontextprotocol/node';

const handler = createMcpHandler(() => {
  const server = new McpServer({ name: 'cinnabar', version }, { capabilities: { tools: {} } });
  // server.registerTool(name, { title, description, inputSchema, outputSchema, annotations }, fn)
  return server;
});           // legacy: 'stateless' (default) also serves 2025-era clients; 'reject' = 2026-only
// in front: Host / Origin checks, then bearer-token check, then handler
```
- **A server per request.** v2 builds one server per request. `Server.connect()` rejects while connected, so create the server in the factory; creating one is cheap since #2889. [v2.3.0 release](https://github.com/modelcontextprotocol/typescript-sdk/releases/tag/v2.3.0)
  - Open issue #3271 asks to define tools once rather than per request. [issue](https://github.com/modelcontextprotocol/typescript-sdk/issues/3271)
  - For Cinnabar: the factory must be cheap and must not open the database. Pass the long-lived replica in by closure.
- **Elicitation:** handlers return `inputRequired({ inputRequests, requestState })`. The same handler works on 2025 connections through a shim. `requestState` must be verified on re-entry, because the client can alter it. [migration doc](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/migration/support-2026-07-28.md)
- **Requirements:** Node 20 or later and **Zod 4** (third-party). [agentailor (uncertain)](https://blog.agentailor.com/posts/build-an-mcp-v2-server-typescript)
- **Long-lived local service:** no SDK-specific guidance found. The spec's points are 127.0.0.1, Origin and Host validation, and authentication. For proxies, send `X-Accel-Buffering: no` and SSE keep-alive comments on long streams. [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)
  - Running under launchd or systemd is ordinary Node practice.

#### Packaging for the Claude desktop app
- **MCPB (formerly DXT):** a zip with `manifest.json` and a **stdio** server.
  - `server.type: "node"` is recommended, and Claude Desktop bundles Node.
  - `user_config` fields marked `sensitive` are kept in the OS keychain.
  - Packed with `npx @anthropic-ai/mcpb pack` (CLI 2.1.2).
  - **Desktop extension listings in the directory are deprecated.** Users install a `.mcpb` file themselves.
  - Sources: [MCPB docs](https://claude.com/docs/connectors/building/mcpb.md), [spec repo](https://github.com/modelcontextprotocol/mcpb), [support](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop)
  - Cinnabar's fit: a ~50-line stdio→`http://127.0.0.1:PORT/mcp` proxy in `apps/agent`, with the token as a sensitive `user_config` value. Anthropic's docs name "secure proxies to internal MCP servers" as a common MCPB use.
- **`mcp-remote`** (0.17.4, 2026-12-03): a generic stdio→HTTP bridge; `--allow-http` for plain http on localhost. [npm](https://www.npmjs.com/package/mcp-remote), [usage (third-party)](https://startdebugging.net/2026/05/fix-http-mcp-server-url-wont-connect-in-claude-desktop/)
  - It puts a third-party package on the data path; Cinnabar's own small proxy is preferable.
- **Claude Code plugins** can bundle an `.mcp.json` entry with skills. [plugins](https://claude.com/docs/plugins/build.md)

#### MCP Registry
- **Status:** **in preview** (breaking changes or data resets possible).
- **What it holds:** metadata (`server.json`) pointing to public packages or public remote URLs; it **does not support private servers**.
- **Who reads it:** aggregators and marketplaces, not host apps directly.
- **For Cinnabar:** only relevant if the agent is published on npm for self-hosters; not needed for Phase 8.
- Source: [registry about](https://modelcontextprotocol.io/registry/about)

---

### 6. Tool design for LLM agents

**Anthropic, "Writing effective tools for AI agents"** (2025-09-11) [article](https://www.anthropic.com/engineering/writing-tools-for-agents):
- **Fewer tools, shaped like workflows.** Don't mirror API endpoints. Consolidate, for example `search_contacts` rather than `list_contacts`, and avoid overlapping tools.
- **Namespacing.** Prefix by service or resource. Clients add their own prefixes too: `mcp__cinnabar__…` in Claude Code, `mcp_cinnabar_…` in Hermes.
  - Claude Code drops tools whose full name exceeds 128 chars. [Claude Code MCP](https://code.claude.com/docs/en/mcp)
  - Anthropic's directory requires names of 64 chars or fewer. [review criteria](https://claude.com/docs/connectors/building/review-criteria.md)
- **Meaningful context.** Return names and titles alongside ids, and resolve ids into readable terms. Offer `response_format: concise | detailed`, and keep ids where follow-up calls need them.
  - For Cinnabar: return each task's id and title, its path or parent title, and its view names.
- **Token efficiency.** Pagination, filters, truncation and sensible default `limit`s. When truncating, say how to narrow the request.
  - Claude Code warns above 25k tokens.
  - claude.ai and Desktop cap results at about 150k chars.
  - Sources: [Claude Code MCP](https://code.claude.com/docs/en/mcp), [build overview](https://claude.com/docs/connectors/building/index.md)
- **Helpful errors.** Specific and actionable (correct formats, examples).
  - The spec: input validation and business errors are **tool execution errors** (`isError: true`) so the model can correct itself; protocol errors are for unknown tools and malformed requests. [tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools)
  - Anthropic's review rejects generic "Internal Server Error". [review criteria](https://claude.com/docs/connectors/building/review-criteria.md)
  - Cinnabar's [AGENT-11], [AGENT-14] and [AGENT-17] messages already follow this.
- **Descriptions.** Write them as for a new hire. Use unambiguous parameter names (`task_id`, not `task`) and strict schemas, and measure changes with evaluations. [article](https://www.anthropic.com/engineering/writing-tools-for-agents)
- **Read and write split.** Separate read and write tools, and ideally split create, update and delete. Every tool has a `title` and `readOnlyHint` or `destructiveHint`. [review criteria](https://claude.com/docs/connectors/building/review-criteria.md)
  - Cinnabar's table already splits them.
  - Suggested hints:
    - **Read** (`list_views`, `run_view`, `query`, `get_task`, `list_properties`): `readOnlyHint: true`.
    - **`delete_task`, `delete_view`:** `destructiveHint: true`. Also `_meta["anthropic/requiresUserInteraction"]` if the owner wants a prompt every time in Claude Code.
    - **`complete_task`, `update_task`, `move_task`, `rename_tag`:** destructive (they change data); `idempotentHint` only where a repeat is truly harmless.
    - **`create_task`:** not idempotent unless it takes a client-supplied key.
- **Idempotency and retries.**
  - The 2026-07-28 transport drops resumability, so a broken stream's request is re-issued. Claude Code repeats a pending call once if it is marked `readOnlyHint` or `idempotentHint`. [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http), [Claude Code MCP](https://code.claude.com/docs/en/mcp)
  - Consider an optional `request_id` on `create_task` (and on other non-idempotent writes) that the audit log de-duplicates. This also fits [AGENT-17] ("may not have been stored; read before trying again").
- **Confirming destructive actions.**
  - The spec says clients SHOULD keep a human in the loop and prompt for confirmation on sensitive operations. [tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools)
  - The client does the confirming, driven by annotations. The server's own guard is the "write nothing, explain how to call again" pattern, plus per-token limits (B-223).
- **Audit logging.** Clients SHOULD log tool use. Servers should log scope elevation with correlation ids. [tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools), [security best practices](https://modelcontextprotocol.io/specification/2026-07-28/basic/security_best_practices)
  - Cinnabar's [AGENT-07] JSON-lines log should record each call's token label, `clientInfo` (sent per request in 2026-07-28), arguments, resulting ids, and refusals by limit (B-223).
- **Caching and order.** List tools in a fixed order. Claude Code's tool search defers tool definitions until needed, so a small set of well-described tools is still best. [changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog), [Claude Code MCP](https://code.claude.com/docs/en/mcp)

---

### 7. Corrections and questions for Cinnabar's documents (for the owner)

- **ADR 196, decision 3** says "Claude Code and the desktop app both take an HTTP server". That holds for Claude Code, including the desktop app's Code tab. It does not hold for the desktop app's chat side: that needs a stdio proxy (an `.mcpb`) or a public connector.
- **[AGENT-01]** still says "stdio (preferred)". With one service per machine, HTTP on 127.0.0.1 is the main transport, and stdio appears only as the thin proxy for Claude Desktop. B-222's planned amendment can say so.
- **[AGENT-06]** literal `"hermes"`: ADR 196 decision 2 already replaces it with a label per installation. With B-223, the label comes from the token, per request.
- **For Phase 8's first ADR:**
  - Target 2026-07-28 with the 2025 fallback (SDK v2 `createMcpHandler`).
  - One token per connection, stored hashed. `tools/list` filtered by the token's limits.
  - Host and Origin checks, bound to 127.0.0.1.
  - Annotations on every tool, and `structuredContent` plus text.
  - The remote path (B-222) uses a static bearer through the existing Cloudflare tunnel, or Access Managed OAuth. The token is checked by the agent either way.

---

## ADR 250 (Phase 8, the agent): critique round 1

Adversarial review of `docs/adr/250-the-agent-phase-8-design.md` (proposed, untracked), against the code at 299b05b0 and the three research notes. Paths are relative to the repo root. Severity: **blocker** (unbuildable or unsafe as written), **major** (will hurt mid-build or in use; change before acceptance), **minor** (fix in the text).

Summary: the tool list, presets and service shape are mostly right and mostly verified. The weak part is the **synced agent journal** (decisions 19, 2–4). As written it does not clear anything: Evolu never erases history. Each journal row can exceed Evolu's 640 KB change limit, which would fail the agent's own bulk edits. The design names sessions by a label, not an id. It can't record that a session was undone without breaking its "never edited" rule. And it replays untrusted stored JSON through a write path built for in-memory change sets. There is a simpler design. Second: the Mac's separate user (decision 24) does **not** keep the data out of an AI client's reach while the Cinnabar Mac app is installed, so principle 4's promise is overstated. Third: two places can't be built as written. `apps/agent` may not call `inTx` (signature `core-write-in-ui`). Decision 22's Host check would refuse decision 26's tunnel.

---

### A. The journal and session undo (decisions 2–4, 19–20)

#### C1. Clearing after 30 days frees nothing; the journal grows forever on every device and the relay. **Major** (decisions 19, G; Sync impact)
- `docs/spec/data-model.md:57` [DATA-37]: "Nothing is ever erased from the history: Evolu has no per-row erasure."
- `packages/storage/src/evolu/adapter.ts:143`: every applied change adds a row to `evolu_history`, "which it never deletes from".
- So the 30-day clear only sets `isDeleted`. Each step's before and after values stay in every device's local history (the iPhone included) and in the relay's store for good. The clear itself adds one more history row per journal row, on each device that runs it.
- Each row repeats the values the task rows already carry, so agent writes take two to three times their bytes. Under ADR 247 (25 MB proposed per owner on the free relay, `docs/adr/247-a-free-public-relay.md:61`) an agent doing daily triage is the fastest way to reach the quota. An agent also stays connected all the time.
- Question G (7, 30 or 90 days) suggests a storage trade-off that doesn't exist.
- **Fix:** say plainly that the journal is permanent in the history. Drop the clearing *writes*: readers ignore rows older than N days. Store the minimum (C2). Measure bytes per step at 10,000 tasks before accepting. Or take the simpler design in C8.

#### C2. A step's journal row can exceed Evolu's change limit, failing the agent's bulk edits. **Major** (19; tool `update_task` with many ids)
- `RowChange.original` is "the row as it was before the command, every column" (`packages/core/src/tx.ts:78-79`), captured with `SELECT *` (`tx.ts:389-399`).
- A step that touches N tasks therefore carries N whole task rows, notes included, plus their tag and option rows, all in one JSON value.
- `packages/storage/src/evolu/size.ts:3-8`: `MAX_CHANGE_BYTES` is 640,000 bytes, and `checkMutation` refuses an op over it (`schema.ts:150`, `ChangeTooBigError`).
- Notes may hold 200 KB (`size.test.ts:50`). A few long notes, or a few hundred tasks, push the journal row over the limit. If the row is written in the step's own mutate (as it must be, C5), the whole step fails. If it's written apart, the step happens with no undo.
- **Fix:** store only the columns the step wrote, before and after, never `original` whole. Leave the created rows' contents out (a creation reverts by id). Cap a step's size, or split one agent call into several journal rows under one call id. Test with notes at the limit.

#### C3. A session is named by a label, not an id: §4 rule 5 and lesson 5. **Major** (1, 4, 10, 19)
- Decision 19 keys the row by "the agent's name, the session". Decision 4 says "an agent can undo only its own sessions". Decision 10 makes the name free text chosen per token, `agent:<name>`.
- Two installations (the VPS's and the Mac's) can both have a "Claude" token. A token can be renamed. A person's device can be named "Hermes" (only the `agent:` prefix is reserved). Then `undo_session`, `by:"Hermes"` and Settings → Agents' grouping all confuse writers.
- `updated_by` is bookkeeping, "never compared" (`tx.ts:118`), so it can't serve as identity either.
- **Fix:** each token gets a random id at `token add`. The journal row carries the installation's id, the token's id and a session id (random, minted by the agent when a gap starts a session). Names are only shown. `by:"<name>"` resolves a name to the ids it matched and says when there are several.

#### C4. "Never edited" vs recording that a session was undone. **Major** (2, 4, 19)
- After *Undo this session* on the phone, nothing records it: the journal row is "never edited" and has one writer, the agent.
- Settings → Agents would still offer **Undo this session**. A second press finds every row changed (by the first undo) and reports "N tasks changed since were left", which is false. `undo_session`, "the calling agent's own latest session", would pick the session that was already undone.
- `revert` returns `undone` for a redo (`undo-rows.ts:14-25,141`). With nowhere to keep it, there's no redo of a session undo either.
- **Fix:** an undo writes its own row (a second kind of row, written by the undoing device, naming the session id). Readers fold the two together. Say there is no redo, or store `undone`. Either way, decision 19's "one writer" becomes two, and the two-replica tests must cover two devices undoing one session at once.

#### C5. Atomicity, and where the journal write lives. **Major** (19, 15; build unit 5)
- The ADR doesn't say the journal row is written in the same `storage.mutate` as the step.
- `Tx.commit` issues one mutate (`tx.ts:422-425`). A journal write after it can be lost to a crash, leaving an agent change no undo can reach. A journal write before it records a step that never happened.
- **Fix:** a core runner for agent steps does `inTx` + the journal op in the same commit + the describer, and returns the `ChangeSet`. That is the agent's `undoable`. C17 says why it must be in core.

#### C6. A revert days later can tear a completion apart. **Major** (19, 2; [DATA-57], [DATA-58], [DATA-60])
- `revert` compares row by row (`undo-rows.ts:111-137`). It removes a created row that still holds its values, and keeps a changed one.
- Completing a series writes the series row (`recurrence`/`repeat_done`, the date group) and a done copy whose id comes from the series and date (§4 rule 5's exception, [DATA-57]).
- Weeks later the person has completed the series again, so the series row has changed and is kept. The agent's done copy is unchanged, so `revert` removes it for good. The result: the series counts an occurrence (`repeat_done`) whose record is gone from the Logbook.
- [DATA-60] accepts this inside the undo stack's short window. Over 30 days it becomes the common case.
- Deterministic tag rows have the same flaw: `task_tag` ids come from the task and the tag. A person who later adds back a tag the agent renamed writes the same row with the same values. That row "still holds what the step left", so the revert deletes the person's tag. Tag rows aren't signed (`tables.ts:18-24`), so nothing tells the two writers apart.
- **Fix:** revert a completion as a unit. Its series row and its copies go together, all or none, and "kept" names the task. For rows with deterministic ids, also require the row's change time (Evolu's, already read as `updated_at` in `tasks-view.ts:389`) to be no later than the session's end. Write a two-replica test for each case.

#### C7. Replaying stored JSON through `revert` bypasses every write check. **Major** (19; §4 rule 3, lesson 6)
- `revert` writes straight through `ctx.storage.mutate` (`undo-rows.ts:133`), outside `Tx`. That's safe for the in-memory stack, whose `ChangeSet` this version made. A journal row is stored data from any version or a damaged row.
- Written back unchecked, it can name a table or column this version doesn't know, write part of a date group (which `Tx` refuses, `tx.ts:101-113`, but `revert` doesn't), or carry a value a reader refuses.
- **Fix:** a tolerant journal reader (`stored-readers.test.ts`). A step this version can't read whole is shown, never reverted ("made by a newer version: update to undo it"). Classify the JSON column in `tests/integration/json-columns.test.ts`.
- Also decide whether the journal is exported. `SYNCED_TABLES` drives export and import (`tables.ts:28`), so either a new `TableFacts` field or the journal goes into exports, with other accounts' before values in them.

#### C8. A simpler design meets B-228. **Major** (19, 2; Not chosen)
- B-228 asks to "revert everything this agent did in that session … only rows that still hold what the agent wrote". It doesn't ask for undo from the phone.
- **Option S1, local:** the agent keeps each step's `ChangeSet` in its own database (not synced, never in the relay's history). `undo_session` plus `cinnabar-agent undo [--session]` revert it. The phone's Claude connector reaches `undo_session` too. Visibility stays with `updated_by`, the footer and the `by:` filter.
  - Cost: no list and no Undo button in the app.
  - Saves: a new synced table, a stored form, a native release (build unit 5), C1–C7, and Settings → Agents.
- **Option S2, minimal synced rows:** a synced row per *session* (ids, name, start and end, counts; no values). The values come from the agent's local store, reached through the `undo_session` tool. A person on the phone sees "Hermes changed 12 tasks this morning" and asks the agent to undo.
- The ADR's "Not chosen" dismisses S1 as "couldn't see or undo from the phone". That is only half true once a phone connector exists (decision 26). Put S1 and S2 to the owner as real options, with S1's cost written down.

#### C9. Clearing in `maintenance()` breaks §4 rule 4, and "lowest id wins" is the wrong rule. **Minor** (19)
- Rule 4: maintenance writes "only what needs repair". Age isn't damage.
- Several devices clearing at once each write the same `isDeleted`. That doesn't conflict, so "lowest id wins" (rule 3, which is about invariants between rows) doesn't apply.
- Every device clearing 30 days of rows, after a week offline, sends bursts that are multiplied by the number of devices.
- **Fix:** as C1 says, readers filter by age and nobody writes. If a clear is still wanted, the agent (the one writer) clears its own rows.

#### C10. "Undo from any device" vs "a read-only list on the phone". **Minor** (2; principle 2; CLAUDE.md fixed point "every user action has a command and a keyboard path, and on the phone a touch path")
- Decision 2 calls the phone's view a "Help-style read-only list". Principle 2 says the person can undo "there", on any device.
- **Fix:** *Undo this session* as a registry command with keys, a confirm (`ConfirmDialog`) and a touch path on the phone's list. Name its spec ID.

#### C11. A session with only a time gap never ends for a background agent. **Minor** (3, C)
- Hermes run on a schedule (every 20 minutes, say) makes one session lasting days. *Undo this session* then reverts days of work.
- **Fix:** also end a session at a cap (2 hours, or the first step after midnight in the home zone). Use the client's conversation marker where the request's `_meta` carries one (2026-07-28 sends `clientInfo` per request).

#### C12. A new leak: text deleted forever lives on in Settings → Agents. **Minor** (19, 2)
- *Delete forever* ([TREE-17]) and *Empty Trash* purge a task, but its title and notes stay in the journal's values and descriptions, shown on every device for 30 days.
- Stored descriptions ("Created *Call the bank*") also freeze English text written by the agent's version: a second source beside the change set (§3 "spec-worded text: core, beside that state's owner").
- **Fix:** describe at read time from the change set, through ADR 229's describer. A task purged since shows as "a task deleted forever". Store no description column.

---

### B. Tokens, presets, the Mac's user (decisions 10–12, 24; B-223)

#### C13. The Mac's separate user doesn't keep the data from an AI client while the Mac app is installed. **Major** (24, F; principle 4)
- The Cinnabar Mac app keeps the whole account decrypted in its web view's OPFS store (`docs/adr/207-*.md:20`: "Evolu over OPFS in WKWebView", the same for the Mac app). That store is in the person's own `~/Library`, which Claude Code or any client running as the person can read.
- So a *Read* limit, or "not this task list", binds nothing on a Mac with the app. The separate user protects the agent's **phrase**, so a client can't become a full writer outside the tools, but not the **data**.
- The ADR's principle 4 ("the agent's data lives where the AI client can't read it") and question F ("limits then hold") overstate this.
- **Fix:** state the threat model per machine. On the Mac the boundary is *writes*, and on the VPS reads and writes. Reword F to: "a separate user protects the phrase, so write limits hold; reading stays possible while the Mac app is installed". With that, F's simpler option (the person's account) may be the better default for a one-person app.

#### C14. Tokens in the person's account can be swapped for each other. **Major** (11, 23)
- Claude Code reads its token "from a file at connect time" (decision 23). Any client running as the person can read that file, the token of a *Full* preset included, and call with it.
- Presets only separate clients that run as different OS users or on different machines: the VPS's Hermes against the phone's connector. They don't separate two clients on one Mac.
- A phone connector's static header is kept in Anthropic's cloud (research §4). A Full token there is a third party's to use.
- **Fix:** say so in decision 11 and the README. Recommend at most one token per OS user on a machine. Refuse `Full` for a token marked remote, or advise against it.

#### C15. "Inbox only" from B-223 is lost, and "Not chosen" says it isn't. **Major** (11; Not chosen "three presets cover the cases B-223 names")
- B-223 (`docs/backlog.md:30`) names "read only; create and complete, but not delete; no views, no tag renames; **Inbox only**".
- None of Read, Everyday or Full limits *where* an agent may write. Everyday also lets an agent complete or reschedule any task.
- **Fix:** either add a scope to a token, "only tasks in the Inbox, and new ones go there", checked in core against the task's own Inbox before the operation, or ask the owner to drop it. Don't claim the presets cover it.

#### C16. Running the Mac daemon under its own user, in practice. **Minor** (24, build unit 8)
It can be done (a LaunchDaemon with `UserName`, a hidden role account made with `sysadminctl`/`dscl`, admin needed once). The ADR should name what it breaks:
- **Node:** the person's Node is often under `~/.nvm` in a home the role account can't read. Homebrew's Node is readable, but `brew upgrade` changes the ABI of the native SQLite module, and the daemon then dies silently. Ship a pinned Node (or a single executable) in a system location.
- **Code:** the service can't run from a checkout in the person's home. Install copies it to a system path, and every update needs `sudo`.
- **`forget` and token changes need `sudo`.** `cinnabar-agent token add` must write the service's settings, so the CLI runs as root or through the service. Say which.
- **Not broken:** the desktop extension's bridge (loopback isn't per user), Keychain (the service uses none), and Claude Code's `headersHelper`.
- **Fix:** a short "Mac install" decision covering the binary, the location, updates and the CLI's privilege, and a spike on the owner's Mac before unit 8.

#### C17. `apps/agent` can't call `inTx`, so the agent's step runner must be in core. **Blocker** (15, 16, 17; [AGENT-04]; build units 4, 6)
- Signature `core-write-in-ui` (`scripts/arch/signatures.ts:564-569`) matches `/\b[a-z]\w*Tx\b/` (`inTx` included) in `apps/*/src/**`, so in `apps/agent` too. `undoable` takes the app's `RunContext` and undo stack (`commands/undoable.ts:16-35`).
- The ADR never says what the agent's tools call to run an operation as one step and get its `ChangeSet` back.
- **Fix:** decision 15 or 17 adds core's agent runner. It runs the operation in one transaction with the journal op (C5), returns the change set, its `completions` and its description, and per request it is given the token's `CoreContext` (`device = agent:<name>`, C18). The tools call only that. Add `apps/agent` to dependency-cruiser's rules (core and storage, never ui).

#### C18. One replica, several names: `ctx.device` is one field. **Minor** (10)
- `CoreContext.device` is a mutable field on one context (`device.ts:76-87`; `tx.ts:61`).
- If two HTTP requests' steps interleave on one context, one token's writes are signed with the other's name. `maintenance()` on the agent signs `repair`, which is right.
- **Fix:** a context per request, sharing the storage and the clock, with the queue (17) running one step at a time.

---

### C. The tools (5–9, the table)

#### C19. A third `Changed<>` maker reopens lesson 4 for a model that echoes what it read. **Major** (16; lesson 4)
- A model that read a view or task minutes ago commonly sends back fields it didn't mean to change: the whole `filter`, `sort` or `notes` it saw.
- "A patch that names exactly the fields a caller set" brands those too. `Tx` writes whatever differs from the stored row, so a person's edit made since is overwritten by the model's stale copy. That is exactly "an editor saves what it opened with".
- Notes are the worst case. To add a line, a model must rewrite the whole text, which is a read-modify-write of a value a person edits (§4 rule 2's spirit).
- Note also that `updateTasks` already takes a plain `TaskUpdate` (`operations/tasks.ts:277-339`). Only `updateView` (`operations/views.ts:146`) and `editTaskInRow` take `Changed<>`, so decision 16's "the agent's `update_task`" is wrong.
- **Fix:** write fields only if they are unchanged since read. Each field takes an optional `expected` value, or the call carries the `updated_at` the model read. A field whose stored value differs is refused with the current value ("changed since you read it"). The tool also drops fields equal to what the model says it read. For notes, add `notes_append`. The `Changed` maker then brands only what passed that check.

#### C20. `request_id` on `create_task` alone; `complete_task` on a series is the risky retry. **Major** (6; [AGENT-17])
- 2026-07-28 removed resumability: "a broken stream loses the in-flight request, and the client re-issues it" (research §1).
- Completing a series twice advances it two occurrences and writes two copies. `skip_occurrence`, `move_to_view` with rules that change dates, and `create_view` are the same.
- Decision 6 doesn't say where `request_id` is checked. The audit log is written after the step, so a crash between the two lets a retry through.
- **Fix:** `request_id` on every non-idempotent write. Store it with the step: in the journal row (if synced) or the agent's local step store (C8 S1). Look it up before running, and return the earlier result. Don't use a deterministic task id from the request id: it would upsert over the person's later edits.

#### C21. Quick entry as the *preferred* input loses words unless the model calls twice. **Major** (6, 9)
- [CMD-38] reads from the end of the line. "Call Mom about Friday" sets Friday as a do date (`packages/core/src/quick-scan.ts:74,150`: the person's escape is `literal` ranges, which a model can't count reliably).
- `dry_run` is opt-in: a model that doesn't call it gets the wrong task, and the answer says so only after it's written.
- **Fix:** make *phrases per field* the preferred form: `create_task({title, when: "fri 5pm", repeat: "every week", tags})`. Each phrase goes through the same parser's piece for that field, so the title is never read for fields. Keep the one-line form for text the person dictated word for word, and always return what was read. Drop "preferred" from decision 9.

#### C22. Missing or unclear tools. **Minor** (5, 6, table)
- **Reopening:** [AGENT-12]'s `status: open` calls `reopenTasks`, which the table drops (`operations/tasks.ts:137`). Its `Reopened.series` must reach the answer.
- **`update_task` with a repeat and dates in one call:** `setRepeat` writes the date group, and ADR 157's `Tx.write` refuses a second, different write in a step. Say which wins, or refuse the mix.
- **Subtasks and a series' history:** `get_task` (14) should list its open subtasks and, for a series, its recent copies. Otherwise the model queries `repeat_of` by raw SQL.
- **B-227's "create a task from a note with its link":** it needs a `url` property, which decision 7 forbids the agent to create. Ask the owner (question E) whether the app should create one, or the README tells the person to.
- **A dry run of a view's rules:** `move_to_view` and `update_task` change Inbox and Someday as a side effect (ADR 216). A `dry_run` there, as for quick entry, keeps the model from surprising the person.
- **Due and deadline zones:** a time is always the home zone's (`date-group.ts:91`). "5 pm New York time" can't be said. Say so in the tool's description.

#### C23. Decision 15 puts the completion outcome in the wrong place. **Minor** (15)
- Outcomes are decided by the step's end, not by `completeTasks`: `writeCompletions` runs in `inTx` after the operation (`tx.ts:64-66`). The toast reads `set.completions` (`commands/undoable.ts:30-34`).
- Copying them into `Completed` would make two sources. The agent's runner (C17) returns `set.completions`, as the toast reads them. Decision 15's part 2, "every operation's change set is described by ADR 229's describer", overstates what exists: `describeChange` covers a task's values (ADR 229 decision 1). Views, tags, property options and restores need words added, and ADR 229 decision 7 lists what it leaves out.

#### C24. Bulk writes in Everyday have no ceiling. **Minor** (11)
- `update_task` on 2,000 ids with `tags: null` or `notes: null` is one Everyday call. It can be reverted only while every row is untouched (C6) and the journal holds it (C1, C2).
- **Fix:** a per-call cap in Everyday (100 tasks, say), above which the call writes nothing and says how many and how to confirm, as `delete_tag` does.

---

### D. Core work (13–18)

#### C25. Decision 13 is smaller than stated, and `buildRows` must not move. **Minor** (13)
- Core already gives grouping and `groupCounts` (`display.ts:194,269`), repair (`listNeedsRepair`), sort and grouping readers, and counts (`view-counts.ts:105`).
- The app's part is a dozen lines of composition (`apps/app/src/state/loading.ts:91-101,139-150`) plus `buildRows`, which is ui (`packages/ui/src/logic/rows.ts:164`: heading rows, folds, empty headings).
- **Fix:** core's read composes repair → `displayOutline` → counts. `buildRows` and folds stay in ui, and the agent returns the outline's items with their group, not drawn rows.

#### C26. Decision 17 should move only what the agent needs. **Minor** (17; B-141)
- `apps/app/src/runner.ts` (300 lines) carries keys typed ahead (`within`), busy timing (ADR 177), job names for diagnostics and the click guard.
- The agent needs a serial queue and `trackChanges`' "maintenance, then catch up" (`changes.ts`, 68 lines).
- **Fix:** core gets the serial queue and the change tracker. The app's runner wraps them.

#### C27. An always-on, hand-updated agent is the replica most likely to "repair" a newer form. **Major** (17, 27)
- The agent runs `maintenance()` after each change it hears (17), and it is the device updated least often.
- `repairs/statuses.ts:1-2` rewrites any status that is neither open nor done to open. If a later version adds a status, every old agent turns it back, with no person at the machine.
- Decision 27's "released versions only" doesn't help with lag. The Mac app updates itself (ADR 219) and the agent doesn't.
- **Fix:** before unit 6, go through `packages/core/src/repairs/*` for repairs that would rewrite a value a newer version could write on purpose. Give the agent a version gate: on start and daily it reads the latest release (or the relay's `/version`) and, when behind, keeps answering reads and refuses writes and repairs, telling the person to update. ADR 153's `deploy:relay` check covers the relay against the web build, not an agent on a Mac.

#### C28. The home zone "asked once in the app" goes against [DATA-42] and the owner's rule. **Minor** (18)
- [DATA-42] (`docs/spec/data-model.md:147`) says an account made before it has none "until the person chooses one". It promises no prompt.
- The owner's standing preference (no once-only flows, ADR 139) and §4 rule 4 (no writes at start) both point away from asking. Most people never run an agent.
- **Fix:** no prompt. The agent's refusal names the setting ([AGENT-15]), and so does `cinnabar-agent join`. The new setting row is one older apps ignore ("a setting no reader reads", [EXP-09]), so build unit 2 needs no native release, only the web app (ADR 240 decision 4).

---

### E. Service, versions, links, rollout (21–30)

#### C29. Decision 22's Host check refuses decision 26's tunnel. **Blocker** (22, 26)
- "A request with … a `Host` other than localhost is refused." cloudflared and most reverse proxies forward the public hostname in `Host` by default.
- So every remote request is refused, unless the README sets the tunnel's `originRequest.httpHostHeader` to `localhost`, or the service takes an allowed host list from its settings.
- Whether Anthropic's cloud sends an `Origin` header is unverified (the research has nothing on it). If it does, decision 22's "refuse any Origin" also blocks the phone.
- **Fix:** host names allowed per installation (localhost by default, plus a configured public host). An `Origin` refused unless it is on a configured list. A spike with a real connector before unit 8.

#### C30. Claims resting on unverified sources, stated as fact. **Minor** (Context 3, 23, 26)
- **"The Claude desktop app's … local servers are stdio only":** the research marks it **uncertain**, "no official statement found that the config file rejects `url`" (`phase8-mcp-research.md`, client table).
- **Connectors "then work in the iPhone app":** the support article's wording was seen only in snippets (uncertain).
- **"Cloudflare's AI-bot blocking off"** comes from a third-party post.
- **The SDK v2's Zod 4 requirement** comes from a third-party post.
- The 2026-07-28 changelog, the SDK v2 handler and the connectors' static headers are from official pages and hold.
- **Fix:** mark the three as "to verify in unit 8's spike". The desktop extension (decision 23) depends on the first, so if `url` works in the config file, the extension isn't needed.

#### C31. Links and `by:` are stored forms and native work, missing from the release plan. **Minor** (1, 21; build unit 5; ADR 240 decision 4)
- **`by:`** is new filter grammar. A view saved with it reads "needs repair" on every older native app, so the parser ships in a native release before the web app may save one.
- **`cinnabar://`** needs the scheme in the native apps' bundles (no deep-link setup exists today: `git grep` finds none in `apps/`) and so a native release.
- **`/task/<id>`** on the web needs the Pages build to serve the app at that path.
- **Fix:** list both in unit 5 under "released in the native apps first", beside the journal's table.

#### C32. The build order. **Minor** (Build order)
- **Missing from unit 6:** the `agent-tools.md` generator (`scripts/docs-gen/generators.ts:34-50` throws once `apps/agent/src/tools.ts` exists without one), the dependency-cruiser rules for `apps/agent`, and the agent's own diagnostic lines (version, sync, repairs; ADR 232's no-user-text rule).
- **The critical path:** if the synced journal stays, unit 5's table needs a native release (TestFlight, App Store review, the Mac's update notice) before unit 7 can write. With C8's S1, units 5 and 7 lose that wait.
- **Dependencies:** unit 7 needs C17's runner (unit 4) and C20's request store. Unit 6's `get_context` needs unit 2. Unit 8's Mac daemon should have a spike (C16, C29) before unit 6, since it decides the service's settings layout.
- **Unit 1** changes code as well as documents: `AGENT_DEVICE`, `labelProblem` and the `literal-device-label` signature. Give it a sweep (CLAUDE.md rule 3: `docs/phase8-docs-audit` S17 lists every `hermes` literal).

#### C33. "Nothing beyond repair" holds for 30 days, under conditions. **Minor** (principle 3, Consequences)
- `update_task` can overwrite a title or notes and `rename_tag` can merge (Full). Each is repairable only while the journal holds it and the rows are untouched (C6). Afterwards only Evolu's history holds the old values, with no way to reach them.
- **Fix:** principle 3 says "for as long as the journal keeps it, and only what no one changed since". Consequences repeats it.

---

### F. Over-design for a one-person app

#### C34. Several parts could wait for measured need. **Minor** (whole ADR; CLAUDE.md rule 11)
Candidates the owner may prefer to defer, each standing on its own:
- **The synced journal and Settings → Agents:** C8's S1.
- **`by:agent` and `by:"name"`:** the footer plus a `sql_where` on `created_by` meet "what did the agent touch" until it's wanted.
- **The desktop extension:** Claude Code is the owner's daily client, and the desktop app's Code tab runs Claude Code.
- **The Mac's separate user:** with C13, it protects only the phrase.
- **`update_property` and `delete_tag` in the first build.**

Each removed piece also removes a native release dependency or an install step. With C8 S1, C13 and C34 together, Phase 8 shrinks by about two units.

---

### Questions for the owner the ADR doesn't ask yet

1. **Undo:** a local step store with `undo_session` and a command line (no new synced table, no native release first), or a synced journal with *Undo this session* in the app (C8)? If synced: are you fine that its values stay in every device's history and the relay for good (C1)?
2. **"Inbox only":** keep it as a token scope, or drop it (C15)?
3. **The Mac:** knowing the Mac app's own database is readable by any AI client on your account, is a separate macOS user still worth its install cost (C13, C16)?
4. **Retries:** may a write the model repeats after a dropped connection be refused as a duplicate for a day (C20)?
5. **Stale edits:** should an agent's edit of a field you changed since it read be refused and shown to it, rather than written (C19)?
6. **Old agents:** should an agent behind the latest release stop writing until updated (C27)?
7. **Remote tokens:** should a token used through a phone connector be limited to Everyday (C14)?
8. **Sessions:** end one after a set length (say 2 hours) as well as after 30 minutes idle (C11)?

---

## ADR 250 (Phase 8, the agent): critique round 2

Adversarial review of the revised `docs/adr/250-the-agent-phase-8-design.md` (proposed, untracked) against round 1 (`docs/reviews/2026-12-05-phase-8-design.md`, "critique round 1") and the code at 299b05b0. Every code claim below was checked in the tree; paths are relative to the repo root.

**Summary.** The revision closes 26 of the 34 round-1 findings and partly closes 8; none is ignored. Moving the step store off sync was the right call. Evolu 8.27.2 supports what decision 32 needs better than the ADR assumes: a local-only change commits in the same SQLite transaction as the synced ones, so the "record before, confirm after" fallback can go. The new weak spots are all in the session-undo and scope machinery:
- the person can't reach another token's sessions from the phone, which contradicts decision 2 (D1);
- a creation "reverted by id" without its contents breaks §4 rule 9 and purges for good (D2);
- the session revert "through `Tx`" is new code that ADR 157's check would refuse as written (D3);
- `updated_at` doesn't version what `update_task` writes (D4);
- the Inbox scope leaks on reads and pushes the agent's own work out of its reach (D5);
- the version gate has no release to compare against, and no agent artifact to install (D6).

Five of these are design-level. **Verdict: not ready for the owner's acceptance yet.** One more round, limited to decisions 2, 4, 6, 12, 27 and 32, should get it to implementation level.

---

### Part 1: round-1 findings against the revision

| # | Finding (short) | Status | What is left |
|---|---|---|---|
| C1 | Synced journal grows forever | **Closed** | Store is local (32), "Not chosen" says why. |
| C2 | Journal row over Evolu's 640 KB limit | **Closed** | Local-only changes are exempt from `maxMutationSize` (`node_modules/@evolu/common/src/local-first/Evolu.ts:2059-2066`), and the store keeps written columns only. The repo's own `checkMutation` still needs changing (D7). |
| C3 | Session named by a label | **Closed** | Token id plus a random session id (3, 11). |
| C4 | "Never edited" vs recording an undo | **Closed** | One local writer. An undo is a step, and a second undo says it was already undone (4). D9 covers how that step is filed. |
| C5 | Atomicity of the journal write | **Partly** | 32 leaves "same commit, or record-before/confirm-after" to unit 6. The evidence already settles it: same commit is possible (D7). Unit 4 builds the runner before unit 6 decides (D12). |
| C6 | A late revert tears a completion apart | **Partly** | Rule stated (4), but the store (32) keeps neither the step's `completions` nor created rows' `repeat_of`, so it can't find the unit. "Unchanged since the session ended" needs a change time the store doesn't keep, and that is compared against the agent's clock (D2, D3). |
| C7 | Replaying stored JSON bypasses write checks | **Partly** | Tolerant reader added (32). "Writes through `Tx`" (Sync impact) doesn't match `revert` (`packages/core/src/undo-rows.ts:133`, a bare `storage.mutate`), and as one `Tx` it would trip ADR 157 (D3). |
| C8 | A simpler design (S1/S2) | **Closed** | S1 adopted. S2 and the synced journal kept in question 1. |
| C9 | Clearing in `maintenance()` | **Closed** | Local deletion, no synced write. |
| C10 | No touch path for the phone's undo | **Closed (moot)** | Undo is no longer an app action. It returns if question 1 picks the synced journal, and the options page should say so. |
| C11 | Session never ends for a background agent | **Closed** | 30 min idle / 2 h / midnight (3). The no-home-zone case is open (D9). |
| C12 | Text deleted forever lives on | **Partly** | Descriptions are now built at read time (5), but before and after values of titles and notes stay in the local store for 30 days after the person purges the task (D8). |
| C13 | Mac separate user doesn't protect data | **Closed** | 24 and principle 4 say so. The Mac app isn't sandboxed (no entitlements in `apps/app/src-tauri/`), so the claim holds. |
| C14 | Tokens interchangeable in one account | **Closed** | 24 ("not against a client that sets out to get around them"), remote ≤ Everyday (12). Enforcing "remote" is open (D10). |
| C15 | "Inbox only" lost | **Closed in text** | Added as a scope (12) and owner question 2. It isn't enforceable as written (D5). |
| C16 | Running under a separate user in practice | **Partly** | Moot on the Mac (24) and Node pinned (26). The same questions now apply on Linux, where the service runs as `cinnabar-agent`: who may write its token settings, and the file modes (D11). |
| C17 | `apps/agent` can't call `inTx` | **Closed** | Step runner in core (16). The step store's reads must be core's too (D7). |
| C18 | `ctx.device` shared across requests | **Closed** | Context per request (16). |
| C19 | A third `Changed<>` maker reopens lesson 4 | **Partly** | Sound for views: a row unchanged since read makes echoed fields equal and `Tx.changed` drops them. For tasks, `updated_at` misses tag, option and property rows, refuses unrelated row writes, and is singular for a multi-id call (D4). The `changed-brand` signature's allowed makers must grow (`scripts/arch/signatures.ts:797`). |
| C20 | `request_id` on every non-idempotent write | **Partly** | On every write (9), kept with the step (32). "Returns the first answer" needs the answer kept or rebuilt, and 32's column list has neither (D8). |
| C21 | Quick entry as the preferred input | **Closed** | Phrases per field (6). |
| C22 | Missing tools | **Closed** | `reopen_task`, repeat+dates refused, subtasks and copies in `get_task`, `move_to_view` dry run, zones in descriptions, the `url` property (Q10). |
| C23 | Completion outcome in the wrong place | **Closed** | Runner returns `set.completions` (16). The describer is extended. |
| C24 | Bulk ceiling | **Closed** | 100 per Everyday call (10). Whether it applies to `undo_session` is open (D9). |
| C25 | `buildRows` stays in ui | **Closed** | 14. |
| C26 | Move only the queue and tracker | **Closed** | 17. |
| C27 | Old agents "repair" newer forms | **Partly** | Gate stated (27), but there is no source for "the latest release", no agent release artifact, no rule for offline or self-built copies, and no word on whether undo is allowed while behind (D6). The repairs audit is in. |
| C28 | Home zone with no prompt | **Closed** | 19. |
| C29 | Host check refuses the tunnel | **Closed** | Listed hosts and origins (21), checked in the spike (29). |
| C30 | Unverified claims stated as fact | **Closed** | Context 3 and 22 defer them to the spike. |
| C31 | Links and `by:` need native releases | **Closed** | `by:` dropped (1). Links are unit 5 with a native release. |
| C32 | Build order gaps | **Closed** | Generator, dependency-cruiser and diagnostics in unit 6, a sweep in unit 1, the spike before core. A new ordering problem: D12. |
| C33 | "Beyond repair" is conditional | **Closed** | Principle 3 and the Consequences say "while the session is kept and the rows are as left". |
| C34 | Over-design | **Closed** | Journal, `by:`, the separate user and the desktop extension (now a conditional bridge) are gone. `update_property` and `delete_tag` stay as Full tools, which is the owner's call. |

**Tally:** 26 closed (C10 moot), 8 partly closed (C5, C6, C7, C12, C16, C19, C20, C27), 0 not addressed. The partial ones carry on as D2, D3, D4, D6, D7, D8 and D11.

---

### Part 2: new findings

#### D1. A person can't see or undo another token's session from the phone, against decision 2. **Major · design** (decisions 2, 4, 5; principle 2)
- Decision 2: "The person asks for them through any client: … from the Mac, Hermes's chat or the phone's connector."
- Decision 4: "An agent can undo only its own token's sessions." Decision 5: `list_sessions` returns "the token's own sessions".
- The phone's connector has its own token (11), and a remote token is at most Everyday (12). So the case that matters most can't be done from the phone: Hermes on the VPS did something overnight and the person wants it undone. Only Hermes's own chat or an SSH session (`cinnabar-agent undo`) can do it.
- Principle 2 ("the person can … take a session back") holds only on the agent's machine.
- **Fix (pick one, in the ADR and question 1):**
  - (a) A token permission "may list and undo every token's sessions on this installation". Default it on Full, and offer it on Everyday (the phone connector).
  - (b) State plainly that each client undoes only its own work, and that the person reaches other agents' work on the machine's command line. Then reword decision 2 and principle 2.

  (a) keeps the promise. Under (a), a session undone by another token is a step of the undoing token's session, and its record names the session undone.

#### D2. "A creation reverts by id" with no stored contents breaks §4 rule 9, and the revert purges for good. **Major · design** (32, 4; principle 3)
- Today's `revert` removes a created row only while it still holds what the step left: `fits(r)` compares the stored row with `r.after` (`packages/core/src/undo-rows.ts:116-118`, `unchanged` at 56-64). Decision 32 stores "never created rows' contents", so that check has nothing to compare against. A session undo would then remove an agent-created task the person has since retitled or annotated. `createdTasksToRemove` (69-88) protects only tasks with live subtasks.
- A reverted creation is written `removedForGood` (`undoValues`, 94-99): purged, not sent to the Trash. A task the agent made, which the person may have started relying on, can't be got back. That is at odds with principle 3 at the 30-day scale, though fine inside the in-app undo's short window.
- The completion-as-a-unit rule (4) needs to know which rows make a completion: the series id and the copy id are in the step's `completions` (`packages/core/src/tx.ts:29-32`), plus the copy's own tag and value rows. Decision 32's list (token, session, request, time, columns before and after) keeps none of it.
- "Deterministic-id rows only if unchanged since the session ended" needs each row's change time. Core can read it only through `StorageAdapter.columns.changed` (signature `evolu-system-column`, `scripts/arch/signatures.ts:500-509`, used as in `packages/core/src/tasks-view.ts:389`). It is Evolu's hybrid logical clock (HLC) time of the row's last change, which is not the agent's wall clock at session end. A concurrent offline write from a phone whose clock runs behind can carry a time before the session end yet land after it.
- **Fix:**
  1. Keep, for every created row, a digest of its `after` values. Or keep its change time as read right after the commit (a second local write; if that write is lost, fall back to the digest).
  2. Keep each step's `completions`.
  3. Compare a deterministic row's change time with **the change time the step left there** (equality), never with the session end.
  4. Decide, and put to the owner, whether a session undo sends agent-created tasks to the Trash (repairable) or purges them as the in-app undo does. The Trash is the safer fit for principle 3.

#### D3. "The session revert writes through `Tx`" is new code, and as one `Tx` it would throw. **Major · implementation** (Sync impact, 4, 16)
- `revert` writes `ctx.storage.mutate(ops)` directly (`undo-rows.ts:133`), not through `Tx`.
- Reverting a session in one `Tx` writes the same column of the same row once per step that touched it. `Tx.write` throws on "One step wrote … twice, with different values (ADR 157)" (`tx.ts:256-272`).
- Reverting step by step, each step its own commit, makes the undo non-atomic: a crash or a storage fault halfway leaves half a session undone.
- `unchanged` also compares whole column groups, using `r.original[c]` for any group column the step didn't name (`undo-rows.ts:35-39, 56-64`). Decision 32 keeps "the columns the step wrote", so the store must also keep the **before of each touched group's other columns**, or a written `do_date` compares its `do_time` against `null`.
- **Fix:** specify core's `revertSession` as its own operation with its own tests:
  - per row, fold the session's steps into a net change: the first step's before, the last step's after, groups whole;
  - check that net change against the stored row (and D2's change time);
  - write it in one `Tx`, signed by the undoing token;
  - apply the completion-unit rule (4) over the folded rows.

  Correct the Sync impact sentence to match. Unit 7's tests then cover: a row touched by two steps of one session; a row touched by sessions of two tokens; the agent's own later session having changed a row (kept, as rule 9 says). The last case already works with value comparison.

#### D4. `updated_at` isn't a version of what `update_task` writes. **Major · design** (6, 18; lesson 4, lesson 11)
- `tasks_v.updated_at` is the **task row's** Evolu time alone: `coalesce(t.updatedAt, t.createdAt)` (`packages/core/src/tasks-view.ts:389`).
- Tags, options and property values live in `task_tag`, `task_option` and `task_prop`. They move the task row only through `Tx.touch` signing it (`tx.ts:312-314`, from `task-tags.ts:42`, `operations/tags.ts:36,47`).
- `Tx.changed` drops a sign-only write when `updated_by` already names the same device (`tx.ts:356-363`). So a person on the phone who edits a property of a task the phone last signed leaves `updated_at` unchanged, and the agent's stale value overwrites theirs. The stale check misses exactly the edits lesson 4 is about.
- Conversely, writes the model never saw move it: a move or a sibling re-key (`parent_id`/`order_key`), a repair signed `repair`, a completion's `writeDecisions`. The agent gets "changed since you read it" for an unrelated reason. A model that retries the refused call with the fresh `updated_at` learns to skip the check.
- `update_task` takes "several ids" but "the task's `updated_at`": one value for N tasks can't work.
- Evolu's time is milliseconds from the writer's HLC (`node_modules/@evolu/common/src/local-first/Db.ts:1299-1305`, 1733-1736). It must be compared for **equality**, not order ("changed since" invites `>`).
- **Fix (pick one and state it):**
  - (a) Per-field expected values: `update_task({ id, set: { title: "New" }, expected: { title: "Old" } })`, refused field by field. This is precise, needs no change time, and is what C19 first proposed.
  - (b) A per-task version that core computes as the latest change time over the task row **and** its tag, option and value rows. `get_task`, lists and every write's answer return it. `update_task` takes `[{ id, version }]`, compared by equality.

  Either way, exempt `notes_append` and the tag and option deltas, which [AGENT-16] already makes sync-safe. The bulk form must take one expectation per id.

#### D5. The "Inbox only" scope can't hold as written. **Major · design** (12; owner question 2)
- **Which Inbox.** "Checked in core against the task's **own** Inbox". The app's Inbox is the effective one: a subtask follows its parent ([DATA-31]; `packages/core/src/commands/flags.ts:19-29` reads the effective `inbox`). A subtask of an Inbox task would be out of scope by its own flag. Say "effective Inbox", the one the app's Inbox view shows.
- **The token's own work leaves its scope.**
  - A do date takes a task out of the Inbox (ADR 216; `packages/core/src/decisions.ts:50-65`).
  - `create_task` with a date, tags or Someday creates it processed ([AGENT-10], `docs/spec/agent-api.md:40`), so "what it creates goes there" is false for those calls.
  - After a triage step, the task is out of scope: the token can no longer read it, report on it, or undo the session that moved it. An Inbox-only `undo_session` checked "against the task's Inbox before the operation" refuses its own revert.
- **Reads leak.**
  - `query` with `sql_where` may contain `(SELECT … FROM tasks_v …)` ([FILT-18], `docs/spec/filters.md:108`).
  - `list_views` returns both counts of every view. `run_view` runs any view.
  - `list_tags` returns usage across all tasks. `list_trash`, `explain`'s count, and `get_task`'s parent title and subtasks expose more.
  - "Sees only tasks in the Inbox" binds none of them unless each is scoped.
- **Fix:**
  - Build a scoped `tasks_v` for such a token (`tasksViewCtes` with the effective Inbox as a condition). Raw-SQL subqueries may only name `tasks_v`, so they inherit the scope. Scope every count read, or leave counts out for scoped tokens.
  - `undo_session` is exempt from the scope: it only reverts what this token wrote.
  - The token keeps reach to tasks its open session moved out, for the answers and undo.
  - `create_task` under the scope either refuses a do date, tags or Someday, or says the task leaves the scope.
  - Or drop the scope (question 2's other answer). The ADR should show the owner what the scope costs.

#### D6. The version gate has no "latest release" to read and no agent release to install. **Major · design** (27, 26; ADR 219, ADR 240)
- The relay's `/version` answers only `{"protocol":1,"evolu":"<version>"}` (`infra/relay/refusals.ts:16-29`, `infra/relay/README.md:60`), not the app's version.
- The only "latest release" address is the Mac's `<website>/mac/latest.json`. It is checked by Rust (`apps/app/src-tauri/src/lib.rs:175-224`) and built in only from `CINNABAR_UPDATE_URL` in a release build (ADR 219 decision 4: "Nothing in the code names the owner's addresses").
- `npm run release:mac` releases the Mac app. Nothing releases an agent, and ADR 240 decision 2's "native apps released together" doesn't list one. So decision 26's "copies a released version" has nothing to copy, and 27 has nothing to compare with.
- Unsettled:
  - A self-built or forked agent has no address. Is it ungated, as a self-built Mac app "doesn't update itself", or blocked?
  - An unreachable website: does the agent fail open or closed, and for how long?
  - May `undo_session` run while behind? It writes only values the agent wrote or read, and it is how the person repairs a bad session on the day a release comes out.
  - Privacy: a daily request to the project's website (ADR 219 decision 7's wording).
- **Fix:**
  - Amend ADR 240 decision 2 so the agent is released with the native apps from the same commit, as an artifact of `release:mac` or a `release:agent` sharing its refusals.
  - The agent reads the same `latest.json` through an address given at build time (ADR 219's pattern). A build without one says "this copy isn't checked against releases" and doesn't gate.
  - An unreachable address keeps the last known answer.
  - Undo stays allowed while behind.

  Add the open choices to question 6.

#### D7. The step store's storage path: settle "same commit" now, and name its owner. **Minor · design** (32, 29; build units 4, 6)
- Verified in Evolu 8.27.2 (`node_modules/@evolu/common/package.json`):
  - A mutation's local-only changes (a table name starting `_`, `Schema.ts:166`) are applied inside the same `sqlite.transaction` as its synced changes (`Db.ts:1543-1553`, `applyLocalOnlyChange` at 1610).
  - They are exempt from `maxMutationSize` (`Evolu.ts:2059`).
  - The repo already has one such table, `_ui` (`packages/storage/src/evolu/schema.ts:22-30`).
  - The adapter issues one `mutate`'s ops in one microtask as one batch (`packages/storage/src/evolu/adapter.ts:147-159`).

  So the step record can join the step's commit. The "record before, confirm after" fallback, its start-up check, and the spike item for it can go.
- What the code doesn't allow yet:
  - `MutationOp.table` is `TableName`, the 8 synced tables (`packages/storage/src/adapter.ts:13-21`).
  - `checkMutation` reads `SCHEMA[op.table]` and measures every op against the sync limit (`packages/storage/src/schema.ts:133-150`), so it throws on a local table.
  - The SQLite test adapter must model it too.
  - `apps/agent` may not call `storage.query` or `storage.mutate` (signature `storage-outside-core`, `scripts/arch/signatures.ts:549-553`), so `list_sessions`, the `request_id` lookup and the 30-day deletion are core reads and writes.
- **Fix:** decision 32 says "same commit, as a local-only table" and that the storage contract gains a local-table op (both adapters, `checkMutation` exempting it from the sync limit). It names the store's owner in core with a row in `docs/owners.md`, and moves this to unit 4 (D12). Note that `EVOLU_SCHEMA` is shared, so every device's database gains the empty table. That is harmless, but it is a schema snapshot change.

#### D8. What the step store holds: task text of purged tasks, and the retry's "first answer". **Minor · design** (32, 9, 33; [SYNC-09], [TREE-17])
- Before and after values of titles and notes stay 30 days in the agent's database, including those of a task the person then deletes forever. The audit log was cleaned of text (33), but this keeps it.
- The replica holds the same text in plain SQLite, so this is no new exposure class. The purge case is the remaining part of C12.
- "The same id again returns the first answer" (9): the answer text is in no column of 32.
- **Fix:**
  - When a purge reaches the agent, it drops that task's values from its store. This is a local write, so it is outside §4 rule 4.
  - A retry's answer is rebuilt from the stored step through the describer, as `list_sessions` describes at read time. A purged task reads "a task deleted forever".
  - [SYNC-09]'s rewording says the step store holds what the replica holds, for 30 days.

#### D9. Session bookkeeping is under-specified. **Minor · implementation** (3, 4, 10)
- "An undo is itself a step of the session it undoes" conflicts with 3's "consecutive steps". A session that ended hours ago gets a new step, and an undo issued during a new session belongs to both.
- **Fix:** the undo is a step of the current session, recorded as "undid session X". X shows as undone.
- Does the 100-task ceiling (10) apply to `undo_session` of a confirmed bulk session? Say it doesn't: undo is bounded by what was confirmed.
- Midnight "in the home zone" (3): with no home zone set ([AGENT-15]), say what ends the day (the machine's zone).
- Questions 4 and 5 aren't referenced from decisions 9 and 6 as the other questions are. Decisions 32–33 sit between 19 and 20; renumber.

#### D10. "Marked remote" isn't enforced. **Minor · implementation** (12, 21, 23)
- A token is marked remote by the person, and nothing stops a Full token from being pasted into the phone's connector.
- The service can tell a tunnelled request: it arrives with the listed public `Host` (21), since cloudflared connects from 127.0.0.1.
- **Fix:** a request whose `Host` is the public name must carry a token marked remote, or it is refused. The README warns not to rewrite `Host` to localhost in the tunnel (`httpHostHeader`), which would hide it.

#### D11. Linux file ownership and the CLI's privilege. **Minor · implementation** (13, 24, 25, 33; C16's remainder)
- On the VPS the service runs as `cinnabar-agent`, and its settings (token hashes), step store, audit log and phrase belong to it.
- `cinnabar-agent token add|set|remove` and `forget`, run by the person, need `sudo -u cinnabar-agent` or a call to the running service. Say which.
- The token file a client reads (Claude Code's) is mode 0600 and owned by that client's user. The service's files are 0600 or 0700 and owned by `cinnabar-agent`.

#### D12. Build order: the runner before the store, unit 5's release, the footer. **Minor · implementation** (build order)
- Unit 4 builds the step runner, which per 32 writes the step record in the same commit, but 32 leaves the store's form to unit 6. Move the local table, the storage contract change (D7) and the store's core owner into unit 4. Unit 6 keeps the reader, retention and `list_sessions`.
- Unit 5 waits on App Store review. Mark it off the critical path: units 6–7 don't need it. Until the release, `get_task`'s `cinnabar://` link opens nothing on older native apps, so return it only when the release is out, or say so.
- Decision 1's footer ("Changed by Hermes · agent") changes [UI-05]'s worded example (`docs/spec/ui.md:25`), and no unit carries that change. Older apps will show `agent:Hermes` raw. Add it to unit 1 or unit 4.

---

### Part 3: owner questions missing from the ADR's list

1. **Whose sessions a token may undo** (D1): only its own, or, for a token given the right (say Full, or the phone's), every agent's on that installation? This decides whether the phone can take back Hermes's overnight work.
2. **What undoing an agent's session does to tasks it created** (D2): send them to the Trash (recommended: repairable, as principle 3 asks), or delete them for good as the in-app undo does.
3. **Stale edits, which form** (D4): refuse field by field against the values the agent read (recommended: exact, no clocks), or by a per-task version over all of a task's rows.
4. **An Inbox-only agent's triaged tasks** (D5): once its own step dates a task out of the Inbox, may it still see and undo it in that session (recommended), or does it lose it at once? And may it create a dated task at all?
5. **The agent in the release set** (D6): released with the Mac and phone apps from one commit (recommended, amending ADR 240). If the release check can't be reached, does it keep writing on its last answer (recommended), or stop? May it still undo while behind (recommended: yes)?
6. **Agent memory of deleted-forever tasks** (D8): when you delete a task forever, does the agent's 30-day store forget its text at once (recommended)?

---

### Level summary

| Finding | Severity | Level |
|---|---|---|
| D1 | major | design |
| D2 | major | design |
| D3 | major | implementation |
| D4 | major | design |
| D5 | major | design |
| D6 | major | design |
| D7 | minor | design (text: drop the fallback) |
| D8 | minor | design (text) |
| D9–D12 | minor | implementation |

**Verdict:** six design-level findings remain: D1, D2, D4, D5 and D6 are major; D7 and D8 are minor text fixes. Each is a bounded change to one or two decisions plus an owner question, not a rethink. Revise decisions 2, 4, 6, 12, 27 and 32, add the six questions, and run one more short round. After that, what remains (D3, D9–D12) can be settled in the build plan.

---

## ADR 250 (Phase 8, the agent): critique round 3

An adversarial review of the third version of `docs/adr/250-the-agent-phase-8-design.md`, which is still proposed and untracked. The owner's new shape: the agent is a device of the account, with presets, an hourly ceiling per token, retry ids, a version gate set off by data, and an undo of each token's last 50 steps (up to 24 hours) through the app's revert. I checked every code claim against the tree at 299b05b0 plus the working copy. Paths are relative to the repo root.

**Summary.** Dropping session undo, the scope and the journal closes or makes moot most of round 2. The new design's centre is the undo, which reuses the app's `revert`. That is the right owner, but `revert` was built for a short undo on one device. It is now asked to hold for 24 hours across restarts, which exposes four problems:
- A created task's tags and values are invisible to the undo's "changed since" check, and an undone creation is purged for good (E1).
- Undoing a completion after the series moved on tears it apart (E2).
- The 50-step depth can be used up well inside an hour while the agent stays under its ceiling (E3).
- The stored change sets need commit and versioning work that `revert` doesn't offer (E8).

The ceiling is advisory, because the agent can pass `confirm: true` itself (E4). The version gate asks readers for something they can't say, and it blocks the undo exactly when it is needed (E5, E6). Principle 4 claims more than the tools keep (E7).

**Verdict: not ready for the owner.** Seven design-level findings remain: E1 to E7, each a bounded change to decisions 8, 9 or 11, principle 4 or a spec rule, and each with an owner question. E1 and E2 are also bugs in today's app at its own scale, so fixing them in core helps both. One more short round, limited to decisions 8, 9 and 11 and principle 4, should leave only implementation-level findings.

---

### Part 1: round-2 findings against this version

| # | Finding (short) | Status | What is left |
|---|---|---|---|
| D1 | The phone can't undo another token's session | **Closed** (option b chosen) | Decision 9: "A token undoes only its own steps", and the person uses `cinnabar-agent undo --token` on the agent's machine, or asks the client that made the steps. Principle 4's "by the person" now means "through that client or the agent's machine". E7 asks for that to be said. |
| D2 | A creation reverted without its contents; purge for good; the completion unit; change times | **Partly** | Contents: closed, because the stored change set keeps `r.after` and `revert` compares it for creations too (`packages/core/src/undo-rows.ts:113-116`, `fits` applied to `r.created` rows). Change times: moot (comparison by value). **Open:** an undone creation is still purged for good, at odds with principle 4 (E1). A task's tag, option and value rows are not compared (E1). The completion-as-a-unit rule was dropped, so the tear is back (E2). |
| D3 | Session revert "through `Tx`" would throw | **Moot as stated; a smaller form remains** | No session fold is needed. `undo n` over several steps still needs either n separate commits or a fold, and `revert` writes its own `storage.mutate` (`undo-rows.ts:133`), so the list update can't share its commit (E8). |
| D4 | `updated_at` isn't a version | **Closed (option a); details open** | Decision 4 takes per-field expected values. Not yet said: deltas carry no expectation, the stored form compared for dates and repeats, one expectation per id, and notes by digest (E10). |
| D5 | The Inbox-only scope can't hold | **Moot** | The scope was dropped, and "Not chosen" says why. |
| D6 | No "latest release" and no agent release | **Partly** | "Latest release": moot, since the gate is set off by data and works offline and for forks. **Open:** nothing releases or updates an agent (decision 20 still "copies a released version"), ADR 240 isn't amended, and whether undo runs while gated isn't said (E6). |
| D7 | Store's storage path and owner | **Closed** | Decision 15 settles on the same commit in a `_` table, with the storage contract growing. Left for the plan: the SQLite test adapter's local table, a row in `docs/owners.md`, and the `inTx` hook (E8). |
| D8 | Task text of purged tasks; the retry's answer | **Mostly closed** | The window fell from 30 days to 24 hours, and the answer is kept (decision 10). A purged task's text lives on for up to 24 hours in the undo list (`RowChange.original` holds every column, `packages/core/src/tx.ts:63-72`) and in retry answers. [SYNC-09]'s rewording should say so (E12). |
| D9 | Session bookkeeping | **Moot / closed** | No sessions. "Undo isn't counted" (decision 8). Decisions are numbered in order. Question 6 still isn't referenced from decision 4 (E15). |
| D10 | "Marked remote" isn't enforced | **Open** | Unchanged. Decision 21's "judges a request by its token alone, never a proxy's header" now reads as ruling out D10's `Host`-based check (E13). |
| D11 | Linux file ownership and the CLI's privilege | **Open** | Unchanged, and wider now that the CLI also undoes (E14). |
| D12 | Build order | **Closed** | The local table and the runner are both in unit 4. Links moved to unit 9, off the critical path. The footer's [UI-05] mark is in unit 1. |

**Tally:** closed or moot: D1, D5, D7, D9, D12 (D4 closed in shape). Partly: D2, D3, D6, D8. Open: D10, D11.

---

### Part 2: new findings

#### E1. Undoing a creation ignores the task's tag, option and value rows, and purges for good. **Major · design** (decision 9, principle 4; [CMD-15])

**Evidence.**
- `revert` decides whether a created task "changed since" from the task row's compared columns alone (`undo-rows.ts:113-117`). `updated_by` is excluded (`comparedColumns`, `undo-rows.ts:35-38`).
- A person who adds a tag, an option or a property value to that task writes rows in `task_tag`, `task_option` and `task_prop`. These rows are not in the step's set. They reach the task row only through `Tx.touch`, which writes `updated_by` alone (`tx.ts:311-314`).
- So the task still "fits". `createdTasksToRemove` keeps it only for a live subtask (`undo-rows.ts:72-91`).
- The undo then writes `removedForGood` (`undo-rows.ts:94-99`, `lifecycle.ts:29-31`): purged, never in the Trash, and the person's tag and value rows are orphaned on a task that is gone.
- Even an untouched created task is purged for good. Principle 4 says "No tool deletes forever", yet `undo` is in Capture, the safest preset that writes.

**Why it matters now.** The app has the same flaw, but its undo usually follows within seconds. Over 24 hours, "the agent made it this morning, I tagged it, then asked the agent to undo its last 5 steps" is ordinary use.

**Fix.**
1. In core's `revert`, for the app and the agent alike: a created task is kept when any live `task_tag`, `task_option` or `task_prop` row of it exists that the step didn't create. Amend [CMD-15] and add a test.
2. Decide what an agent's undo of a creation does: send the task to the Trash (recommended: `restore_task` repairs it, which meets principle 4), or purge it as ⌘Z does. Add this to the owner's questions.

#### E2. Over 24 hours, undoing a completion tears a series apart. **Major · design** (decision 9; [DATA-57], [DATA-58], [DATA-60])

**Evidence.**
- `revert` judges each row on its own. [DATA-60] says an undone completion "puts back its dates … (a row another device changed since is kept …) and removes the copies it wrote" (`docs/spec/data-model.md:202`).
- Take a daily series that the agent completed at 09:00. The person completes the next occurrence on the phone at 08:00 the next day. Then the agent undoes its last steps.
- The series row changed since, so it is kept, still advanced. The agent's done copy, `task_done:<series>:<date>` (deterministic, [DATA-57]), is unchanged, so it is purged for good.
- Result: occurrence N is neither done nor pending, and the Logbook loses it. This is round 1's C6, back because decision 9 reuses `revert` as it is.
- The step's `completions` (`tx.ts:29-32`) do name the series and copy pairs. `revert` ignores them, and `only()` drops them (`undo-rows.ts:104`).
- Build unit 6 lists "undoing a completion after the series moved on" as a test but doesn't say what outcome it expects.

**Fix.** Decide the rule and write it into [DATA-60] for every device (recommended): a copy the step wrote is kept, and stays done, whenever its series row is kept. Then the occurrence stays in the Logbook and the series stays where it is. `revert` reads pairs from `set.completions`, so the persisted set must keep `completions` (E8). Add a sync test for it.

#### E3. The 50-step depth runs out inside an hour, under the ceiling. **Major · design** (decision 9, decision 8, owner question 2)

**Evidence.**
- The ceiling is 100 tasks an hour. An agent that changes one task per step (most tool calls) can make 100 steps an hour without meeting it.
- Step 1 falls off the 50-step list by step 51, which can be minutes later. So "up to 24 hours" is really "the last 50 calls".
- The bad step the person notices at lunch is gone by then, and with it principle 4's only repair for overwritten notes, deleted views and merged tags (E7).
- B-228's "undo what the agent did" is claimed as settled, but it holds only for short bursts.
- The app keeps 200 steps (`packages/core/src/commands/undo.ts:31`).

**Fix.** Bound the list by age and size rather than by count:
- keep every step of the last 24 hours, up to a byte budget (for example 50 MB per token);
- refuse new writes while the budget is full ("undo history full: take back or wait"), or drop the oldest and say so in `get_context`;
- at minimum, depth ≥ ceiling × 24 h ÷ tasks per step.

Put the choice in question 2.

#### E4. `confirm: true` makes the ceiling advisory, and it collides with `delete_tag`'s `confirm`. **Major · design** (decision 8, decision 4)

**Evidence.**
- Decision 8: "the same call with `confirm: true` goes ahead". The model that misunderstood is the same model that confirms.
- Principle 3 names two threats: a misunderstanding, and text another device wrote, which is prompt injection. Both lead the model to confirm, and injected text can simply say "pass `confirm: true`". A model can also send `confirm: true` on every call before any refusal.
- `delete_tag` already uses `confirm` with another meaning ("without `confirm`, writes nothing and says how many tasks"). One flag passes both checks, so confirming a tag deletion also lifts the ceiling.

**Fix.** Pick one, and put it to the owner:
- (a) **A hard ceiling** (recommended for remote tokens): over it, writes are refused until the hour rolls or the person raises it with `cinnabar-agent token set`.
- (b) **A confirm bound to the refusal:** `confirm_count: <n>` must equal the count the refusal named for this exact call, so a confirm sent in advance never works, plus a hard cap (for example 5× the ceiling) that no confirm passes.

Rename `delete_tag`'s flag, or bind it the same way. The ADR should state plainly what the ceiling protects against.

#### E5. The version gate asks readers for something they can't report. **Major · design** (decision 11)

Decision 11 says readers report "a setting key, a kind of value, a view option, a status or a column this version doesn't know". Each of the five fails in its own way:
- **Columns and tables never reach core.** Evolu sends a change for a column or table its schema lacks to `evolu_message_quarantine` (`node_modules/@evolu/common/src/local-first/Db.ts:1126-1137`, `validateColumnValue`). Core sees only the schema's columns. Reporting them needs a new storage-contract read: a count of quarantined changes, which is an Evolu detail kept behind the adapter.
- **Newer and damaged can't be told apart.** A refused value reads as unset whether it came from a newer version, an import or damage (`packages/core/src/settings.ts` `usable`: "left by sync, an import or a newer version"). Status, view options and value kinds behave the same way (§4 rule 3). One damaged row would gate the agent forever.
- **Old keys read as unknown.** A key that an earlier version wrote and this one dropped, such as a chip row for a field since removed (`codecOf`, `settings.ts:82-92`), stays in synced data for good. A gate on "a key no reader reads" then fires on old data, not new.
- **The gate is too eager.** Under ADR 240 decision 4, every native release that adds a harmless setting stops every agent from writing until someone updates it by hand (see E6).

**Fix.** Gate what the agent touches, not the whole account:
- The step runner refuses a step that reads or writes a row whose stored form a reader couldn't use: an unknown status, an unknown view option on the view it updates, an unknown value kind on the task it writes. Newer and damaged then needn't be told apart: both are "not this version's to write".
- Repairs skip such rows, which they mostly do already.
- A short catalogue of settings the agent's decisions depend on (week start, workdays, time format, the home zone) gates globally when one is unreadable.
- Unknown setting keys and quarantined changes are reported in `get_context` and do not gate.
- Say this in decision 11. Build unit 4's "unknown to this version" report becomes per-row.

#### E6. A gated agent can't undo and has no way to be updated. **Major · design** (decisions 11, 20, 9; D6's remainder; ADR 240)

**Evidence.**
- Decision 11 refuses all writes when gated. `undo` is a write, and so is `cinnabar-agent undo`. The day the person updates their apps (perhaps because of what the agent did), the agent can no longer take its own steps back.
- Undo is safe while gated. It writes only values the step read or wrote, and keeps any row changed since. A newer version's rewrite of a row is such a change, so it is kept.
- Decision 20 says the install "copies a released version", but nothing releases an agent. `release:mac` and ADR 240 decision 2's set don't include one. No decision says how a gated agent is updated.

**Fix.**
- Exempt `undo`, both tool and CLI, from the gate.
- Amend ADR 240 decision 2 so the agent is released with the native apps from one commit, and decision 4 so the agent counts among "older apps".
- Name the update path: `cinnabar-agent update`, or a re-run of the install, as the relay's install does.
- Owner question: does an agent upgrade itself (recommended: no, the same as a self-built Mac app), and what does its refusal tell the person to run?

#### E7. Principle 4 claims more than the tools keep. **Major · design** (principle 4, decision 6, the Organiser preset)

**Evidence.** "Nothing an agent does is beyond repair by the person" holds only while the step is in its token's undo list (E3) and its rows are as left. Beyond that:
- `update_task` with `notes` replaces text that nothing else keeps.
- `delete_view` writes `isDeleted: 1`, and views have no Trash (`packages/core/src/operations/views.ts:165-168`).
- `delete_tag` and `rename_tag` with merge remove tag rows across every task, the Trash included (`operations/tags.ts:22-49`, `tags.ts:93-100`). After a merge, which tasks had the old tag is gone.
- `update_property` relabels options.
- An undone creation is purged (E1).

Also, the person can repair only through the client that holds the token, or a shell on the agent's machine (D1, option b). Principle 2 says the person's phone can't.

**Fix.**
- Reword principle 4: "…beyond repair through its token's undo while the step is kept (decision 9); after that, a task's repair is by hand, and these are lost: replaced notes, a deleted view, a deleted or merged tag."
- Then put to the owner:
  - should `notes` replacement be Organiser-only, leaving Assistant with `notes_append`?
  - should `delete_view` and `delete_tag` need the person's say-so (E4 (a))?
  - or is it enough to keep those steps in the undo list for the full 24 hours, which E3's fix gives?

#### E8. Persisting change sets and replaying them through `revert` needs core work the ADR doesn't list. **Major · implementation** (decisions 9, 14, 15)

The answer to the brief's question is yes, a change set can be stored and replayed:
- `ChangeSet` is plain data: `forward: MutationOp[]`, `rows: RowChange[]` and `completions`.
- Every value is a `SqlValue`, which is `string | number | null` (`packages/storage/src/adapter.ts:4-5`), so it round-trips through JSON.
- `revert` needs only storage, the clock and `ctx.device` (`undo-rows.ts:111-135`).
- Evolu applies `_` tables in the same SQLite transaction as synced changes (`Db.ts:1543-1553`) and exempts them from `maxMutationSize` (`Evolu.ts:2060`).
- The Node replica opens the same `EVOLU_SCHEMA` (`packages/storage/src/evolu/open.ts:85`), which already has `_ui` (`packages/storage/src/evolu/schema.ts:29`).

What it needs:
1. **Shared commit.** `inTx` calls `storage.mutate` itself, and so does `revert` (`undo-rows.ts:133`). The runner can't add "append this step" or "remove the undone step" to that commit without a change: `inTx` would take extra local ops, or `revert` and `inTx` would return their ops for the runner to commit. The ceiling check (decision 14, "before the operation") also needs the change set first, and the set is known only after `writeCompletions` (`tx.ts:43-58`). So the runner must plan, check, then commit or abandon.
2. **`undo n` atomicity.** Reverting n steps in one commit needs each `revert` to see the previous one's writes. `storedNow` reads storage (`undo-rows.ts:42-52`). Either run n commits and say it isn't atomic (each step's list removal in its own commit, so a crash leaves a consistent list), or fold the reverts (D3's fold).
3. **Versioned stored sets.** A set stored by agent version N and replayed by N+1 after an update can name columns N+1 renamed. Stamp each stored step with `APP_VERSION`, read it through a tolerant reader (lesson 6), and refuse a step that names an unknown column instead of writing it (round 1's C7).
4. **Keep `completions` in the stored set** for E2. `only()` drops them today.
5. **Size.** `RowChange.original` is every column of every touched row (`tx.ts:69-71`). One `rename_tag` over 2,000 tasks stores about 6,000 row changes with titles and notes, several MB per step. Fine on disk, but measure it in unit 6 and keep one row per step, not one blob per token.
6. **Tests.** The SQLite test adapter must model the local table, and `checkMutation` must stop measuring it against `MAX_CHANGE_BYTES` (`packages/storage/src/schema.ts:133-150`).

#### E9. What the ceiling counts, and where the count lives. **Minor · implementation** (decisions 8, 15)

**Counting.** "Tasks its writes changed" must be derived from the change set, as `keptSummary` maps rows to tasks (`undo-rows.ts:164-173`). That leaves choices to state:
- Done copies (one, plus one per copied subtask, [DATA-56]) and siblings re-keyed by a move (`rekeyTwins`) are new or changed task rows. Count them, or count only tasks named and tasks created.
- `rename_tag` and `delete_tag` touch every task with the tag, Trash included, so they are counted (`operations/tags.ts:36,47`).
- View and property tools change no task and count 0, though `update_property` relabels what 2,000 tasks show. That may be acceptable for Organiser, but say so.

**Storage.** Decision 15 keeps the undo list and retry answers, but not the hour's count. The undo list can't stand in for it: it holds 50 steps, and undone steps leave it, so a count derived from it drops after an undo. Keep a per-token rolling count in the local table so it survives restarts.

#### E10. The stale-edit check, per field. **Minor · design (text) and implementation** (decision 4, question 6)

**Design (text):**
- Deltas carry no expectation: tags `{add, remove}`, multi-select `{add, remove}` and `notes_append` ([AGENT-16], `docs/spec/agent-api.md:46`).
- An expectation on the whole tag list would refuse the agent's add whenever another device added a different tag. That defeats the deltas' sync safety.

**Implementation:**
- `expected` is the stored form `get_task` returns, never a phrase. A date group is compared whole (date, time, zone, instant), canonical JSON through `sameValue`. A repeat is compared as stored, since two stored rules can read as one phrase.
- A single select is compared by option id, not label.
- Inbox and Someday are compared as the task's own value, not the effective one.
- `notes` uses a digest from `get_task`, so the model needn't echo long text.
- `updateTasks` takes one patch for many ids (`packages/core/src/operations/tasks.ts:322-327`). The runner checks per-id expectations before calling it, and one stale id refuses the whole call, as decision 4 says.

#### E11. Retry ids against refusals and confirms. **Minor · implementation** (decisions 10, 8, 4)

If the answer kept for a `request_id` includes refusals, then:
- a retry with `confirm` (E4) is answered with the stored refusal and writes nothing;
- so is a call resent with fresh `expected` values.

**Fix.** Keep an answer only for a step that wrote. Key it by (token id, `request_id`), and refuse a reused id carrying different arguments ("this id was used for another call").

#### E12. Sync impact and context sentences that aren't accurate. **Minor · design (text)** (Sync impact, decision 19, decision 9; ADR 240)

- "Nothing new is synced": decision 19 adds a synced setting, the home time zone. `agent:<name>` in `updated_by` is a new form older apps show raw until unit 1 ships.
- Decision 19 says the home zone "ships on the web app without a native release". ADR 240 decision 4 says a new setting waits for a native release that reads it. Either argue the exception (no older reader decides differently) or follow the rule.
- "The app's short session": the app's stack holds 200 steps with no time limit for the life of the process (`undo.ts:31`, `apps/app/src/state/undo-history.ts:8-15`, `apps/app/src/store-foundation.ts:74`). A Mac or web app left open for days already has a long window. What is new for the agent is persistence across restarts and versions (E8) and several clients. This also means E1 and E2 are bugs in today's app.
- [SYNC-09]: say that the undo list and retry answers hold task text for up to 24 hours, purged tasks included (D8).

#### E13. "Marked remote" is still a label (D10). **Minor · implementation** (decisions 6, 21)

A tunnelled request arrives with the listed public `Host`. Refuse it unless the token is marked remote. Reword decision 21's "judges a request by its token alone, never a proxy's header" to "never by a proxy's identity headers", so the `Host` check isn't ruled out. The README should warn against rewriting `Host` in the tunnel.

#### E14. The CLI and the running service share one replica (D11). **Minor · implementation** (decisions 1, 9, 23)

`cinnabar-agent undo` and `token add|set|remove` must reach the token store and the undo list. These live in the service's database, owned by `cinnabar-agent` on Linux.

Two processes opening one Evolu database is untested here. The Node replica's lock manager is per process (`open.ts:94`), and Evolu's clock and history assume one writer. So:
- the CLI talks to the running service over a local admin socket, owned by the service's user and reachable only by the person;
- or it refuses while the service runs.

Name the CLI's privilege (`sudo -u cinnabar-agent`, or socket permissions) and the file modes. Token names must be unique per installation, since `agent:<name>` is what the footer and filters show.

#### E15. Cross-references and claims. **Minor · design (text)**

- Question 6 (stale edits) isn't referenced from decision 4, as the other questions are from their decisions.
- "Settles B-228": B-228 asks to revert "everything this agent did in that session". After E3 it is settled only as "its last steps within 24 hours". Say so, so the backlog entry closes honestly.

I checked the counts and they hold:
- 8 reads plus 16 writes is 24. Capture 2, Assistant 8 and Organiser 6, plus the 8 reads, is 24. The table agrees.
- The decision cross-references (6 → 21, 7 → 20, 10 → 15, 22 → 26, the build units' numbers) resolve.
- Build order: the runner (14) and the local table (15) are both in unit 4, ahead of the writes in unit 6. Unit 4 should also carry E1, E2 and E8's `revert` and `inTx` changes, since they change the app's undo.

---

### Part 3: owner questions missing from the ADR

1. **An undone creation** (E1): when an agent undoes a step that created a task, does the task go to the Trash, where you can restore it (recommended), or is it deleted for good as ⌘Z does today?
2. **An undone completion after the series moved on** (E2): keep the done copy, so the occurrence stays in the Logbook and the series stays where it is (recommended, for the app too), or remove it as today?
3. **How far back undo reaches** (E3), replacing question 2: every step of the last 24 hours within a size budget (recommended), or the last N steps. If N, N must be at least what an agent can do in a day under its ceiling.
4. **Going past the ceiling** (E4): only you can raise it, from the agent's machine (recommended at least for remote tokens), or the agent may confirm with the exact count, under a hard cap.
5. **What a gate stops** (E5): only writes to rows the agent can't fully read, plus a short list of settings it relies on (recommended), or every write whenever anything unknown is found.
6. **Updating a gated agent** (E6): released with the native apps from one commit (amending ADR 240), updated by a command you run (recommended), with undo still allowed while gated (recommended).
7. **Losses beyond undo** (E7): should replacing notes, deleting a view and deleting or merging a tag stay in the Organiser preset as they are, or need your say-so, with Assistant keeping only `notes_append`?

---

### Level summary

| Finding | Severity | Level | Decision |
|---|---|---|---|
| E1 | major | design | 9, principle 4, [CMD-15] |
| E2 | major | design | 9, [DATA-60] |
| E3 | major | design | 9, 8, question 2 |
| E4 | major | design | 8, 4 |
| E5 | major | design | 11 |
| E6 | major | design | 11, 20, 9; ADR 240 |
| E7 | major | design | principle 4, 6 |
| E8 | major | implementation | 9, 14, 15 |
| E9 | minor | implementation | 8, 15 |
| E10 | minor | design (text) and implementation | 4 |
| E11 | minor | implementation | 10 |
| E12 | minor | design (text) | Sync impact, 19 |
| E13 | minor | implementation | 6, 21 |
| E14 | minor | implementation | 1, 9, 23 |
| E15 | minor | design (text) | 4, Amends |

**Verdict: not ready for the owner's acceptance.**
- E1 to E7 are design-level, each with an owner question above.
- E10, E12 and E15 are short text fixes.
- E8, E9, E11, E13 and E14 can be settled in the build plan.

No finding needs a rethink of the shape the owner chose. All of them sharpen decisions 8, 9 and 11 and principle 4, and E1 and E2 fix the app's own undo along the way.

---

## ADR 250 (Phase 8, the agent): critique round 4

This round reviews the fourth version of `docs/adr/250-the-agent-phase-8-design.md` (proposed, untracked). It is narrow: round 3's E1–E15 are checked against the revision, and only the revised parts are checked for new problems. Code was checked at 299b05b0 plus the working copy, and paths are relative to the repo root. The repo was not modified.

**Summary.** The revision closes or settles in shape almost all of round 3. E4, E6 and E13 are closed. E1, E2, E5 and E9 are closed in principle, with details left for the build plan. One new problem is design-level. Decision 9 sends an undone creation to the Trash "for the app's ⌘Z too". This changes a deliberate rule from ADR 080, and it applies to done copies as well. That in turn breaks complete → ⌘Z → complete on a repeating task: the second completion writes no done copy, so the occurrence is missing from the Logbook (F1). The fix is a bounded text change, plus one owner question. Everything else is implementation-level or a one-line text fix.

---

### Part 1: round 3's findings against this version

| # | Finding | Status | What is left | Level of the rest |
|---|---|---|---|---|
| E1 | An undone creation is purged, and the person's tags and values are ignored | **Closed in intent**, with new trouble | The Trash fixes the purge and keeps the person's added rows: they stay live on a trashed task and come back with *Restore*. Three things are left. The step's own created `task_tag`/`task_prop`/`task_option` rows are still removed row by row by `revert` (`undo-rows.ts:94-99`, `removedForGood` on every created row), so a restored task has the person's later tags but not the ones it was created with. The change reaches the app's ⌘Z and done copies (F1). And the Amends list doesn't carry it (F1). | F1 is design-level. The created child rows are implementation-level (F6). |
| E2 | Undoing a completion after the series moved on tears it apart | **Closed in principle** | The rule names "the series and its done copy". It leaves out the subtasks reset with the series and their copies ([DATA-56]), and the other direction: a copy changed since while the series still fits (F2). The rule can be detected from the stored set (F2). | Design text, one sentence in [DATA-60]. Settle it in unit 4's spec edit. |
| E3 | 50 steps run out within an hour | **Mostly closed** | 1,000 steps against a ceiling of 100 tasks an hour, with single-task steps, is about 10 hours, not 24. View and property steps count 0 tasks, and `token set --ceiling` can raise the rate. There is no size budget per step. "Every step of the last 24 hours" is not true at the cap (F7). | Implementation, plus one honest clause in question 2. |
| E4 | `confirm: true` makes the ceiling advisory, and it collides with `delete_tag` | **Closed** | There is no confirm flag on the ceiling now. Only an elicitation answer lets a write through, and a client without elicitation is refused. `delete_tag`'s `confirm` no longer collides. Left: how far a client's answer can be trusted, binding the answer to the call, and the spike not testing elicitation (F4). | Design text for the trust claim. The rest is implementation. |
| E5 | The gate asks readers for what they can't report | **Closed in shape** | The global gate now fires only on quarantine. Rows are refused one by one, unknown settings gate nothing, and damaged values are refused like newer ones. Left (F5): the quarantine table also holds clock-drift and local-table rows; core can't read Evolu's table without a storage-contract read; view readers can't detect "unknown keys" today; and the app's own status repair already rewrites a newer status. | Implementation. |
| E6 | A gated agent can't undo and can't be updated | **Closed** | Undo is exempt. The agent ships in ADR 240's release set (Amends). The README says how to update. Not named: the update command itself (a re-run of the install, as the relay does). | Implementation. |
| E7 | Principle 4 claims more than the tools keep | **Partly closed** | Principle 4 is now scoped to the undo window. It says what is lost after that "is repaired by hand": a replaced note's text and a deleted view can't be repaired by hand, only re-entered from memory. It says "an undone creation goes to the Trash", but views have no Trash: an undone `create_view` is deleted. Question 7 covers deleting views and tags. Making note replacement Organiser-only, leaving Assistant with `notes_append`, isn't asked. | Design text, minor (F8). |
| E8 | Storing change sets and replaying them needs core work | **Partly closed** | Decision 15 gives `inTx`/`revert` a hook so the list's row shares their commit. Steps are stamped with a version. `undo n` is "each its own step", which settles atomicity. Still unstated: plan → check the ceiling → commit or abandon (decision 14 still says "before the operation", but the count is known only from the planned set); what replay does with a step from an older version (unit 6 tests it without saying the expected outcome); a hard-delete op in `MutationOp` for local rows (Evolu deletes local rows for real only on `isDelete`, `node_modules/@evolu/common/src/local-first/Db.ts:1616-1620`); the test adapter's local table; and `checkMutation`'s size exemption. | Implementation. |
| E9 | What the ceiling counts, and where | **Closed** | Decision 8 states the counting rules and keeps the count in the local table. Decision 15's heading lists only "the undo list and retry answers", so add the count there. Does an undo give back the count? Not stated. | Implementation, plus a text nit. |
| E10 | Stale-edit details | **Mostly closed** | Deltas carry no expectation, the notes go by digest, and there is one expectation per task. It now reads "the field as `get_task` returned it", which is the readable form (decision 13: a repeat as a phrase, option labels, times with their zone), not the stored form. That is lossy but conservative. Still to say: whether Inbox and Someday compare the task's own value or the inherited one, since `get_task` returns both. | Implementation. |
| E11 | Retry ids against refusals | **Partly closed** | "A refusal is not kept" is closed. Not stated: keying by (token id, `request_id`), and refusing a reused id that comes with different arguments. | Implementation. |
| E12 | Inaccurate Sync-impact and context sentences | **Partly closed** | The home zone is now in Sync impact and follows ADR 240 decision 4 (decision 19). Still there: "against the app's short session". The app's stack holds 200 steps for the life of the process (`packages/core/src/commands/undo.ts:31`). [SYNC-09]'s rewording doesn't say that undo lists and retry answers hold task text for up to 24 hours. Older apps show `agent:<name>` raw until unit 1's footer mark reaches them. The revert change adds a stored state, a trashed creation (F1), which Sync impact doesn't mention. | Text, minor. |
| E13 | "Marked remote" was only a label | **Closed** | Decision 21: "A request arriving on a listed public host may use only a token marked remote … never decided by a proxy's header." The README's warning against rewriting `Host` is a detail for the build. | Implementation. |
| E14 | The CLI and the service share one replica | **Partly closed** | Decision 23: the CLI asks the running service for anything that reads or writes the account, so there is one process. Not named: the channel (an admin socket and its permissions), the Linux privilege for editing the service's settings (`sudo -u cinnabar-agent`), and unique token names. | Implementation. |
| E15 | Cross-references and claims | **Open** | Decision 4 still doesn't point to owner question 6, and decisions 4 and 6 don't point to question 7. The Amends line still "settles … B-228" unqualified. B-228 asks to undo "everything this agent did in that session" (`docs/backlog.md:23`), and the design gives the token's last 24 hours or 1,000 steps. | Text, minor. |

**Tally.** Closed: E4, E6, E9, E13. Closed in principle or shape: E1, E2, E5. Mostly or partly closed: E3, E7, E8, E10, E11, E12, E14. Open: E15, which is text only. None of what is left is design-level except E1's spread into F1.

---

### Part 2: new findings in the revised parts

#### F1. "An undone creation goes to the Trash" for the app's ⌘Z reverses ADR 080, sends done copies to the Trash, and loses the occurrence on complete → ⌘Z → complete. **Major · design** (principle 4, decision 9, unit 4; [CMD-15], [DATA-37], [UI-63], [DATA-57], [DATA-60], ADR 080)

**Evidence.**
- **What the app does today, by design.** `revert` writes `removedForGood` for every created row (`packages/core/src/undo-rows.ts:94-99`). `removedForGood` purges the row and marks it `creation_undone` (`packages/core/src/lifecycle.ts:26-31`). The spec says so explicitly:
  - [CMD-15]: "Undoing the creation of a task removes it for good: it never appears in the Trash or an export" (`docs/spec/commands.md:126`).
  - [DATA-37] (`docs/spec/data-model.md:57`).
  - [UI-63]: "A task whose creation was undone never appears in the Trash" (`docs/spec/ui.md:109`).

  This is ADR 080's deliberate choice, not a fault. The ADR calls both of its rules faults "fixed in core's revert for the app's ⌘Z too". The completion one is a fault (E2). The Trash one is a change of behaviour. Yet the Amends line lists only [DATA-60], not ADR 080, [CMD-15], [DATA-37] or [UI-63], and no owner question covers it.
- **Done copies are created rows.** An undone completion today "removes the copies it wrote" ([DATA-60]). Under decision 9 as written, every ⌘Z of a repeating task's completion would put its done copy in the Trash. `listTrash` lists every trashed task, with no exception for copies (`packages/core/src/trash.ts:41,69`). In the app that means a Trash row, "Water plants", after each undone completion.
- **Complete → ⌘Z → complete loses the occurrence.** `done-copy.ts:44-46` leaves alone "a copy this device has in the Trash or deleted forever, not one whose creation an undo removed". A copy the undo sent to the Trash is not marked `creation_undone`, unless the build keeps the mark, and the ADR says nothing either way. Then completing the same occurrence again moves the series forward and writes no copy (`done-copy.ts:71`). The occurrence is missing from the Logbook. Pressing X, then ⌘Z, then X again is ordinary use.
- **The mark's other readers.** If the mark is kept on a trashed creation to avoid that, a merge import counts the row as missing and brings it back alive (`packages/core/src/operations/import.ts:68`, [EXP-05]). That is a new combination of stored state (in the Trash and marked) for older apps to read.
- **Tests change.** Build unit 4 says "The app moved onto them, its tests unchanged". `packages/core/src/done-copy.test.ts:174` ("undo removes the copy with its rows"), `packages/core/src/series-subtasks.test.ts:190` ("removes every copy"), `tests/sync/undo.test.ts` and `tests/e2e/trash.spec.ts` assert today's behaviour.
- **The cost in the app.** ⌘Z right after a mistyped quick entry now leaves a task in the Trash. ADR 080 chose removal to avoid exactly that.

**Fix (text only).**
1. Limit the Trash rule to tasks a step created as tasks. Done copies (and subtask copies) an undone completion wrote are removed as today: they are derived history, and [DATA-57] rewrites them when that occurrence is completed again.
2. Ask the owner whether the rule applies to the app's ⌘Z too, or to the agent's undo only. Recommended: the agent's undo only. The app's undo follows within seconds, and E1's "person's tags added since" case can be covered for the app by [CMD-15]'s existing "kept if it changed since", extended to the task's own rows that the step didn't create.
3. Whichever is chosen, name the spec rules it changes in Amends: ADR 080, [CMD-15], [DATA-37] and [UI-63] if the app's ⌘Z changes, and [DATA-60] in any case. State whether a trashed creation keeps `creation_undone` (recommended: no, once copies are excluded). Drop "its tests unchanged" from unit 4.

#### F2. "A completion reverts as a unit" leaves out the reset subtasks and the other direction. **Minor · design text** (decision 9, [DATA-60], [DATA-56])

**Evidence.**
- A completion that moves a series forward also resets its subtasks: reopened, re-dated, and each copied ([DATA-56], `docs/spec/data-model.md:208`). Each reset subtask is a row in the set. If the series is kept and those rows still fit, `revert` puts them back done, with the old dates, under a series that stayed advanced. That is a tear too.
- The other direction is open as well. If the series row still fits but the person changed the done copy since (a note in the Logbook), `revert` puts the series back and keeps the copy, so the occurrence is both pending and done.

**Can "the series has moved on" be detected from the stored set?** Yes:
- The step wrote the series' date groups and `recurrence`/`repeat_done` (`COLUMN_GROUPS`, `packages/core/src/tx.ts:89-98`), so "the series row no longer fits" means exactly "its dates or repeat changed since". A title edit isn't compared.
- `set.completions` names each advanced series with its copy (`tx.ts:29-32`), and each `copied` subtask by id.
- Subtask copies are the created rows whose `after.repeat_of` is the series.
- The app's stack keeps the whole set, completions included (`commands/undo.ts:6-9`). Only `only()` drops them, on the applied set (`undo-rows.ts:104`). The stored set must keep `completions` (E8).

**Fix.** In [DATA-60], define the unit as the series row, the subtasks reset with it, and every copy the completion wrote. It is all-or-nothing: if any of those rows changed since, all are kept. Give unit 6's test the expected outcome.

#### F3. `undo` stops at a step it can't take back, and that step blocks every later undo. **Minor · implementation** (decision 9)

**Evidence.**
- "stopping at the first it can't take back". A step whose rows all changed since is kept whole.
- The app removes such a step from the stack ([CMD-46]: "that step leaves the stack, so the next ⌘Z undoes the one before", `docs/spec/commands.md:129`).
- The ADR doesn't say this. If the step stays at the top of the token's list, every later `undo` meets it again, so nothing older can ever be undone.

**Fix.** Follow [CMD-46]: a step that can't be undone leaves the list, and the answer says so. `undo n` stops there so the model sees it.

#### F4. The ceiling's elicitation trusts the client and isn't in the spike. **Minor · design text and implementation** (decisions 8, 7, 26)

**Evidence.**
- From `phase8-mcp-research.md`:
  - Claude Code supports form and URL elicitation (line 186). Hermes supports form only, with a 300 s timeout (line 189). claude.ai, desktop and mobile connectors are unconfirmed (line 188).
  - Under 2026-07-28, elicitation is MRTR: an `input_required` result that the client answers by retrying with `inputResponses` and `requestState` (lines 7 and 65). "`requestState` must be verified on re-entry, because the client can alter it" (line 282).
  - 2025-era clients go through the SDK's shim, also untested here.
- So the person's "Allow" reaches the service only as the client's word. A client that sets out to pass the ceiling can answer "accept" itself. That fits decision 7's Mac framing (a guard against mistakes), but decision 7's Linux claim ("its preset bounds what that client can do") doesn't extend to the ceiling.
- Hermes is often run unattended or through a messaging gateway. Whether its form reaches the person there is unknown.
- A client whose configuration answers elicitations automatically (a host hook, if one exists) would turn the ceiling back into an advisory one. That is unverified.
- A remote token through claude.ai most likely gets a hard ceiling, which is what round 3 recommended for remote tokens. The README should say so.

**Fix.**
- **Text.** Decision 8 says "only the person, through a client that asks them, can let it through; a client that answers for itself is outside what a ceiling protects" (the same scope as decision 7).
- **Plan.**
  - `requestState` is bound (MAC'd) to the token, the call's arguments, the count named and an expiry, so an "Allow" is never replayed on another call.
  - "Can't ask" is decided from the request's declared client capabilities.
  - Add elicitation to decision 26's spike: Claude Code, Hermes (CLI and gateway), the claude.ai connector, and a 2025-era client through the shim.

#### F5. The gate's two signals, checked against the code. **Minor · implementation** (decision 11)

**(a) Quarantine.**
- It exists as `evolu_message_quarantine` in the replica's own SQLite (`node_modules/@evolu/common/src/local-first/Db.ts:964-1007`). Its comment says "applications watch this table through queries".
- Rows carry a `reason`. Besides `Schema`, the reasons include `TimestampDrift`: a received change from a device whose clock is far ahead (`Db.ts:1075-1121`, 1776-1777).
- A received change to a local-only (`_`) table also stays there for good (`Db.ts:1129-1132`, "from non-standard code").
- "Any quarantined change means a newer schema" is therefore false as written. One device with a bad clock, or one odd client, would gate the agent: until the clock drift releases, or forever.
- Nothing in `packages/storage/src` reads the table today (only a comment, `packages/storage/src/schema.ts:130`).
- Core reads through `StorageAdapter.query` (`packages/storage/src/adapter.ts:118`), but naming an Evolu table in core breaks the layer rule.
- **Fix.** Add a storage-contract read, for example "changes kept back for a newer schema". Count reason `Schema` only, for synced tables only. Implement it in the Evolu adapter and the test adapter. Add a check that `EVOLU_SCHEMA` only grows, so a dropped column can't gate forever; `schema:snapshot` may already do this.

**(b) Per-row refusal.**
- **Status is detectable.** `strayStatus` exists (`packages/core/src/status.ts:18`). But `repairs/statuses.ts` already rewrites any unknown status to `open` on every device running maintenance (`status.ts:1-4`, [DATA-06]). So the person's older app flattens a newer status whatever the agent does. This is precisely the repair that the ADR's pre-unit check of `repairs/` will find, and changing it changes [DATA-06] and the app.
- **"A view whose settings carry keys it doesn't know" isn't detectable today.**
  - `readViewJson` accepts any `sort` and `group_by` (`() => true`) and any record as `layout_opts` (`packages/core/src/view-json.ts:24-31`).
  - `countChoice` reads an unknown value as "no choice" (`packages/core/src/view-counts.ts:28-39`).
  - Only a whole column that fails its form is reported (`View.unreadable`, `packages/core/src/views.ts:56-57`, 260-283).
  - The real risk is narrower: a column the agent rewrites whole (`sort`, `group_by`, `filter`, `drop_rules`, and `layout_opts` unless the patch maker merges into the stored record).
- **Fix.** For each view JSON column the agent may write, add a strict "this version's form" reader in core, beside the tolerant one, with a stored-readers test. Merge `layout_opts` into the stored record so unknown keys are kept rather than refused. Scope the decision's words to "a column the write would replace".

#### F6. A trashed creation's own tags and values. **Minor · implementation** (decision 9)

If F1 keeps the Trash for agent creations:
- The step's created `task_tag`, `task_prop` and `task_option` rows must stay live under the trashed task, not be removed row by row (`undo-rows.ts:94-99`). Otherwise *Restore* brings back the task with the person's later tags but without the ones it was created with.
- Parent and subtasks created in one step take one `deleted_at`, so they are one Trash branch ([TREE-13], §4 rule 5).

#### F7. The undo depth against the ceiling, and its size. **Minor · implementation** (decisions 8, 9, 15, question 2)

- 1,000 steps cover 24 hours only below about 42 steps an hour. One-task steps at the default ceiling allow 100 an hour, view and property steps count 0, and a raised ceiling allows more.
- No size bound per token: `RowChange.original` holds every column of every touched row (`packages/core/src/tx.ts:71-80`), and a tag merge over 2,000 tasks is several MB.
- **Fix.**
  - Question 2 says "the last 24 hours or 1,000 steps, whichever is fewer".
  - `get_context` reports the oldest step it can still undo.
  - Unit 6 measures a large step and adds a byte cap if needed.

#### F8. Principle 4's words. **Minor · design text** (principle 4)

- "Repaired by hand" doesn't fit a replaced note's text or a deleted view; say "lost, unless the person re-enters it".
- "An undone creation goes to the Trash": only tasks have a Trash, so say "an undone task creation".
- Either add the `notes`-replacement question round 3 asked (E7), or say why Assistant keeps it.

#### F9. Stale actions beyond `update_task`. **Minor · implementation** (decision 4)

- `complete_task` and `skip_occurrence` carry no `expected`.
- The case: the agent reads "Water plants, do today", the person completes it on the phone (the series moves to tomorrow), then the agent's `complete_task` arrives. It moves the series forward again and writes tomorrow's occurrence as done.
- A device acts on what it shows within seconds. The agent's window from read to write is minutes, which is principle 3's own reason for decision 4.
- **Fix.** These two take the occurrence's date the agent read as `expected`, and are refused when the series moved. This is cheap, and question 6 can cover it.

#### Checked and sound

- Decision 10: "a refusal is not kept" fits the elicitation retry.
- Decision 15: Evolu's local rows are truly deleted on `isDelete` (`Db.ts:1610-1620`), and they commit in the same transaction (`Db.ts:1551-1553`).
- Decision 21's host rule.
- Decision 23's single process.
- Sync impact's one new synced value.
- The build order: the runner, the local table and revert's changes are all in unit 4, before the writes in unit 6.
- The tool counts (8 + 16 = 24; the preset sums agree with the table).
- The owner questions, apart from F1's missing one and F4's trust wording.

---

### Level summary

| Finding | Severity | Level | Decision |
|---|---|---|---|
| F1 | major | **design** (text change plus an owner question) | principle 4, 9, unit 4; ADR 080, [CMD-15], [DATA-37], [UI-63], [DATA-60] |
| F2 | minor | design text ([DATA-60] sentence) | 9 |
| F3 | minor | implementation | 9 |
| F4 | minor | design text and implementation | 8, 7, 26 |
| F5 | minor | implementation | 11 |
| F6 | minor | implementation | 9 |
| F7 | minor | implementation (plus question 2's wording) | 8, 9, 15 |
| F8 | minor | design text | principle 4 |
| F9 | minor | implementation | 4 |

### Part 3: verdict

**Almost.** Everything left from E1–E15, and F2–F9, is implementation-level or a sentence of text. One finding is design-level: **F1**. Decision 9 changes the app's ⌘Z against ADR 080 without amending it or asking the owner, and as written it sends done copies to the Trash, which loses an occurrence on complete → ⌘Z → complete.

F1's fix is bounded and textual:
- exclude done copies;
- add one owner question, "the Trash for the agent's undo only (recommended) or for ⌘Z too";
- complete the Amends list;
- drop "tests unchanged".

With F1 fixed, and F2, F4's trust sentence, F8, E12 and E15's one-liners folded in, the ADR can go to the owner without another critique round. The rest belongs in the build plan.
