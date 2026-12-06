# 250. The agent (Phase 8): a device with guard rails, its tools, and the service

- Status: **accepted (by owner, 2026-12-05, in conversation: "Mark ADR 250 as accepted")**, after his answers to its seven questions the same day (question 1: no cap on remote tokens; 2–7 as recommended) and his direction that shaped it ("an agent is just another device", but one that "has the ability for large scale destruction and quickly"); written at his request after three investigations and four critique rounds (`docs/reviews/2026-12-05-phase-8-design.md`). Built when the owner starts Phase 8, its spec catch-up (build unit 1) first; decision 9's two revert fixes built ahead of it (ADR 080's amendment). Amended 2026-12-06 by the owner, in conversation: how the agent ships (*Amendment*); unit 4's plan's answers (*Amendment 2*). Decision 11 amended by ADR 251 if accepted (repairs on every device).
- Date: 2026-12-05
- Amends: ADR 196 (decisions 1–4), ADR 129 (the tool list), ADR 010, ADR 240 (the agent in the release set), [DATA-60] (revert's two fixes); settles B-222, B-223, B-227 and B-228 (for the last 24 hours) as their "Phase 8's first ADR"
- Relates to: ADR 035 and ADR 128 (the home time zone), ADR 153 (one Evolu protocol), ADR 200 (repeats and done copies), ADR 216 (Inbox and Someday), ADR 218 (sidebar groups), ADR 229 (one describer of a change), ADR 235 and ADR 240 (versions and stored forms), ADR 247 (the free relay)

## Context

Phase 8 lets an AI agent work on a person's tasks through MCP. What was written for it (ADR 010, ADR 129, ADR 196, `docs/spec/agent-api.md`, `docs/phases.md`) predates most of what Cinnabar has become. Three investigations on 2026-12-05 (`docs/reviews/2026-12-05-phase-8-design.md`) found:

1. **The tools fall short of the app.** The 13 planned tools reach about 19 of core's 53 operations: an agent could not set, skip or remove a repeat, move a task to a view by the view's rules, restore from the Trash, reopen a task, delete a tag, add an option to a select, change many tasks at once, or read the tags, the Trash, sidebar groups, the split counts (ADR 248) or the synced settings it needs to reason about dates. Some of what the tools need is still the app's alone: composing a view's list, reading a step's completions, the patch type for views, a readable task, the serial queue and the change tracker, and the home time zone ([DATA-42], not built).
2. **The documents disagree with each other and with ADR 196,** whose changes were never carried into the spec or the code: [AGENT-01] still prefers stdio; [AGENT-06], [SYNC-13], [DATA-09] and `AGENT_DEVICE` still name one agent, `hermes`. The audit log records the tools' arguments, which are task text, though [SYNC-09] says the agent logs no decrypted data. ADR 196 gives each installation a label, B-223 each connection.
3. **MCP and its clients moved.** The specification's 2026-07-28 revision has no sessions and no handshake: each request carries its version and the client's capabilities, which suits one long-lived service judging each request by its token. A server may list different tools for different credentials. Claude's custom connectors take a fixed token in a header. Some client claims rest on uncertain sources and are checked in this design's spike (decision 26).

Two critique rounds (in the same review file) then changed it. A synced journal of agent steps could never shrink, since Evolu keeps every change in its history for good ([DATA-37]). Undoing whole sessions weeks later tore completions apart and let one client undo another's work. A scope limited to the Inbox couldn't be held, since the Inbox is inherited and the agent's own edits take tasks out of it. A version gate had no "latest release" to compare against. On a Mac with the Cinnabar app installed, an AI client running as the person can read the app's own database, so no separate user keeps the data from it. And the agent's step runner must be in core, since `apps/*` may not open a transaction.

The owner settled the shape (2026-12-05): **the agent is a device of the account, as ADR 196 says, and no more special than that, except for what its speed and scale call for:** limits by preset, a task ceiling, a version gate, retry ids, and an undo of its own recent steps like every device's ⌘Z.

## Principles

1. **An agent is a device.** It holds a synced copy of the account, writes through core's operations in one step at a time under §4's rules, and is named on what it changes, as any device is. It has no screens of its own in the app and no synced records beyond the tasks and views it changes.
2. **Its screen is its tools.** What a person does through the app's screens, an agent does through tools calling the same operations; what it reads is what the app shows; every write answers with everything the step changed (a do date also takes a task out of the Inbox, ADR 216), in the app's words.
3. **Guard rails for speed and scale.** A device changes what a person points at, one action at a time; an agent can change hundreds of tasks in a minute on a misunderstanding, or on text another device wrote. So each connection has limits, a ceiling per hour, an undo of its own recent steps, safe retries, and stops writing when it meets data newer than itself.
4. **Nothing an agent does is beyond undoing for a day.** No tool deletes forever, empties the Trash, changes a property's type or key, or writes a setting the person's devices share; and an undo never takes the person's later edits with it. Once a step has left the undo list (decision 9), what it replaced (a note's old text, a deleted view, a merged tag) is gone, as after any device's change that is no longer on its undo stack; a task moved to the Trash can still be restored.

