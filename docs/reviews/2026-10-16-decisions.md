# Decisions on the architecture review's open questions, 2026-10-16

This file works out the open questions in [2026-10-16-architecture-review.md](2026-10-16-architecture-review.md) (section 3). Each answer covers:
- the exact question to ask;
- what the question is about;
- what the code and spec do today, with file:line evidence;
- the options, with their pros and cons;
- the recommendation;
- why it was chosen;
- what it changes: spec IDs, ADRs, review findings and tests.

Line numbers refer to 85161fa, where the review was made. Question ids continue the 2026-10-01 numbering (Q1–Q35), so they stay unique.

## Status

- Written 2026-10-16.
- **Asked one by one in conversation, 2026-10-16, with the exact questions:** the owner chose the recommendation for 28 of them (Q36–Q62, Q64; Q55 after a render of both looks on the owner’s screen) and option (b) for Q63 (correct the perf test's comment rather than print the numbers).
- **Open:** none.
- Each decision still needs its ADR before code, per the owner's rule. The ADRs are grouped under "ADRs to write". An ADR may record a decision as `accepted (by owner, <date>, in conversation)` only for points the owner settled; anything it adds beyond that is `proposed` until the owner sees it.

## Decisions at a glance

| Q | Topic | Decision | Review findings |
|---|---|---|---|
| Q36 | Save and concurrent edits | a save writes only the fields you changed; the later write wins on the same field (the recommendation, chosen) | R-110 |
| Q37 | Property commands by id | yes, every command on one definition takes its id (the recommendation, chosen) | R-113, R-61 |
| Q38 | The agent's list changes | `update_task` takes `{ add, remove }` for tags and multi-selects; `create_task` refuses unknown fields (the recommendation, chosen) | R-114 |
| Q39 | ADR 035 in Phase 4 | only the synced home time zone and the agent's "today"; times of day later (the recommendation, chosen) | R-115 |
| Q40 | The relay URL | part of the build; onboarding doesn't ask; the CSP names one host (the recommendation, chosen) | R-117 |
| Q41 | The agent spec's wording | [AGENT-06] means tasks; `run_view` by id; `read_only_sql` is an expression, renamed (the recommendation, chosen) | R-96 |
| Q42 | A synced setting a device can't use | read the default and leave the row (the recommendation, chosen) | R-111 |
| Q43 | A drop that completes a parent | ask, as `X` does (the recommendation, chosen) | R-95 |
| Q44 | An unreadable order key | refuse on import; readers treat it as missing; no repair (the recommendation, chosen) | R-116 |
| Q45 | A view sort this version can't read | manual, and "needs repair" in the editor (the recommendation, chosen) | R-72 |
| Q46 | Who signs a task write | `Tx` signs (the recommendation, chosen) | R-85, R-58 |
| Q47 | Option colours | a synced-data rule; core checks; an unknown colour reads as muted (the recommendation, chosen) | R-66 |
| Q48 | Filter's value-level API | filter grows a value-level reader and writer (the recommendation, chosen) | R-57 |
| Q49 | Opening a screen | every screen ends everything that belongs to the list (the recommendation, chosen) | R-77 |
| Q50 | Right-click on a sidebar view | opens it as a click does, then the menu (the recommendation, chosen) | R-80 |
| Q51 | "Pin as view" and same-named groups | a hint only; duplicates allowed; spec it (the recommendation, chosen) | none (reviewer 2's question) |
| Q52 | The yes/no type's name | "Yes / no" everywhere (the recommendation, chosen) | R-62 |
| Q53 | "Empty trash" | `danger: true`, a `CommandButton`, no two-step (the recommendation, chosen) | R-81 |
| Q54 | Visually hidden | Reka's `VisuallyHidden` (the recommendation, chosen) | R-65 |
| Q55 | The two drifted looks | `--radius-box` for dialogs, padding 0 for a pane's ×, after a render (the recommendation, chosen after a render) | R-64 |
| Q56 | A toast and an open modal | below modals (the recommendation, chosen) | R-83 |
| Q57 | `app-info.ts`'s agent names under ADR 117 | exempt in `knip.jsonc` with the reason (the recommendation, chosen) | none (ADR 117) |
| Q58 | Test helpers as product code | the seed is product code; `testing.ts` files are test code (the recommendation, chosen) | R-99 |
| Q59 | jscpd on unit tests | include them, after R-102 and R-103 (the recommendation, chosen) | R-100 |
| Q60 | The four `testCore()` files | derive the list from usage; these four join (the recommendation, chosen) | R-104 |
| Q61 | Scripts beside a full run | none that starts Vitest, Playwright or a linter; `spec:check` and `docs:check` exempt (the recommendation, chosen) | R-97 |
| Q62 | A failure only Evolu or perf can find | count it as an escape of its own kind; Evolu in `verify:fast` if it fits the budget (the recommendation, chosen) | none (reviewer 4's question) |
| Q63 | The perf budget off Apple Silicon | (b) correct the comment (the owner; recommended was to print the numbers) | R-89 |
| Q64 | `docs:check` and back-links | yes, back-links and owner-map paths (the recommendation, chosen) | R-89 |
| Q65 | A hidden property keyed like a built-in | the built-in; a rename rewrites no view (the recommendation, chosen) | R-125 |
| Q66 | An update of a row that doesn't exist | refuse it (the recommendation, chosen) | R-120 |
| Q67 | The eleven floating promises | remove them now (the recommendation, chosen) | R-121 |

## ADRs to write

Each comes before the code it governs, once its question is answered. They are grouped so related decisions are read together.

| ADR | Covers | Amends |
|---|---|---|
| Edits send what changed | Q36; R-110 | ADR 084 decision 2, ADR 099; [UI-21], [UI-67], [CMD-44] |
| Property commands addressed by id | Q37; R-113 | ADR 077 unit e3 |
| The agent's writes: list deltas, checked fields, ids, what it returns | Q38, Q41; R-114, R-96 | ADR 077's tool mapping; `agent-api.md`, [DATA-09] |
| The home time zone in Phase 4 | Q39; R-115 | ADR 035 only if it is split; [DATA-03], [FILT-09], [DROP-02], a new [DATA] setting |
| The relay URL and the CSP | Q40; R-117 | ADR 093; [UI-23], [SYNC-18] |
| Readers tolerate what they can't use: settings, sorts, order keys, option colours | Q42, Q44, Q45, Q47; R-111, R-72, R-116, R-66 | ADR 074's pattern, ADR 087 (if a key repair is chosen); [DATA-27], [DATA-31], [VIEW-11], [TREE-05], [EXP-09], [PROP-02] |
| A drop that completes asks | Q43; R-95 | ADR 044 decision 4; [TREE-11], [DROP-01] |
| `Tx` signs task writes | Q46; R-85 | ADR 084's "Where this lives" (or a note only, if the owner sees no decision in it) |
| Filter text has one writer | Q48; R-57 | none (extends the filter-syntax owner) |
| Screens in the list's place, and the sidebar's right-click | Q49, Q50; R-77, R-80, R-78 | ADR 053 decision 5 (the note on screen switches); [CMD-51], [UI-57] |
| Shared looks, layers and the command control | Q53–Q56; R-64, R-65, R-83, R-81 | ADR 111, ADR 101 (scope), ADR 104 (its list) |
| Test helpers, duplicates and the Evolu run | Q58, Q59, Q60, Q62; R-99, R-100, R-104, R-102 | ADR 046 (jscpd), ADR 049 (test writes; derived list; escapes), ADR 042 if Q62 (b) |
| Scripts that wait for a full run | Q61; R-97 | ADR 085's list; a correction to ADR 114 |
| `docs:check` holds ADR back-links and owner-map paths | Q64; R-89 | ADR 046 decision 8 (a new guard rail is the owner's yes) |

No new ADR is needed for:
- Q51 and Q52: spec lines only ([VIEW-05]; [PROP-21], [PROP-04]).
- Q57: recorded in ADR 117's "Built" section as an exemption with its reason.
- Q63: a comment or a log line.
- R-78's `property.create` without a key: a line in ADR 069 or [PROP-24].
- R-101: a line in ADR 048's docs-only decision.

---

## The decisions in full

### Q36. What Save does with a field another device changed while you were editing

**The question.** When another device changes a view or a task while you have it open in an editor, should Save write only the fields you changed (a), ask before saving (b), or write the whole editor as now (c)?

**What it's about.** Each editor holds a draft made when it opened. Sync can change the stored value while the editor is open. Today Save sends the whole draft, so fields you never touched go back to how they were when you opened the editor, and the other device's change is lost.

**Today.**
- `Tx.changed` compares each value with the row as stored now (`packages/core/src/tx.ts:105-117`).
- The view editor sends every column (`apps/app/src/state/editor.ts:171-187`); its session is never rebased (`packages/ui/src/logic/view-editor.ts:183-205`).
- `updateView` always writes `name`, `filter` and `layout` (`packages/core/src/operations/views.ts:74-90`).
- The row editor always writes the title (`packages/core/src/operations/tasks.ts:238`); it keeps the title it opened with (`packages/ui/src/components/TaskRow.vue:60-66`).
- The detail pane already writes the title only if you changed it (`packages/ui/src/components/DetailPane.vue:57-62`).
- ADR 084 decision 2 (`docs/adr/084-synced-values-two-devices-edit.md:20`) says a rename and a re-filter on two devices both survive. Its test reads the view just before writing (`tests/sync/views.test.ts:25-31`).

**Options.**
1. **(a) Save writes only what you changed.** Each editor compares its draft with what it opened with and sends only the difference. Another device's change to another field stays. On the same field, the later save wins.
   - Pro: what ADR 084 decision 2 already promises; no new UI; the detail pane already works this way.
   - Pro: the agent's `update_view` gets the same shape (a patch), so it can't revert a rename either.
   - Con: on the same field, one device's edit is still lost (last writer wins). That is the rule everywhere else.
2. **(b) The editor notices and asks before saving.**
   - Pro: nothing is lost silently.
   - Con: a new dialog and a merge decision for the person; needs a "has this changed under me?" check, which must be a counter, not a value (§4 rule 5).
   - Con: the row editor is a one-line field; a dialog there is heavy.
3. **(c) As now: Save writes the whole editor.**
   - Pro: no work.
   - Con: a rename on the phone is undone by a filter change on the Mac. That contradicts ADR 084 decision 2.

For the row editor's title the same choice applies: (a) write the title only if you changed it, or (c) always.

**Recommendation.** (a), for the view editor and the row editor's title.

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** It is the rule ADR 084 decision 2 meant, and the detail pane already follows it, so it makes the three editors agree. Rebasing the draft on each refresh was also considered: it loses your unsaved edits to the same field ([UI-53]) and needs a merge UI. (b) adds UI for a rare case that (a) already handles as "the later write wins".

**What it changes.**
- **Spec:** [UI-21]/[UI-67] (or a new [VIEW] ID) and [CMD-44]: a save writes only what was changed in the editor.
- **ADR:** yes, amending ADR 084 decision 2 (naming the mechanism) and ADR 099 (what Save sends).
- **Findings:** R-110, with R-68 (the draft mappings) and R-70.
- **Tests:** two-replica tests for the view editor and the row editor's title; `changedFields` unit tests; `updateView({ id, filter })` leaves the name alone; JSON compared parsed in `Tx`.

---

### Q37. Property commands: by id or by key

**The question.** Should every command that acts on one property definition (edit, rename key, change type, delete, "Set with P") take the property's id instead of its key?

**What it's about.** Settings → Properties selects a property by id, so a rename keeps the selection. But every button sends the property's key, and core looks the id up when the command runs. Keys change, and under sync two properties can share one until the repair runs ([DATA-39]).

**Today.**
- The panel selects by id (`apps/app/src/state/property-settings.ts:1-4`, `:40`) and sends keys (`:82`, `:85`, `:90`, `:92`, `:93`; `App.vue:268-277`).
- Core's commands take `{ key }` (`packages/core/src/commands/properties.ts:20-63`, `commands/settings.ts:17-25`) through `propertyByKey` (`packages/core/src/properties.ts:13-17`). All five are `palette: false`.
- The operations already take ids (ADR 077 unit e3).
- During a duplicate-key window, `loadProperties` gives the key to the lowest id (`packages/core/src/query.ts:40`).

**Options.**
1. **Commands take the id.** The panel passes `selectedProperty`; filters, quick entry and the agent's `props` keep keys, because a key is what a person types there.
   - Pro: identity is an id (§4 rule 5); the command acts on the property the person selected, whatever sync did.
   - Pro: small; the id is already in hand.
   - Con: command arguments change (tests and the panel's events).
2. **Keep keys; resolve the id when the button is pressed, in the app.**
   - Pro: core unchanged.
   - Con: the command still runs later, in the queue, after a sync may have moved the key; the race stays.
3. **As now.**
   - Con: a delete queued during a takeover deletes the wrong property.

**Recommendation.** Option 1.

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** It is how tasks and views are addressed, and the panel already holds the id. Option 2 moves the lookup, not the race.

**What it changes.**
- **Spec:** none.
- **ADR:** an amendment to ADR 077 unit e3, or a short ADR.
- **Findings:** R-113 (with R-61's scoped `propertyByKey`).
- **Tests:** a core test with two properties sharing a key; an app state test with a rename synced between select and delete; a two-replica takeover test.

---

### Q38. How the agent adds or removes a tag or an option

**The question.** How should the agent add or remove a tag or a multi-select option: through `update_task`'s patch with `{ add, remove }` (a), with new tools such as `tag_task`/`untag_task` (b), or only by writing whole lists (c)? And should `create_task` refuse a field it doesn't know, as `update_task` does?

**What it's about.** §4 rule 2 says lists are changed by deltas, never read, changed and written back. The app follows it. The agent's tools offer no delta, so the agent must read the list in one call and write it whole in another, and anything another device changed in between is lost.

**Today.**
- `docs/spec/agent-api.md:18-31`: no tool for a tag or an option change. `changeTags`/`changeOption` (`packages/core/src/operations/tasks.ts:176-195`) aren't mapped.
- `updateTask` (`operations/tasks.ts:210-226`) writes a multi-select as a whole list and refuses `tags` (`:203`).
- `createTask` ignores unknown keys (`validatePatch`, `packages/core/src/tasks.ts:59-70`); `updateTask` refuses them (`operations/tasks.ts:219`). `create_task({ title, due: … })` reports success with no due date.
- ADR 077 R6 named the gap.

**Options.**
1. **(a) `update_task`'s patch takes `tags: { add?, remove? }`, and the same for a multi-select property,** routed to `changeTags`/`changeOption`.
   - Pro: no new tools; the same deltas and rules ([CMD-25]) as the app.
   - Con: the patch has two shapes for a property (a value, or a delta for a multi-select); the tool's schema must say so.
2. **(b) New tools, `tag_task`/`untag_task` (and the same for options).**
   - Pro: each tool does one thing.
   - Con: more tools for the agent to choose from; [AGENT-03] fixes the tool list, so it changes too.
3. **(c) Whole lists only,** accepting that a concurrent change can be undone.
   - Con: breaks §4 rule 2 on the agent's path.

On `create_task`: refuse unknown fields (one shared check), or keep ignoring them.

**Recommendation.** (a), and `create_task` refuses unknown fields.

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** (a) adds no tools and reuses the operations that already hold the rule. A misspelt field that is silently dropped is the worst outcome for an agent: it reports success for something it didn't do.

**What it changes.**
- **Spec:** `agent-api.md` (the `update_task` row) and a new [AGENT] rule: list changes are deltas; [AGENT-10]: `create_task` refuses an unknown field.
- **ADR:** an amendment to ADR 077's tool mapping (with Q41).
- **Findings:** R-114.
- **Tests:** `createTask` refuses an unknown field; a two-replica test where the agent adds an option while the Mac removes another, both survive.

---

### Q39. How much of ADR 035 is in Phase 4

**The question.** Is all of ADR 035 in Phase 4 (times of day, fixed due and deadline times, `now`, the home time zone) (a), only the synced home time zone and the agent's "today" (b), or neither, with the agent on a fixed configured zone (c)?

**What it's about.** The agent runs on the VPS, whose zone isn't the owner's. ADR 035 decides a synced home time zone and times of day. `docs/phases.md` puts it in Phase 4, but no spec ID describes it, and the spec's "today" rules say "the device's local timezone".

**Today.**
- `docs/phases.md:58`: "Times of day and the synced home timezone (ADR 035)" in Phase 4. ADR 035 is accepted (`docs/adr/035-times-of-day-and-timezones.md:3-5`).
- [DATA-03] (`docs/spec/data-model.md:14`), [FILT-09] (`docs/spec/filters.md:92`), [DROP-02] (`docs/spec/views.md:58`) say "the device's local timezone".
- `createContext` defaults to the host's clock (`packages/core/src/context.ts:33`).
- Reserved prefixes and `now` are already in code (`packages/filter/src/fields.ts:117-121`).

**Options.**
1. **(a) All of ADR 035 in Phase 4.**
   - Pro: what `phases.md` says now.
   - Con: times of day touch the filter compiler, the pickers, the chips and the schema; a large unit before the agent can run.
2. **(b) Only decisions 3 and 4: a synced home time zone, and the agent's "today" in it.** Times of day go to a later phase.
   - Pro: exactly what Phase 4's exit needs (`run_view("Today")` gives the right day).
   - Pro: one setting row and one clock; small.
   - Con: `phases.md` and ADR 035's schedule change.
3. **(c) Neither; the agent runs on a configured zone.**
   - Pro: no spec work now.
   - Con: a second source of the zone (a config file) that the Mac doesn't share; a change of the owner's zone has to be made twice.

**Recommendation.** (b).

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** It is what the Phase 4 exit criterion needs, and it is small. Times of day are a feature of their own with UI in several places; mixing them into the sync phase makes that phase larger without helping its exit.

**What it changes.**
- **Spec:** a new [DATA] ID for the home time zone setting (synced, one row, default worked out when read); [DATA-03], [FILT-09], [DROP-02]: "the clock's zone: the device's own, or the home zone for a replica with no device of its own"; `agent-api.md`: the agent's clock.
- **ADR:** an amendment to ADR 035's schedule if (b); `phases.md` updated.
- **Findings:** R-115 (after R-111).
- **Tests:** `fixedClock` in Asia/Kolkata against UTC around midnight; the setting syncs on two replicas; `createContext` requires a clock.

---

### Q40. Is the relay URL part of the build or of the account?

**The question.** Should the relay URL be part of the build (the Mac app ships with the owner's relay host in its CSP, and onboarding doesn't ask) (a), part of the account with the CSP allowing any `wss:` host (b), or part of the account with any host but the built one refused with a message (c)?

**What it's about.** The app's content security policy names exactly which hosts it may connect to. The relay's host must be in it. The spec has onboarding ask for a relay URL, which could be on any host.

**Today.**
- `connect-src 'self' ipc: http://ipc.localhost` (`scripts/lib/tauri-config.ts:13-25`); ADR 093: Phase 4 adds the relay's host "when the relay URL is known"; `docs/architecture.md:115`.
- [UI-23] (`docs/spec/ui.md:92`): onboarding asks for "the relay URL"; `docs/phases.md:58`: Settings shows it; [SYNC-15]: "the configured relay URL(s)".

**Options.**
1. **(a) The build.** The relay host is fixed at build time; onboarding doesn't ask; Settings shows it read-only.
   - Pro: the strict CSP stays as ADR 093 wants; nothing to type wrong.
   - Pro: fits a single-owner app with one relay.
   - Con: moving the relay needs a new build.
2. **(b) The account; the CSP allows any `wss:` host.**
   - Pro: any relay works.
   - Con: a much wider CSP; any injected script could talk to any websocket host.
3. **(c) The account, but only the built host is accepted,** with a message for any other.
   - Pro: strict CSP, and the field exists for later.
   - Con: a field that accepts one value is a field in name only.

**Recommendation.** (a).

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** There is one owner and one relay. The strict CSP is a decided security property (ADR 093). (b) gives it up; (c) keeps a field with nothing to choose.

**What it changes.**
- **Spec:** [UI-23] (onboarding doesn't ask for a relay), [SYNC-18], the Settings wording in `phases.md`.
- **ADR:** an amendment to ADR 093.
- **Findings:** R-117.
- **Tests:** `tests/integration/tauri-config.test.ts`: `connect-src` names exactly the built relay host.

---

### Q41. The agent spec's wording: signatures, `run_view` and `read_only_sql`

**The question.** Three parts: (i) does [AGENT-06] mean "every task the agent creates or changes" carries `updated_by = "hermes"`? (ii) does `run_view` take a view's id, or a name with an error when two views share it? (iii) is `read_only_sql` a WHERE-expression over `tasks_v` (renamed), or a full `SELECT` with a new validator?

**What it's about.** Several [AGENT] rules can't be met as written, so they would be decided in code otherwise.

**Today.**
- [AGENT-06] (`docs/spec/agent-api.md:37`) and [DATA-09] say "every mutation". Only `task` has `updated_by` (`packages/storage/src/schema.ts:12-34`; `packages/core/src/undo-rows.ts:11`).
- [AGENT-11] (`agent-api.md:41`) promises the ids completed; `completeTasks` returns the ids asked for and a count of subtasks (`packages/core/src/operations/tasks.ts:76`).
- `run_view(view, limit?)` (`agent-api.md:22`): id or name unsaid; names aren't unique.
- [AGENT-05] (`agent-api.md:36`): `read_only_sql` uses the raw-`sql` filter validation, which accepts one expression ([FILT-11], [FILT-18]).

**Options.**
- **(i)** (a) "Every task the agent creates or changes": no schema change. (b) Add `updated_by` to views, properties and settings: a schema change for little value.
- **(ii)** (a) By id; `list_views` gives ids. Identity is an id (§4 rule 5); the agent calls `list_views` first. (b) By name, with an "ambiguous" error listing ids: friendlier to type, but a second lookup path.
- **(iii)** (a) An expression, the same validator, renamed `sql_where`: no new validator. (b) A full `SELECT` with a new statement validator: more power, a new security surface and an ADR of its own.
- For [AGENT-11]: `completeTasks` returns the subtask ids it completed (no option needed; it is what the spec promises).

**Recommendation.** (i) a; (ii) a; (iii) a; and `completeTasks` returns every id it wrote.

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** Each keeps to what exists and to the identity rule. A statement validator is a security decision that shouldn't arrive as a side effect of a spec ambiguity.

**What it changes.**
- **Spec:** `agent-api.md` ([AGENT-05], [AGENT-06], [AGENT-11], the `run_view` and `query` rows), [DATA-09].
- **ADR:** with Q38's amendment to ADR 077.
- **Findings:** R-96.
- **Tests:** `completeTasks` with `all` returns every id it wrote ([AGENT-11]).

---

### Q42. A synced setting this device can't use

**The question.** When a stored setting can't be used (a week start that isn't 1–7, an inherited-field row that isn't yes/no, malformed JSON), should this device read the default and leave the row (a), read the default and have `maintenance()` rewrite the row (b), or read the default and show a notice (c)?

**What it's about.** Every write of a setting is checked, but readers trust what is stored. Sync, an import or a newer version can store a value this version can't use.

**Today.**
- `settingProblem` (`packages/core/src/operations/settings.ts:43-48`) checks writes and imports.
- `getSetting` parses with no guard (`packages/core/src/settings.ts:14`); `weekStart` (`:23`), `inheritedFields` (`:50-51`) and `readPBinding` (`:33`) trust the value. Malformed JSON makes `loadSchema` throw (`packages/core/src/query.ts:99`, `:108`).
- Other synced values have tolerant readers (`groupingOf`, `statusOf` with `repairStatuses`, `Schema.flagged`).

**Options.**
1. **(a) Read the default; leave the row.** The next write of that setting fixes it.
   - Pro: a newer version may give the value a meaning this one doesn't know; leaving it keeps that device's choice (as ADR 087 decision 5 keeps an option id naming no option).
   - Pro: no new repair, no toast.
   - Con: the two devices may disagree about the week start until someone sets it.
2. **(b) Also rewrite it to the default, signed `repair`.**
   - Pro: devices converge.
   - Con: undoes a newer version's choice; a repair that writes on every device.
3. **(c) Read the default and show a notice.**
   - Pro: the person knows.
   - Con: new UI for a rare case; the notice has nothing for the person to do but open Settings.

**Recommendation.** (a).

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** It is the smallest rule that makes reading safe, and it doesn't destroy what a newer version wrote. Whichever is chosen, the spec says it.

**What it changes.**
- **Spec:** [DATA-27], [DATA-31]: what a reader does with a value it can't use.
- **ADR:** in "Readers tolerate what they can't use".
- **Findings:** R-111.
- **Tests:** a stored week start of 0, 8, `"1"` and malformed JSON read as the default; a stored `"false"` isn't inherited.

---

### Q43. Dropping a task with open subtasks on a view that completes tasks

**The question.** When you drop a task that has open subtasks on the Logbook (or use Move to… on it, or any view whose rule completes tasks), should the app ask as `X` does (a), complete the whole branch (b), or complete only the dropped task, as today, and say so in the toast (c)?

**What it's about.** [TREE-11] says completing a task with open subtasks asks first, and core holds that rule. A view whose rule sets `status → done` completes the dropped task without asking.

**Today.**
- [TREE-11] (`docs/spec/hierarchy.md:34`).
- The Logbook's rule is `status → done` (`packages/core/src/views.ts:84`); `applyChangesTx` writes it with `updateTaskTx` (`views.ts:246`), never `completeTasks`.
- ADR 044 decision 4 lists the ways to complete, not a drop. No test covers this.

**Options.**
1. **(a) Ask, as `X` does.** The drop's plan returns `needsChoice`; the app shows ADR 044's question.
   - Pro: one rule for completing, wherever it starts.
   - Con: a question in the middle of a drag; one more path through ADR 044's dialog.
2. **(b) Complete the whole branch.**
   - Pro: no question.
   - Con: a drop completes tasks the person didn't drag, silently.
3. **(c) Complete only the dropped task, and say so in the toast.**
   - Pro: no question; the toast tells.
   - Con: "Only this one" chosen for the person, against [TREE-11].

**Recommendation.** (a).

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** [TREE-11]'s rule is in core so that every path follows it. A drop is a way of completing; it should ask as the others do.

**What it changes.**
- **Spec:** [TREE-11] and [DROP-01] name the drop.
- **ADR:** an amendment to ADR 044 decision 4.
- **Findings:** R-95, with R-56.
- **Tests:** `moveToView` of a parent with open subtasks to the Logbook without a choice writes nothing and returns `needsChoice`; with `all` the branch is done; one E2E for the drag's question.

---

### Q44. An order key that doesn't read

**The question.** When an order key can't be read by the ordering library (from a damaged import file or another version), should the import refuse it and readers treat such a key as missing (a), or should `maintenance()` also re-key it from its id (b)?

**What it's about.** Every insert or move builds a key between its neighbours. If a neighbour's key is malformed, the library throws, and the person sees "Couldn't finish …".

**Today.**
- `keyBetween` → `generateKeyBetween` throws on unreadable keys (`packages/core/src/ordering.ts:46-55`).
- The import checks every task field but `order_key` (`packages/core/src/operations/import-checks.ts:52-53`), and no key of other ordered tables.
- `siblingsOf` skips a null key but keeps a malformed one (`ordering.ts:84`). No repair touches keys (`packages/core/src/maintenance.ts:43-52`).

**Options.**
1. **(a) The import refuses it; readers treat an unreadable key as missing.** No repair.
   - Pro: smallest; only a file or a newer version can write one.
   - Con: a row with such a key sorts by id among its siblings until it is moved.
2. **(b) Also a deterministic repair in `maintenance()`** that re-keys the row from its id, signed `repair`.
   - Pro: the row gets a real position.
   - Con: a new write path under ADR 087, and a two-replica test.

**Recommendation.** (a).

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** The import check is needed either way, and once it exists the only source left is a newer version, which (a) tolerates without writing over it.

**What it changes.**
- **Spec:** [TREE-05], [EXP-09].
- **ADR:** in "Readers tolerate what they can't use"; a repair would need its own under ADR 087.
- **Findings:** R-116.
- **Tests:** an import with `order_key: "a"` is refused, naming the task; `orderKeyProblem` against the library's own validation.

---

### Q45. A view sort this version can't read

**The question.** When a view's stored sort can't be read (an unknown kind, or a `fields` sort whose fields aren't a list), should it read as manual and show "needs repair" in the editor, like [VIEW-18]'s grouping (a), or read as manual silently (b)?

**What it's about.** Grouping and chips have tolerant readers; sort has none, and readers disagree about what an unknown kind means.

**Today.**
- `decodeView` trusts the JSON (`packages/core/src/views.ts:143`).
- `sort.kind === 'manual'` gates the move keys (`packages/core/src/commands/defaults.ts:36`), while `sort.kind !== 'fields'` treats drops as manual (`defaults.ts:352`, `packages/core/src/placement.ts:10`, `:19`, `apps/app/src/drag.ts:83`).
- `settingsFields` throws on a non-array `fields` (`packages/core/src/view-fields.ts:29`), inside `viewProblems`.

**Options.**
1. **(a) Manual, and "needs repair" in the editor.**
   - Pro: the same as grouping ([VIEW-18], ADR 074); the person can see why the order changed.
   - Con: one more needs-repair message.
2. **(b) Manual, silently.**
   - Pro: nothing to show.
   - Con: the order changes with no explanation; unlike grouping.

**Recommendation.** (a).

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** Symmetry with grouping, and the person learns why the list's order changed.

**What it changes.**
- **Spec:** [VIEW-11]: how an unreadable sort reads.
- **ADR:** in "Readers tolerate what they can't use" (extends ADR 074's pattern).
- **Findings:** R-72.
- **Tests:** an unknown kind and a non-array `fields` read as manual and are reported by `viewProblems`.

---

### Q46. Should `Tx` sign task writes itself?

**The question.** Should `Tx` add `updated_by` to every write of a signed table itself, so that call sites no longer write `updated_by: ctx.device` by hand?

**What it's about.** [DATA-09] says each task write records which device made it. Today every author must remember to add it, in 16 places.

**Today.**
- Hand-written `updated_by: ctx.device` in `packages/core/src/tasks.ts:102`, `:119`, `:134`, `:210`, `:259`, `:290`; `ordering.ts:120`; `cycles.ts:38`; `operations/tags.ts:37`; `operations/trash.ts:18`, `:29`, `:36`; three repairs.
- Undo keeps its own `SIGNED` (`packages/core/src/undo-rows.ts:11`) beside `Tx`'s `BOOKKEEPING` (`tx.ts:26`, `:114`).
- `repairContext` already sets `ctx.device` to `repair`.

**Options.**
1. **`Tx` signs**, under its existing "only along with a change" rule; one list of signed tables (R-58).
   - Pro: [DATA-09] can't be forgotten; the same move ADR 084 made for "write only what changed".
   - Con: a write that must not be signed (none known today) would need a way out.
2. **Keep it at the call sites; add a signature that flags a task write without `updated_by`.**
   - Pro: explicit at each site.
   - Con: a pattern check can't see every write shape; the rule stays everyone's job.

**Recommendation.** Option 1.

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** It puts one rule in one place, as `Tx` already does for "only what changed". `touch` stays as the explicit "sign only" write.

**What it changes.**
- **Spec:** none ([DATA-09] unchanged).
- **ADR:** a sentence in ADR 084's "Where this lives", or a short ADR if the owner sees it as a decision.
- **Findings:** R-85, R-58.
- **Tests:** every task write through `Tx` is signed with the context's device, a write that changes nothing isn't; a signature against `updated_by:` outside `tx.ts`.

---

### Q47. Which colours a select option may have

**The question.** Should the set of colours a select option may have be a synced-data rule, listed in filter, checked by core when an option is written or imported, with an unknown colour read as muted (a), or stay a ui detail (b)?

**What it's about.** Options store a colour name. ui knows the names it can draw; core accepts any string.

**Today.**
- `COLORS` (`packages/ui/src/logic/property-options.ts:11`) and `.dot.*` (`packages/ui/src/components/PropertySettings.vue:424-428`).
- Core stores any string (`packages/core/src/operations/properties.ts:121`; nothing in `propertyDefProblem`). Another client or an import can store a colour this one draws as nothing.

**Options.**
1. **(a) A rule: `OPTION_COLORS` in filter, checked by core, tolerant reader.**
   - Pro: §4 rule 3 (a rule only the writer holds isn't held); one list for ui and core.
   - Con: a colour a newer version adds reads as muted here.
2. **(b) A ui detail.**
   - Pro: no change.
   - Con: imports and other clients can store anything; it draws as nothing.

**Recommendation.** (a).

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** It is stored, synced data; the rules for it belong with the data.

**What it changes.**
- **Spec:** [PROP-02]: the colours an option may have, and how an unknown one reads.
- **ADR:** in "Readers tolerate what they can't use".
- **Findings:** R-66.
- **Tests:** core refuses an unknown colour on write and import; every colour has its class in `app.css`.

---

### Q48. Filter's value-level reader and writer for the Builder

**The question.** May filter grow a value-level reader and writer (`readConditionValue`, `formatConditionValue`, a grammar start rule for one value) for the view editor's Builder (a), or should the Builder keep writing whole filter text and only call filter's `word()`/`quote()` (b)?

**What it's about.** The Builder edits one condition's value at a time, but today it builds whole filter text by hand and strips it back with regexes. Five bugs follow (R-57), one on the built-in Inbox view.

**Today.**
- Filter's formatter decides quoting (`packages/filter/src/format.ts:121-126`) and the bare yes form (`:85-92`).
- The Builder's own quoting (`packages/ui/src/logic/builder.ts:69`), writer (`:90-103`) and reader (`:72-87`).
- Probe at 85161fa: the Inbox filter fails in the Builder with "inbox needs yes or no."

**Options.**
1. **(a) A value-level API in filter.** The Builder builds a `Condition` from `readConditionValue` and shows `formatConditionValue`.
   - Pro: only the grammar reads filter values; the Builder can't drift from it.
   - Pro: round-trip property tests over the existing arbitraries.
   - Con: a new start rule in the grammar and new exports.
2. **(b) Export `word()`/`quote()`; the Builder keeps writing whole text.**
   - Pro: smaller.
   - Con: ui still writes filter syntax (lists, ranges, `no x`, the bare yes form), so the next grammar change drifts again.

**Recommendation.** (a).

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** The Builder edits values; the grammar should be the only thing that reads them. (b) fixes the quoting but leaves a second writer.

**What it changes.**
- **Spec:** none ([UI-20] and [VIEW-04] already require agreement).
- **ADR:** "Filter text has one writer".
- **Findings:** R-57. Lands after ADR 117's filter unit.
- **Tests:** `fromBuilder(toBuilder(f)) ≡ f` over the arbitraries; the five bug cases.

---

### Q49. Does every screen in the list's place end everything that belongs to the list?

**The question.** When a screen takes the list's place (Settings, the view editor, Help, the Trash), should it always end the entry row, the row editor and Filter syntax in the pane (a), or should only the Trash and Help do so, with Settings and the editor keeping some of them (b)?

**What it's about.** Six hand-written copies of "open a screen" each clear a different set, so the same move leaves different state behind.

**Today.**
- `leaveList()` (`apps/app/src/state/screens.ts:22-29`) clears all of it; used by the Trash, Help and Show tag.
- `settings.open()` (`apps/app/src/state/settings.ts:88-95`) and `openViewEditor()` (`apps/app/src/state/editor.ts:160-161`) clear less. Filter syntax opened in the pane comes back after Settings closes, but not after the Trash.

**Options.**
1. **(a) Every screen ends all of them; one `leaveList`.**
   - Pro: one rule; [CMD-51] treats the screens alike.
   - Con: a half-typed entry row is lost when Settings opens (as it already is for the Trash).
2. **(b) Only the Trash and Help; Settings and the editor keep some parts** (which would need naming).
   - Pro: coming back from Settings restores the pane.
   - Con: two rules, and a list of which screen keeps what.

**Recommendation.** (a).

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** One rule is what [CMD-51] describes, and nothing in the spec asks Settings to keep the pane.

**What it changes.**
- **Spec:** none if (a); a sentence in [CMD-51] if (b).
- **ADR:** "Screens in the list's place".
- **Findings:** R-77 (with R-78).
- **Tests:** for each screen, opened with the entry row, the row editor and the syntax pane open, none is open afterwards.

---

### Q50. Does a right-click on a sidebar view open it exactly as a click does?

**The question.** Should a right-click on a sidebar view open that view exactly as a click does (closing Settings, Help or the Trash, and asking first when the view editor has changes) and then show the menu (a), or only show the menu, acting on that view and leaving the screen as it is (b)?

**Today.**
- A click: `openFromSidebar` (`apps/app/src/state/editor.ts:128-131`).
- A right-click: `onViewContext` posts `selectView` only (`apps/app/src/store.ts:208-210`); `selectView`'s gate (`apps/app/src/state/selection.ts:79`) closes nothing for Settings or the editor. In the editor with changes, the menu's "Edit view…" replaces the session without asking.
- [UI-57] says the right-click "opens that view".

**Options.**
1. **(a) The click's path, then the menu.**
   - Pro: [UI-57] already says it; [UI-67]'s question applies; one path.
   - Con: a right-click while in Settings closes Settings.
2. **(b) The menu only, acting on the right-clicked view.**
   - Pro: the screen stays.
   - Con: the menu would act on a view that isn't open; every menu item must take a view argument.

**Recommendation.** (a).

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** It is what the spec already says, and it removes the path that discards the editor's changes.

**What it changes.**
- **Spec:** [UI-57]: a right-click opens the view as a click does, [UI-67] included.
- **ADR:** with Q49.
- **Findings:** R-80.
- **Tests:** a right-click with changes in the editor sets `editor.leaving`; in Settings, it closes Settings.

---

### Q51. "Pin as view" and a group with the same name

**The question.** Should "Pin as view" keep offering "New group “X”" only when no group is named X (any case), as a hint, with duplicate names allowed and written in the spec (a), or should core refuse duplicate group names, with a repair that merges same-named groups (b)?

**What it's about.** The app decides by comparing names; core accepts duplicates; two devices can still create two "Work" groups.

**Today.**
- The picker's name check (`apps/app/src/state/pickers.ts:96-98`).
- `groupNameProblem` accepts duplicates (`packages/core/src/operations/views.ts:27`).

**Options.**
1. **(a) A hint only; duplicates allowed.**
   - Pro: no merge rule; nothing sync can break.
   - Con: two groups with one name are possible (and already are).
2. **(b) A core rule and a merge repair.**
   - Pro: names are unique.
   - Con: a merge rule nobody asked for, under sync; a repair that moves views.

**Recommendation.** (a), written into [VIEW-05].

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** It is a convenience, not an invariant. Making it one under sync costs a merge rule.

**What it changes.**
- **Spec:** [VIEW-05].
- **ADR:** none.
- **Findings:** none.
- **Tests:** the picker's existing tests name [VIEW-05].

---

### Q52. What the yes/no property type is called

**The question.** Should the yes/no property type be called "Yes / no" everywhere, including Settings' type menu (and, while we are at it, "URL" for "Link" and "Select" for "Select, ordered") (a), or should Settings keep "Checkbox" and use it everywhere (b)?

**Today.**
- Settings' menu: "Checkbox", "Select, ordered", "Link" (`packages/ui/src/components/PropertySettings.vue:21-24`); its list shows "checkbox" for a custom yes/no (`:115`) and "yes / no" for the built-in Inbox (`:121`, from `packages/ui/src/logic/fields.ts:13`).
- Completion hints: "yes/no" (`packages/ui/src/logic/quick-entry.ts:100-103`).
- [PROP-21] and the filter grammar (`urgent = yes`) speak yes/no (Q1 of 2026-10-01).

**Options.**
1. **(a) "Yes / no" everywhere.**
   - Pro: matches the spec, the grammar, quick entry and Q1's decision.
   - Con: Settings' menu changes words people may know.
2. **(b) "Checkbox" everywhere.**
   - Pro: describes the control.
   - Con: disagrees with the spec and with what you type (`urgent = yes`).

The other two names ("Link" or "URL"; "Select, ordered" or "Select") are part of the same question.

**Recommendation.** (a); "URL" and "Select".

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** The type is already "yes/no" in the spec and in what is typed; the menu is the odd one out.

**What it changes.**
- **Spec:** [PROP-21], [PROP-04].
- **ADR:** none.
- **Findings:** R-62.
- **Tests:** every `FieldType` has a label in each form.

---

### Q53. Is "Empty trash" a destroying command?

**The question.** Should `trash.empty` be marked `danger: true` and drawn as a `CommandButton` (red like "Delete forever", undoable, so no two-step) (a), become a two-step `ConfirmButton` like Settings' deletes (b), or stay as it is (c)?

**Today.**
- `trash.empty` (`packages/core/src/commands/trash.ts:46-51`) deletes every Trash row forever with no `danger`; `trash.purge` (one row) has it (`:35-36`).
- ADR 104 lists five destroying commands, not this one.
- The button is emitted to App.vue, not a `CommandButton` (`TrashScreen.vue:58`).

**Options.**
1. **(a) `danger: true`, a `CommandButton`.**
   - Pro: it destroys more than `trash.purge`; Undo covers it.
   - Con: none found.
2. **(b) A two-step `ConfirmButton`.**
   - Pro: harder to hit by accident.
   - Con: an extra step for an undoable action, unlike Delete forever.
3. **(c) As now.**
   - Con: a destroying command that doesn't look like one.

**Recommendation.** (a).

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** It matches `trash.purge`, and Undo makes a second step unnecessary.

**What it changes.**
- **Spec:** none.
- **ADR:** ADR 104's list; ADR 101's scope line.
- **Findings:** R-81.
- **Tests:** `commands.test.ts`' list of danger commands.

---

### Q54. One way to hide text visually but keep it for screen readers

**The question.** Should "visually hidden" text use Reka's `VisuallyHidden` component everywhere (a), or one `.visually-hidden` class in `app.css` (b)?

**Today.** `Chip.vue:35-45` (`.sr-only`), `EntryField.vue:458-464` (`.qe-live`, four of the seven declarations), Reka's `<VisuallyHidden>` in `ConfirmDialog.vue:63` and `PickerDialog.vue:53`.

**Options.**
1. **(a) Reka's component.**
   - Pro: already a dependency and already used; no CSS to copy; takes `id` and `aria-live`.
   - Con: a component for a span.
2. **(b) A class in `app.css`.**
   - Pro: plain CSS.
   - Con: one more shared class to keep right (the copy in `EntryField` already lost two declarations).

**Recommendation.** (a).

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** Nothing to copy, and it is already in use.

**What it changes.**
- **Spec:** none. **ADR:** in "Shared looks". **Findings:** R-65. **Tests:** a signature on `clip-path: inset(50%)` or `clip: rect(` outside the owner.

---

### Q55. The two looks that have drifted

**The question.** Should a dialog's corner be `--radius-box` (12px, what `tokens.css` says a dialog uses, as the pickers have) rather than `--radius-row` (8px, as the confirmation dialog has), and should a pane's × have padding 0 (the task panes) rather than 4px (the Help pane)?

**Today.** `ConfirmDialog.vue:94-107` uses `--radius-row`; `PickerDialog.vue:91-103` uses `--radius-box`. `DetailPane.vue:185` and `BulkPane.vue:88` padding 0; `HelpPane.vue:38` padding 4px.

**Options.**
1. **`--radius-box` and padding 0.**
   - Pro: what `tokens.css` says, and the majority.
   - Con: the confirmation dialog and the Help pane's × change by a few pixels.
2. **`--radius-row` and 4px.**
   - Con: against `tokens.css`'s own description.

**Recommendation.** Option 1, after a render of both on the owner's screen.

**Decision (owner, 2026-10-16, in conversation, after a render of both on the owner’s screen).** The recommendation: `--radius-box` for the confirmation dialog, padding 0 for the Help pane’s ×.

**Why.** It follows the tokens' stated roles. A render first, because it is a visual choice.

**What it changes.**
- **Spec:** a line in `docs/spec/ui.md`'s deviations only if the design differs. **ADR:** in "Shared looks". **Findings:** R-64. **Tests:** strict snapshots with a `visual-change:` line for these two.

---

### Q56. Should a toast show above an open modal?

**The question.** Should a toast draw below an open modal question or picker (a), or above it, as now (b)?

**Today.** `z-index` 50 for the toast (`Toast.vue:43`) against 40/41 for dialogs (`ConfirmDialog.vue:91`, `:106`; `PickerDialog.vue:88`, `:102`). A modal holds every key ([CMD-28]); whether the toast's Undo can be clicked while one is open is a **suspicion** (read, not clicked).

**Options.**
1. **(a) Below modals.**
   - Pro: a modal holds every key, so its pointer equivalent too; the layers follow [CMD-28]'s order.
   - Con: a toast is hidden while a modal is open.
2. **(b) Above, as now.**
   - Pro: the toast stays visible.
   - Con: a click can reach Undo behind a modal question.

**Recommendation.** (a).

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** The keyboard already treats a modal as on top of everything; the pointer should agree.

**What it changes.**
- **Spec:** a line in [CMD-28] or [UI-72]. **ADR:** in "Shared looks" (layers are roles). **Findings:** R-83. **Tests:** stylelint: `z-index` only from a `--layer-*` token.

---

### Q57. `MCP_SERVER_NAME` and `AGENT_SYSTEM_USER` under ADR 117

**The question.** When ADR 117 turns `includeEntryExports` on for core, should `MCP_SERVER_NAME` and `AGENT_SYSTEM_USER` (`packages/core/src/app-info.ts:12-13`, permanent names from ADR 027 that nothing reads until Phase 4) be exempt in `knip.jsonc` with their reason (a), move into the agent's code when it exists (b), or be deleted (c)?

**Today.** Both are exported from `app-info.ts` and read by nothing. CLAUDE.md says the display name appears only in `app-info.ts`; these two sit beside it.

**Options.**
1. **(a) Exempt in `knip.jsonc`** with "ADR 027: permanent names read by the Phase 4 agent".
   - Pro: they stay where the names are recorded; ADR 117 decision 3 allows an exemption with its reason in `knip.jsonc`.
   - Con: an exemption to remove when the agent reads them.
2. **(b) Move them into `apps/agent` when it exists.**
   - Pro: no exemption.
   - Con: until then they have no home; `app-info.ts` stops being the one place for names.
3. **(c) Delete them.**
   - Con: loses the one place they are written down.

**Recommendation.** (a).

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** They are recorded decisions, and Phase 4 reads them soon.

**What it changes.**
- **Spec:** none. **ADR:** recorded in ADR 117's "Built" for core. **Findings:** none. **Tests:** knip at zero with the exemption.

---

### Q58. Do test helpers count as product code?

**The question.** For the spec-before-code rule and the review gate, should test helpers (`packages/*/src/testing.ts`, `apps/app/src/state/testing.ts`, `packages/core/src/seed/`) count as test code everywhere (a), as product code everywhere, so signatures and size limits apply too (b), or should the seed be product code and the `testing.ts` files test code (c)?

**Today.** `isCode` says helpers are product code (`scripts/lib/paths.ts:7-22`), so changing only a helper needs a spec change or waiver and a review. The signatures and size limits say they are test code (`scripts/arch/signatures.ts:40`, `eslint.arch.config.js:10`). The cruiser configs disagree with each other (`.dependency-cruiser.cjs:21`, `.dependency-cruiser.arch.mjs:37-38`).

**Options.**
1. **(a) Test code everywhere.**
   - Pro: changing a helper alone needs no spec or review.
   - Con: the seed ships in the dev build and builds data through core; changes to it would go unreviewed.
2. **(b) Product code everywhere.**
   - Pro: one rule; helpers get the signatures and size limits.
   - Con: test setup is held to rules written for product code.
3. **(c) The seed is product code; `testing.ts` files are test code.**
   - Pro: matches what runs where: the seed runs in the app, `testing.ts` never does.
   - Con: two kinds of helper to keep apart (one list in `paths.ts` does it).

**Recommendation.** (c).

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** It follows what runs in the app.

**What it changes.**
- **Spec:** none. **ADR:** in "Test helpers, duplicates and the Evolu run" (it changes the review gate's scope). **Findings:** R-99. **Tests:** a `paths.test.ts` case per tool on sample paths.

---

### Q59. Should jscpd check unit tests?

**The question.** Should the duplication check include unit tests, as ADR 046 says (measure first, then fold the copies or raise the limit with an ADR) (a), or exclude them and amend ADR 046 and §6 with the reason (b)?

**Today.** `scripts/arch/collect.ts:67` ignores `**/*.test.ts`; ADR 046 (`docs/adr/046-architecture-rules-guard-rails-and-review.md:130`) says tests are checked. The copies in R-102, R-103 and R-105 never showed for this reason.

**Options.**
1. **(a) Include them**, after R-102 and R-103 fold the largest copies.
   - Pro: the ADR and the config agree; copied helpers are found.
   - Con: test setup repeats by nature; the first run will report many blocks.
2. **(b) Exclude them, and say why.**
   - Pro: no noise from setup code.
   - Con: copied helpers stay invisible, which is how R-102 grew.

**Recommendation.** (a), after R-102 and R-103.

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** The copies it would have caught are exactly the ones this review found by hand.

**What it changes.**
- **Spec:** none. **ADR:** an amendment to ADR 046 either way. **Findings:** R-100. **Tests:** `arch.test.ts` asserts jscpd's ignore list equals the ADR's.

---

### Q60. The four `testCore()` files that never run on Evolu

**The question.** Should the four test files that call `testCore()` but aren't in `ON_BOTH_ADAPTERS` (`device`, `ordering`, `own-values`, `row-edit`) join the list (a), switch to `createTestCore()` (b), or should the list be derived from usage, so `testCore()` means "both adapters" by definition (c)?

**Today.** `ON_BOTH_ADAPTERS` (`vitest.config.ts:7`) is a hand list of six files; the guard checks only that listed files use `testCore()` (`tests/integration/both-adapters.test.ts:8-14`).

**Options.**
1. **(a) List them.**
   - Pro: a few seconds on `test:evolu`; `ordering` and `row-edit` write rows Evolu stores differently.
   - Con: still a hand list.
2. **(b) Switch them to `createTestCore()`.**
   - Pro: no extra run time.
   - Con: order keys under sync stay untested on Evolu.
3. **(c) Derive the list from every file that calls `testCore(`.**
   - Pro: one fact, no list to forget.
   - Con: every new `testCore()` file adds Evolu time.

**Recommendation.** (c), which brings these four in.

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** It removes the list. These four are files where the adapters could differ.

**What it changes.**
- **Spec:** none. **ADR:** a line in ADR 049 decision 3. **Findings:** R-104. **Tests:** `both-adapters.test.ts` both ways.

---

### Q61. Which npm scripts may run beside a full run?

**The question.** Should every npm script that starts Vitest, Playwright or a linter wait for a running full run, with `spec:check` and `docs:check` exempt by name (a), every such script wait with no exemptions (b), or only the four that wait today (c)?

**Today.** The agent's guard lets every `npm run` through because "scripts wait for a full run themselves" (`scripts/review/guard.mjs:38-44`, ADR 114). Only `test`, `typecheck`, `arch:check` and `verify:fast` wait. `e2e`, `visual`, `test:evolu`, `test:perf`, `bench`, `lint`, `lint:deps`, `lint:css`, `spec:check`, `docs:check`, `gen:check` don't.

**Options.**
1. **(a) All that start a test or lint tool wait; `spec:check` and `docs:check` are exempt** (fast, file reads only).
   - Pro: the guard's premise becomes true; the heavy runs no longer distort a full run's timings.
   - Con: a lint run waits while a full run is going.
2. **(b) All wait, no exemptions.**
   - Pro: simplest rule.
   - Con: two quick checks wait for nothing.
3. **(c) As now.**
   - Con: ADR 114's premise stays false.

**Recommendation.** (a).

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** It makes the guard's premise true at the cost of waiting where the load matters.

**What it changes.**
- **Spec:** none. **ADR:** an amendment to ADR 085's list; a correction to ADR 114. **Findings:** R-97. **Tests:** a test reading `package.json`.

---

### Q62. A failure only `test:evolu` or `test:perf` can find

**The question.** When a change breaks a test only on Evolu (or only the performance budget), should that stay an ordinary failed step of the full run (a), should `verify:fast` also run `test:evolu` when `packages/core` or `packages/storage` changed (b), or should the full run report it as an escape of its own kind, counted in `test:report` (c)?

**Today.** `checkEscapes` reads end-to-end and snapshot results only (`scripts/test-impact/analysis.ts:35-49`). The Evolu run is the full run's own step (ADR 049), so a core change that breaks only on Evolu reaches a commit by design and isn't counted.

**Options.**
1. **(a) Keep it so.**
   - Pro: no change.
   - Con: these failures aren't counted, so their rate is unknown.
2. **(b) `verify:fast` runs `test:evolu` for core and storage changes** (about 13 s).
   - Pro: caught before the commit.
   - Con: a slower fast tier for every core change.
3. **(c) Count it as an escape of its own kind.**
   - Pro: visible in `test:report`; tells us whether (b) is worth it.
   - Con: a new kind in the run log.

**Recommendation.** (c) at least; (b) as well if 13 s fits the fast budget.

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** Counting first gives the evidence for (b).

**What it changes.**
- **Spec:** none. **ADR:** an amendment to ADR 049 (and ADR 042 if (b)). **Findings:** none (reviewer 4's question). **Tests:** `analysis.test.ts`: an Evolu-only failure is reported as its kind.

---

### Q63. The perf budget test off Apple Silicon

**The question.** On a machine where the budget isn't enforced (the VPS), should `tests/perf/budget.test.ts` print its numbers (a), or should its comment say it only checks the dataset there (b)?

**Today.** `tests/perf/budget.test.ts:5-6` says the numbers "are reported but not enforced"; nothing prints them.

**Options.**
1. **(a) Print them.**
   - Pro: the VPS's full run shows a trend.
   - Con: a little output.
2. **(b) Correct the comment.**
   - Pro: nothing to add.
   - Con: no numbers from the VPS.

**Recommendation.** (a).

**Decision (owner, 2026-10-16, in conversation).** (b): correct the comment; the owner chose it over the recommendation.

**Why.** The numbers are already measured; printing them is what the comment promised.

**What it changes.**
- **Spec:** none. **ADR:** none. **Findings:** R-89. **Tests:** none.

---

### Q64. Should `docs:check` hold ADR back-links and the owner map's paths?

**The question.** Should `docs:check` refuse an ADR that amends or supersedes another without the other's Status line and index row naming it back, and a backticked repo path in `docs/architecture.md` §1 or an ADR's "Where this lives" that doesn't exist?

**Today.** The ADR README requires links both ways (`docs/adr/README.md`, Rules); about 20 Status lines and 30 index rows lack them (R-89). `docs/architecture.md:101` names `ICON_NAMES`, gone since ADR 116. Nothing checks either.

**Options.**
1. **Yes, both checks**, as a module with unit tests per §2's scripts rule.
   - Pro: would have caught every item in R-89's ADR and owner-map lists.
   - Con: a first pass to fix the existing gaps; a new guard rail.
2. **Back-links only.**
   - Pro: smaller.
   - Con: the owner map's drift stays unchecked.
3. **No; fix the text now and rely on reviews.**
   - Con: the drift returns.

**Recommendation.** Option 1.

**Decision (owner, 2026-10-16, in conversation).** The recommendation.

**Why.** Both drifts are mechanical to detect, and the docs are the source of truth Phase 4 starts from.

**What it changes.**
- **Spec:** none. **ADR:** a new guard rail is the owner's yes (ADR 046 decision 8). **Findings:** R-89. **Tests:** unit tests of both checks.

---

## From the audit of the 2026-10-01 review (2026-10-16)

All three answered by the owner the same day, in conversation: the recommendation each time.

### Q65. While a flagged property is keyed like a built-in field, what does that name mean in a view? (R-125)

**Today.** A property whose key breaks [DATA-26] (say `title`, arrived by sync) is left out of `tasks_v`; a view naming `title` reads the built-in, which no rule says, and [PROP-12] says such a view needs repair. Renaming the property ([PROP-22]'s fix) rewrites `title` in every view to the new key (`renameKeyInViews`), built-in views included.

1. **(a) The built-in.** `title` in a view always means the built-in; [PROP-22] says so; renaming a property whose key is a built-in's name rewrites no view.
   - Pro: views keep working; the rename can't damage them. Con: a view that really meant the property (made on an old version) silently shows the built-in.
2. **(b) Needs repair.** Every view naming `title` is flagged while the property exists; the rename asks which of them meant the property.
   - Pro: nothing is guessed. Con: many views flagged for a rare property; a new question in the rename.

**Recommendation.** (a): the key could only have been valid before [DATA-26] or on a device that broke the rule, and (b)'s question can't be answered well without knowing the view's history.

### Q66. Should `Tx.update` refuse a row that doesn't exist? (R-120)

**Today.** It writes anyway, and storage creates a partial row (only the given columns). Core's writes read their row first today, so none is known to reach it; Phase 4's agent passes ids from outside.

1. **(a) Refuse.** `Tx.update` throws a `CoreError` when the row can't be read; a write that may create uses `upsert`.
   - Pro: a wrong id can never make a junk row, whatever the caller forgot. Con: a guard for a case no caller reaches today (CLAUDE.md: no defensive checks for things that can't happen); one read is already made (`capture`), so it costs nothing.
2. **(b) The operations stay the only check.**
   - Pro: nothing changes. Con: each of 28 call sites must keep reading first.

**Recommendation.** (a): `capture` already reads the row, so the check is free, and Phase 4 makes "can't happen" untrue.

### Q67. Remove the eleven floating promises now? (R-121)

**Today.** The owner's rule (2026-10-02): existing ones are removed as their code is touched. Eleven are left, one (`void s.endDrag().then(focusList)`) able to drop a rejection.

1. **(a) Now**, one unit; the baseline goes to zero. 2. **(b) Keep the rule**; R-121 then carries only the git-failure test.

**Recommendation.** (a): eleven small lines, and the rule then holds at zero like the tests' rule (ADR 097).