## Decision

### The agent as a device

1. **One installation is one device; each connection is a token.** The installation is one replica, one device of the account ([SYNC-20]: it syncs under the account's owner id, so the relay needs no change). Each client that connects (Hermes; Claude Code on the Mac; the Claude app through a gateway) gets its own **token**, with a random **id**, a **name** (what `created_by`/`updated_by` show, stored as `agent:<name>`; the prefix is reserved for agents, [DATA-09]), a **preset** (decision 6) and a **ceiling** (decision 8). Tokens live with the installation, never synced; the service keeps each one's hash; `cinnabar-agent token add|list|set|remove` manages them, and `token add` asks for the preset (there is no default: the person chooses).
2. **Named on the task, as a device is.** A task an agent created or last changed says so in its footer ([UI-05]), the name marked as an agent's ("Changed by Hermes · agent"). The filter language already has `created by` and `updated by`, so `updated by contains "agent:"` is a view of everything agents touched. No screen in the app lists agents or their changes.

### The tools (amends ADR 129 and [AGENT-03])

3. **Reads (8):** `get_context` (today and now in the home zone, the zone, week start, workdays, time format, the token's name, preset and what is left of its ceiling this hour, the replica's last sync and whether it has caught up); `list_views` (icon, sidebar section and order, filter as text, grouping, sort, the count choice and both counts, the reason a view needs repair); `run_view` (decision 12's read: items with their group, the timed section, context rows, counts; never the app's drawn rows); `query` (filter text, AST or `sql_where`; `explain` returns the canonical filter and the count; a parse error names its place); `get_task` (decision 13's shape, with its open subtasks and, for a series, its recent done copies); `list_properties`; `list_tags`; `list_trash`.
4. **Writes (16):**
   - `create_task`: fields, each date, time or repeat given as **a phrase for that field** ("fri 5pm", "every week"), read by the app's own parser piece for that field, so a title is never read for fields; or one whole **quick-entry line** for text the person dictated word for word, always answered with what was read, and with `dry_run`. A view to add it to by its rules, a position, an option by its label.
   - `update_task`: several ids; a repeat phrase or none; `notes_append` beside `notes`. **Stale edits are refused:** each field the call sets carries the value the agent read for it (`expected`); a field whose stored value differs is refused with its current value ("changed since you read it"), the rest of the call writing nothing. The expected value is the field as `get_task` returned it, one per task when the call names several, and a digest of the notes' text for `notes`. Changes made as additions and removals (tags, a multi-select's options, `notes_append`) carry none: they write over nothing the person wrote. A repeat and dates in one call are refused (one writer of a date group per step, ADR 157). **Owner question 6.**
   - `move_task`; `move_to_view` (*Move to…*, the view's rules, with `dry_run` saying what the rules would change); `complete_task` (per task: done, or advanced to its next date with its done copy, or the series ended; for a repeating task the call names the occurrence date it read, so one the person already completed on another device isn't completed twice); `reopen_task`; `skip_occurrence` (naming the occurrence date it read, as `complete_task`); `delete_task` (to the Trash, never forever); `restore_task`; `undo` (decision 9).
   - `create_view`, `update_view` (with `expected` values as `update_task`), `delete_view` (icon, grouping, sort, the count choice, the sidebar section; a new view unpinned unless asked, [AGENT-13]); `rename_tag`; `delete_tag` (without `confirm`, writes nothing and says how many tasks and views use it); `update_property` (a select's options only: add, relabel, reorder).
   That is 24 tools.
5. **Every tool** returns text for the model and a structured result with an output schema; carries MCP's annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`); answers every write with the step's whole change in the app's words and its step id; returns refusals as results the model can act on ("needs `subtasks`: 3 open"); pages long results with a default limit and says how to narrow; and returns task text marked as the person's data, not instructions. Left out on purpose, each the person's in the app: deleting forever and emptying the Trash; settings, synced or device-only; sync, joining, erasing; export and import; the sidebar's arrangement; creating, renaming, retyping or deleting properties; the list's gestures (which `move_task` covers); due and deadline times in another zone than the home zone (said in the tool's description).

### The guard rails (settles B-223)

6. **Each token has a preset,** from safe to far-reaching; a token is shown only its preset's tools, and a call outside them is refused with its reason and logged:
   - **Look:** the reads.
   - **Capture:** Look, and `create_task`, `undo`.
   - **Assistant:** Capture, and `update_task`, `move_task`, `move_to_view`, `complete_task`, `reopen_task`, `skip_occurrence`, `delete_task`, `restore_task`.
   - **Organiser:** Assistant, and the view tools, `rename_tag`, `delete_tag`, `update_property`.
   A token marked remote (used through a gateway, decision 21) may have any preset, chosen as for any token (the owner, 2026-12-05: views and tags are an annoyance to recreate, not a privilege to guard; the ceiling, undo and removing a token protect against a leaked one as for every preset).
7. **What a token protects, per machine** (decision 20): on Linux the agent runs as its own user, and every other user's client reaches the data only through a token, so its preset bounds what that client can do. On the Mac the agent runs in the person's own account, where an AI client can read the Cinnabar app's own database anyway: there a preset guards against an agent's mistakes, not against a client that sets out to get around it. The README says so.
8. **A task ceiling per hour:** each token counts the tasks its steps changed in the last rolling hour: every task row a step wrote, done copies and re-keyed siblings included, each task once per step; a tag or option change counts the tasks that carry it. The count is kept in the agent's local table (decision 15), so a restart doesn't reset it. A write that would take the token past its ceiling writes nothing and answers how many tasks it would change and how many remain this hour. **Only the person can let it through:** the tool asks the person through the client (MCP's elicitation: "Hermes wants to change 240 tasks; its ceiling is 100 an hour. Allow this once?"), and a client that can't ask is refused, the answer saying how the person raises the ceiling. The agent itself can't confirm past it, so text that talks the model into it changes nothing; the person's answer is bound to that one call and can't be replayed. The service has only the client's word that a person answered: the ceiling holds as far as the client really asks the person (Claude Code and Hermes do; whether claude.ai does is checked in the spike). The ceiling is set per token, 100 by default, with `cinnabar-agent token set <name> --ceiling <n>`. Undo isn't counted. The spike (decision 26) tries elicitation with each client.
9. **An undo of its own recent steps, like a device's ⌘Z:** each token keeps every step of the last 24 hours (up to 2,500 steps and 100 MB, so a day at the default ceiling fits), each step's change set exactly as the app's undo stack keeps it, its completions included, stamped with the version that wrote it. `undo` takes back the token's last step, or its last `n`, newest first, each its own step, stopping at the first it can't take back, through the same revert the app's ⌘Z uses ([CMD-16], §4 rule 9): only rows still as the step left them, so what the person or another device changed since stays, and the answer names what was kept. Two rules, fixed in core's revert for the app's ⌘Z too (it has both faults today): **a creation is taken back only if the whole task is as the step left it**, its own row and its tags, values and subtasks, so a task the person has tagged or filled in since is kept, and named (today's revert looks at the task's row alone, and takes back the person's later tags with it); an undone creation stays out of the Trash, as ADR 080 says. And **a completion reverts as a unit**: the series row, its done copy, and the subtasks reset with it and their copies, all or none; if any of them changed since, the whole completion stays, and the answer says so. A step that can't be taken back at all leaves the list, as in the app ([CMD-46]), so it doesn't block the steps before it. `dry_run` lists the steps it would undo, in the app's words. A token undoes only its own steps (as a device undoes only its own); an undone step is gone from the list (no redo). On the agent's machine, `cinnabar-agent undo --token <name> [n]` does the same for the person. **Owner question 2** (how far back).
10. **Retries are safe:** every write that isn't idempotent takes a `request_id`; a step that wrote keeps its answer with the id for a day (decision 15), and the same id again returns that answer and writes nothing. A refusal is not kept, so a retry after the person allowed it goes through. **Owner question 3.**
11. **The version gate: an agent never writes over what it can't read.** Two signals, both without a release server, offline, and for copies built from forks: (a) **Evolu's quarantine**: a column or table this version doesn't know is set aside by Evolu, never reaching core; a quarantined change of that kind (not the clock-drift or local-table entries the same table holds) means the account has a newer schema, read through a new storage-contract read, and the agent then refuses every write and skips every repair, saying "update me: this account has data from a newer Cinnabar". (b) **Values its readers can't read** in what a write would touch: a task with a status it doesn't know, a view whose settings carry keys it doesn't know (the view readers accept any keys today, so they gain a strict check for the agent; the status repair that turns an unknown status to open is reviewed with the other repairs below). Only writes to those rows are refused, with the same words, and repairs skip them. A setting key it doesn't know gates nothing, since the agent writes no settings. A value that is damaged rather than newer reads the same, and is refused the same: never writing over it is right either way. Undo still works while gated: it writes back only what the agent itself wrote. The agent carries `APP_VERSION` and its build line (ADR 235) in its server information, and ships in every release as the apps do (ADR 240's release set); its README says how to update. Before the agent unit, `packages/core/src/repairs/` is checked for repairs that would rewrite a value a newer version could write on purpose.

### Core work first (principle 2: its screen calls the app's owners)

12. **A view's list, read in core:** one read composing what core already has (the repair check, `displayOutline`, the grouping, the counts), which the app and `run_view` both call. The app's drawn rows (`buildRows`, folds, held and lingering rows) stay in ui.
13. **A task as the person reads it**, beside `DecodedTask`: the repeat as its phrase, option labels, own and inherited Inbox and Someday, a done copy's series, the parent's title, times with their zone, the task's links (decision 18).
14. **An agent step runner in core:** runs one operation in one transaction with a `CoreContext` made per request (the token's `agent:<name>` as its device, sharing storage and the clock), and returns the step's change set, its completions (`set.completions`, as the toast reads them) and its description. It checks the preset, the ceiling, the version gate and a repeated `request_id` before the operation, and writes the step to the token's undo list in the same commit. The tools call only this; `apps/agent` never names a transaction (signature `core-write-in-ui` applies to it as to the app). Descriptions come from ADR 229's describer, extended with words for views, tags, options and restores.
15. **The undo list and retry answers in a local table:** Evolu's local tables (names starting with `_`, as `_ui` is) commit in the same SQLite transaction as synced changes and aren't sent anywhere or bound by the 640 KB change limit. The storage contract (`MutationOp`, `checkMutation`) grows a local table for this, written and read only by core's runner. Deleting a step older than 24 hours, or beyond the last 1,000, frees its space. `inTx` and `revert` gain a hook so the list's row joins their commit.
16. **A serial queue and the change tracker in core** (the part of B-141 the agent needs): the agent runs one step at a time and runs `maintenance()` after each change it hears, as the app does. The app's runner wraps them; keys typed ahead, busy timing and the click guard stay the app's.
17. **Patches for views from outside the app's editors:** `updateView`'s `Changed<ViewPatch>` gets a maker that brands only the fields that passed the `expected` check, so §4 rule 1 and lesson 4 hold. `update_task` uses `updateTasks`, which takes a plain patch already.

### Links (settles B-227)

18. **A task's address:** `cinnabar://task/<id>` in the Mac and iOS apps (a registered scheme: a native release) and `https://<web app>/task/<id>` on the web, both opening the task through ADR 239's one way of opening a task from outside the list. `get_task` returns both. A link to a note is kept in a `url` property ([PROP-25]) the person makes; `query` finds a task by it. No built-in link field now. **Owner question 5.**

### The home time zone

19. **[DATA-42], ADR 128:** the setting, its command and Settings → General's picker. No prompt: the agent's refusal and `cinnabar-agent join` name where to set it ([AGENT-15]). A new setting row, so it ships with a native release, then the web app (ADR 240 decision 4), before the agent writes.

### The service (amends ADR 196 decisions 1, 3, 4; [AGENT-01])

20. **Which user it runs as:** on Linux its own user, `cinnabar-agent` ([SYNC-13]); on the Mac the person's own account, as a launchd agent (a user service). **Owner question 4.** The install copies a released version and a pinned Node to its own location (`/opt` on Linux, under the person's `~/Library` on the Mac), as the relay's install does, so a Homebrew or nvm upgrade can't break its SQLite module.
21. **Streamable HTTP on 127.0.0.1**, MCP 2026-07-28 with 2025-11-25 for older clients, through the official TypeScript SDK's version 2 (one server object per request, the replica passed in). Every request needs a token. The `Host` must be localhost or a host the installation lists; a request with an `Origin` is refused unless that origin is listed. Reaching it from another machine (B-222, the owner's 2026-11-27 shape) stays outside the app, in the README's advanced section: a tunnel to the localhost port, its public name listed, the token sent by Claude's connector as a fixed header and marked remote (decision 6), and the passage of task text through the AI provider stated as the person's choice. A request arriving on a listed public host may use only a token marked remote; past the host and origin checks, what it may do is its token's alone, never decided by a proxy's header.
22. **Clients:** Claude Code and Hermes over HTTP, Claude Code reading its token from a file at connect time. The Claude desktop app's chat: over HTTP if its configuration takes a URL, otherwise through a small stdio bridge shipped with the agent, its token in the macOS Keychain (decision 26 checks which).
23. **Joining and leaving:** `cinnabar-agent join` asks for the phrase (or the *Add a device* text, [UI-23]), the relay, and the installation's name; the tools answer "still catching up" until it has. The command line edits tokens in the service's settings and asks the running service for anything that reads or writes the account (`undo`), so one process holds the replica. `cinnabar-agent forget` stops the service and deletes the replica, the phrase, the tokens, the undo lists and the audit log. A phrase that leaked is revoked only by moving to a new account; the README says so.
24. **The audit log on disk holds no task text** ([SYNC-09], ADR 232 decision 7): each call's time, tool, token id and name, outcome (refusals included), step id and ids; rotated after 90 days; beside the replica, readable only by the service's user. The agent's own diagnostic lines (version, sync, repairs, the gate) follow the same rule. The undo list (decision 15) does hold task text, in change sets, inside the replica's own database and for 24 hours: [SYNC-09] says so.
25. **Agent writes reach reminders like any device's change:** each device plans again when the change arrives (an iPhone when next woken, ADR 208). The agent itself never reminds. A task made overnight may miss an iPhone's morning summary; the README says so.

### Before and after the build

26. **A spike first,** on the owner's Mac and VPS: the SDK's version-2 server with a token and the host and origin checks; a Claude connector reaching it through the tunnel (which `Host` and `Origin` arrive; whether it then works in the iPhone app); whether the desktop app's configuration takes a URL; elicitation with each client; an Evolu local table written in the same commit as a synced change; the Mac launchd service; an Evolu driver over `node:sqlite` (the *Amendment*).
27. **To the real account** only after a week on a throwaway account with the owner's own clients, the chaos test passing with the agent as a third replica, and an export of the real account taken first.

## Amendment (2026-12-06, the owner, in conversation)

**How the agent ships** (decisions 11 and 20): one download per system and processor, macOS (Apple Silicon only, as the Mac app: ADR 219 decision 12, revisited with it) and Linux (x86 and ARM), each holding the agent, its pinned Node and its install script, attached to every release. **Windows:** the agent runs under WSL (Linux), as its README says, because Evolu's Node driver ships no Windows build (ADR 196). Not chosen: the agent inside a web view on Windows (a Tauri app holding Evolu in its web view, a Rust server passing MCP requests to it): a windowed app rather than a service, a hidden web view's timers slowed so sync lags, and a second architecture for one system. The spike (decision 26) also tries an Evolu driver over Node's built-in `node:sqlite`, which runs on Windows: if it holds (its stability in the pinned Node, the SQLite features Evolu's own driver carries), a native Windows download is proposed to the owner then.

## Amendment 2 (2026-12-06, the owner, in conversation: "As recommended", to the questions of `docs/reviews/2026-12-06-unit-4-plan.md`)

Unit 4's plan found decisions whose words don't fit the code; the owner took each recommendation:
1. **Decision 15's limit** is decision 9's: a token's undo list keeps every step of the last 24 hours, up to 2,500 steps and 100 MB ("beyond the last 1,000" was a slip).
2. **Decision 14's checks, when:** the preset, a repeated `request_id` and the account being newer (decision 11 a) are checked before the operation; values the agent's readers can't read in what the step touches (decision 11 b) and the ceiling (decision 8) need the step's change set, so they refuse it before it commits, writing nothing.
3. **Decision 8's count** is kept in rows of its own; undoing a step doesn't give its count back (an undo isn't counted either).
4. **Decision 11's repairs:** replaced by a principle for every device, in an ADR of its own (proposed, then built as unit 4's last part): a repair rewrites only values this version reads and knows to be inconsistent; a value its readers can't read, newer or damaged, is never rewritten or set aside, and readers tolerate it.
5. A step stored by a newer agent is refused by `undo` ("written by a newer version"); the describer's words for views, tags, options and restores are the app's commands', which call it; no signature keeps the local table inside `core/agent/` (the types do); a view field's `expected` is compared after core decodes both sides; the presets and the ceiling's rule live in core; every app's schema carries the agent's local table, empty (one schema, ADR 153).

## As built

- **Decision 16 (unit 4, sub-unit 4a):** core's `serial-queue.ts` holds the queue, its holding of jobs a dispatch queues (`within`), and `oneWaiting`; `change-tracker.ts` holds `trackChanges`. Replaying a key typed ahead in its field (`runKey`, the dispatch it hands `within`), the busy timing and the click guard stay the app's (`apps/app/src/runner.ts`, `changes.ts` wrap core's).
- **Decision 11 (a) (sub-unit 4c-1):** storage's newer data is what Evolu set aside for its schema and also the columns or tables a newer build created in this database when it opened it (Evolu then applies such changes instead of setting them aside), so an agent rolled back after an update still sees them (`newerDataOf`, `packages/storage/src/schema.ts`).
- **Decision 12 (sub-unit 4d):** `readViewList` (`packages/core/src/view-list.ts`) composes a view's list for the app and the agent; it takes the lingering tasks' places as inputs, since a lingering row's place is decided in the layout, and only the held rows and the drawing stay in ui.

## The tools, by name

| Tool | Preset | Core |
|---|---|---|
| `get_context`, `list_views`, `run_view`, `query`, `get_task`, `list_properties`, `list_tags`, `list_trash` | Look | settings, views, decision 12, decision 13, `tagUsage`, `listTrash` |
| `create_task` | Capture | `createTask`, the quick-entry parser |
| `undo` | Capture | decision 9 (the app's revert) |
| `update_task` | Assistant | `updateTasks`, `setRepeat`, `removeRepeat` |
| `move_task`, `move_to_view` | Assistant | `moveTasks`, `moveToView` |
| `complete_task`, `reopen_task`, `skip_occurrence` | Assistant | `completeTasks`, `reopenTasks`, `skipOccurrence` |
| `delete_task`, `restore_task` | Assistant | `deleteTasks`, `restoreTask` |
| `create_view`, `update_view`, `delete_view` | Organiser | `createView`, `updateView`, `deleteView`, `moveViewToGroup` |
| `rename_tag`, `delete_tag` | Organiser | `renameTag`, `deleteTag` |
| `update_property` | Organiser | `updateProperty` (options only) |

## Build order

Each unit spec first, reviewed before it is pushed.

1. **The documents and the label caught up**, with a sweep of every `hermes` literal: [AGENT-01] HTTP with the host and origin rule, [AGENT-03] the list, [AGENT-06] and [DATA-09] the `agent:` prefix, [UI-05] the footer's agent mark, [AGENT-07] the audit log without text, [AGENT-09] Hermes and Claude Code, [AGENT-11] `only-this`, [SYNC-09]/[SYNC-13], `phases.md`, `product.md`; `AGENT_DEVICE`, `labelProblem` and the `literal-device-label` signature.
2. **The home time zone** (19), with the next native release.
3. **The spike** (26).
4. **Core:** revert's two fixes for the app's ⌘Z and the agent alike (a creation taken back only whole, a completion as a unit; decision 9; their app tests change with them), the view list read (12), the task as read (13), the step runner with its checks (14), the local table (15), the queue and change tracker (16), the views' patch maker (17), the describer's new words, the readers' "unknown to this version" report (11). The app moved onto them, its tests unchanged.
5. **`apps/agent`:** the replica, join and forget, the service with its host, origin and token checks, tokens with their presets and ceilings, the audit log, its diagnostic lines, the reads; the `agent-tools.md` generator and dependency-cruiser's rules for `apps/agent` (core and storage, never ui).
6. **The writes** and `undo`, `request_id`, the ceiling, the stale-edit check, each write path's two-replica test (§4 rule 10), and undo's: an undo racing a person's edit on another device; undoing a completion after the series moved on; undoing a creation the person tagged since; a step kept from an older version.
7. **Installs:** the Linux service, the Mac launchd agent, the desktop bridge if the spike needs it, the README (with the advanced remote section), the owner's installs in `docs/runbooks.md`.
8. **Rollout** (27) and the exit: the Mac, the phone and the agent converge under the chaos test; Hermes and Claude Code run Today, create and move a task end to end.
9. **Task links** (18), with the next native release; not on Phase 8's critical path.

## Sync impact

One new synced value: the home time zone setting (decision 19), which ships in a native release before the agent writes (ADR 240 decision 4). Nothing else: tokens, undo lists, retry answers and the ceiling's count are the agent's own, in local tables. Every agent write is an existing operation under its existing tests, and its undo is the app's revert, under its existing rule (§4 rule 9); unit 6 adds undo's two-replica tests for the agent's day-long window (the app keeps 200 steps while it stays open).

## Consequences

- An agent can do nearly everything a person does in a day's use, within its preset and ceiling; for 24 hours each step can be undone, never taking the person's later edits with it.
- The app's own ⌘Z gains revert's two fixes (decision 9).
- The agent is a device like the others: no new synced data, no new screens, no native release before it writes; only task links need one.
- Core gains the step runner, the view list read, the readable task and the queue, which the app uses too: one more step toward the app holding no rules.
- 24 tools to describe well and test.

## Not chosen

- **Session undo, kept 30 days** (the second draft): undoing a whole session weeks later tears completions apart, can remove a task the person has since edited, and needed sessions as a new concept. The device's ⌘Z, longer and per token, covers "undo that".
- **A synced journal and an in-app *Undo this session*** (the first draft): Evolu keeps every change for good, so it would never shrink, on every device and the relay.
- **An "Inbox only" scope** (B-223's example): the Inbox is inherited, the agent's own edits take tasks out of it, and reads leak around it through queries and counts. Capture covers the safe case: an agent that only adds.
- **A version gate against "the latest release":** there is none the agent can ask (no release server, the relay knows only Evolu's version, forks have their own).
- **A separate macOS user for the agent:** it would protect the agent's phrase, but not the data, which the Mac app's own database exposes to any client running as the person, at the cost of `sudo` for every update.
- **A ceiling per call:** an agent slices a burst into small calls; an hour's count catches it either way.
- **A new `by:` filter:** `updated by contains "agent:"` already says it.
- **Quick entry as the preferred input:** a model can't count the literal ranges that keep "Friday" in a title; phrases per field can't lose a word.
- **One label per installation** (ADR 196 decision 2 as written), **the audit log with arguments** ([AGENT-07] as written), **stdio as the main transport**, **OAuth in the service**, **settings writes for the agent**.

## The owner's answers (2026-12-05, in conversation)

Question 1 as below (no cap on remote tokens); questions 2–7 as recommended. The two revert faults decision 9 names are fixed now, in a unit of their own, before Phase 8.

## Questions for the owner (recommendation first)

1. **Remote tokens** (used through a gateway, as the phone's connector would be): at most Assistant (recommended), or Organiser allowed. *Answered: any preset, as for any token.*
2. **Undo's reach:** every step of the last 24 hours, up to 2,500 (recommended: enough for this morning's mistake, short enough that an undo rarely has to skip what changed since), or longer.
3. **Retries:** the same `request_id` within a day returns the first answer and writes nothing (recommended), or no retry protection.
4. **The Mac:** the agent under your own account, its presets a guard against mistakes (recommended); or a separate macOS user, which protects only the agent's phrase, at the cost of `sudo` for updates.
5. **Links:** the task's address, a note's link in a `url` property you make (recommended); or a built-in link field now.
6. **Stale edits** (decision 4): a field changed since the agent read it is refused with its current value (recommended), or written anyway.
7. **Deleting a view or a tag** (Organiser): kept, undoable for 24 hours like any step (recommended); or left out, since views and tags have no Trash and are gone once the step leaves the undo list.
