# Architecture review, 2026-10-16 (periodic, before Phase 4)

This review follows [prompt.md](prompt.md). It covers the code at 85161fa. The open questions are worked out in [2026-10-16-decisions.md](2026-10-16-decisions.md).

Ids continue the 2026-10-01 review's numbering, so they stay unique across reviews: findings R-56 to R-118, questions Q36 to Q64; then, from the audit of the 2026-10-01 review (2026-10-16), findings R-119 to R-125 and questions Q65 to Q67.

**How it was done.** Five reviewers worked in parallel, all read-only:
1. `core`, `filter` and `storage`;
2. `apps/app` and `store.ts`;
3. `packages/ui`;
4. tests and `scripts/`;
5. spec and ADR agreement, and Phase 4 readiness.

They wrote 70 findings and 29 open questions. Merged and de-duplicated, that is **63 findings** and **29 questions**. The merges:
- where an inherited value comes from (`__from`), found by reviewers 1 and 2: R-59;
- `testCore()` files that never run on Evolu, found by reviewers 1 and 4: R-104;
- Settings → Properties' commands addressed by key, found by reviewers 1, 2 and 5: R-113;
- the detail pane's property field saved to the selection, and the five ways of keeping a draft, found by reviewers 2 and 3: R-79;
- editors that write back what they opened with, and JSON compared as text (reviewers 5 and 1): R-110;
- docs and comments that no longer describe the code (reviewers 1, 3, 4 and 5): R-89.

The appendix maps every reviewer id to its R id.

**What was checked by hand at 85161fa.** Every structural finding, and every finding a reviewer called a bug, was read again at its cited lines:
- S-1: `Tx.changed` (`packages/core/src/tx.ts:105-117`), `saveView` (`apps/app/src/state/editor.ts:171-187`), `updateView`/`namedColumns` (`packages/core/src/operations/views.ts:74-90`), `editTaskInRow` (`packages/core/src/operations/tasks.ts:238`), and the sync test that reads inside `concurrently()` (`tests/sync/views.test.ts:25-31`);
- S-2: `validatePatch` (`packages/core/src/tasks.ts:59-70`) and `isPatchField` (`operations/tasks.ts:203`);
- S-3: [DATA-03], [FILT-09], [DROP-02] and `createContext` (`packages/core/src/context.ts:33`);
- C-2: `getSetting`, `weekStart`, `inheritedFields` (`packages/core/src/settings.ts:9-52`) and `settingProblem` (`operations/settings.ts:43-48`);
- C-5: `updateTaskTx` (`packages/core/src/tasks.ts:126-134`) against `statusOf`;
- A-2: the store's surface (`apps/app/src/store.ts:283`, `openSettings: settings.open`), `settings.open` (`state/settings.ts:88-102`), `quick.type`/`quick.save` and `property-settings.ts:76-91`;
- A-3: `schema:` in the command context (`apps/app/src/state/commands.ts:86`) and `trackChanges` (`apps/app/src/changes.ts`);
- A-4: the five property commands (`packages/core/src/commands/properties.ts:20-63`, `commands/settings.ts:17-25`);
- A-5: `App.vue:383-385` and `PropertyEditor.vue:28-41`, `:76-81`;
- C-1, C-3, C-4, C-6, C-7, C-11, C-16, C-18, S-4, S-6, T-4, T-5, T-7: the cited code, and the counts by `git grep`.

Two probes were run again in the scratchpad:
- **U-1**, with `tsx` on ui's own `builder.ts` and `format.ts`. All five bugs reproduce: the Inbox filter's Builder rows fail with "inbox needs yes or no.", a Builder value `a=b` or `a<b` is refused, a value with a backslash and a space is refused, the pill shows `title contains "a · b ≤ c"`, and a quoted value shows its quotes in the value box.
- **T-3**, in a scratch git repo: after `git mv packages/core/src/a.ts scripts/a.ts`, both `git diff --cached --name-only` and `git diff --name-only HEAD~1 HEAD` print only `scripts/a.ts`.

**What fell or changed.** No finding was dropped. These were corrected or downgraded:
- A-4's step "the palette's property commands resolve the key at the pick" is dropped: all five commands are `palette: false` (`packages/core/src/commands/properties.ts:14`, `:23`, `:33`, `:46`, `:57`).
- A-3's proposed `upToDate()` can't be `count === refreshedAt`: `catchUp` sets `refreshedAt = count` when a refresh *starts* (`apps/app/src/changes.ts:24`), before the new schema is stored. R-112's step says what it must mean instead.
- C-14 calls `TODAY` in `packages/core/src/testing.ts:16` unused. It is read in its own file (`:24`); only its export is unused.
- Reviewer 3's "checked and fine" names `ICON_NAMES`. It is gone since ADR 116 (`packages/ui/src/logic/icons.ts` has only `IconName`); reviewer 5's S-9 is right, and `docs/architecture.md:101` is stale (R-89).
- S-5 rated the key-addressed property commands debt; A-4 rated them structural. Merged as structural (R-113): it is identity by value, which §4 rule 5 forbids, and sync is what makes it wrong.
- C-17 (JSON columns compared as text) stays a **suspicion**: no app path was found that re-encodes a stored value differently. It is folded into R-110 as a sub-item.
- These stay labelled **suspicion** as their reviewers wrote them: A-2's effect on lingering, A-6 (confirmed by reading, not run), U-3's screen-reader reading, U-14's toast above a modal, T-5's core module importing `testing.ts`, T-9's ESCAPE from an empty target list, C-15's chunk size.

Line numbers refer to 85161fa.

Severity: **structural** = will spread or block Phase 4; **debt**; **minor**. **★** marks a finding to do, or decide, before Phase 4 starts.

Counts: **8 structural, 24 debt, 31 minor**. 15 are marked ★. With the seven findings carried from the audit of the 2026-10-01 review (R-119 to R-125, Category 8, added 2026-10-16): 70 findings, **9 structural, 25 debt, 36 minor**, 16 ★ (R-120).

---

## 1. Summary: the most important structural problems

1. **Editors save what they opened with, not what the person changed** (R-110). The view editor sends every column from its draft. `updateView` always writes `name`, `filter` and `layout`. The row editor always writes the title. `Tx` compares each value with the row as stored now, so a field another device changed while the editor was open differs from the stale draft and is written back. Once sync is on, a rename on the phone is undone by a filter change saved on the Mac. ADR 084 decision 2 claims this can't happen; its test reads the view just before writing, which isn't the editor's case. The detail pane already does it right for the title.

2. **Identity by value in two command paths** (R-113, R-112).
   - Settings → Properties selects a property by id but sends its key to every command. Keys are renamed, and under sync two properties can share one for a while ([DATA-39]), so an edit or a delete can land on the wrong property.
   - The store hands commands the schema from the last refresh, while core's contract says "the current schema". On one device it is always fresh. With sync, a queued command decides what to write from a schema a synced change has already replaced.

3. **Synced values are read without the check every write applies** (R-111). `settingProblem` guards every write and every import, but `getSetting` parses without a guard and `weekStart`/`inheritedFields` trust what they get. A week start of `9` shifts every "this week" filter; a stored `"false"` counts as inherited; malformed JSON makes `loadSchema` throw, so no refresh succeeds. Views, properties and statuses all have tolerant readers; settings have none. A view's `sort` has the same gap (R-72), and so do order keys (R-116).

4. **The agent's spec forces the read-modify-write §4 rule 2 forbids, and leaves "today" to the host** (R-114, R-115, R-96).
   - The agent can change tags and multi-select options only by writing whole lists across two tool calls. `create_task` silently ignores a field it doesn't know, while `update_task` refuses it.
   - ADR 035's home time zone is in Phase 4's scope but in no spec ID. [DATA-03], [FILT-09] and [DROP-02] say "the device's local timezone", which on the VPS is the wrong day for half the night.
   - Several [AGENT] rules can't be met as written: `updated_by` exists only on tasks, `run_view` doesn't say whether it takes an id or a name, and `read_only_sql` names a validator that accepts only an expression.

5. **The store still has two ways to run an action** (R-78, R-77, R-80). ADR 053 and [CMD-47] say everything that changes the screen or reads storage is queued. Opening Settings, closing a screen, opening Help, "New view", saving the quick filter, the type-change preview and "New property" all run outside the queue. "New property" reads a free key outside the queue and writes it in a later job. Six hand-written copies of "a screen takes the list's place" each clear something different, and a right-click on a sidebar view takes a second path that skips [UI-67]'s question.

6. **Filter text has a second writer and reader in ui, and it is wrong** (R-57). The view editor's Builder and the filter pill build and strip filter syntax with regexes over `formatFilter`'s output. The Inbox view can't be edited in the Builder ("inbox needs yes or no."), values with `=`, `<` or a backslash are refused, and the pill rewrites text inside quoted strings. Filter owns the grammar; ui needs a value-level reader and writer from it.

7. **Tests have no owner for "a row another device wrote"** (R-102, R-103, R-104). E2E has `syncedChange()`, enforced by a signature. Unit and sync tests make about 60 raw `storage.mutate` calls in 23 files, plus six local helpers, unsigned by any device, and the signature checks only reads. Phase 4 adds a sync-shaped write to almost every test it touches. Test cores and clocks are still built about six ways (R-39 half done), and four files that call `testCore()` never run on Evolu.

8. **Tool gates read paths in ways that miss changes** (R-98, R-97, R-99). The review gate, the spec-before-code rule and the full run's plan use `git diff --name-only`, which drops a rename's old path, so moving product code out of `packages/` needs no review and no spec. ADR 115 fixed this class in one place only. "Every `npm run` waits for a full run" holds for four scripts. "What counts as test code" is defined five ways that disagree.

9. **Domain rules are carried out in more than one place** (R-56, R-73, R-95). A drop plan has one owner, but carrying it out has three copies that already differ (a tag added without de-duplicating, a query per multi-select change). Moves work out inheritance with their own SQL, which includes properties no reader sees. A drop on the Logbook completes a parent without [TREE-11]'s question, because the rule's `status → done` goes through `updateTaskTx`, not `completeTasks`.

10. **Each shared look and each per-type word list is copied per component** (R-64, R-62, R-63). ADR 111's "a look several components share is one class" was applied to two looks; eleven more are copied, and two have drifted. A property type's name has five word lists; Settings → Properties shows a custom yes/no as "checkbox" and the built-in Inbox as "yes / no" in the same list.

---

## 2. Findings

### Category 1: duplicate sources of truth

#### R-56 A `Change` list is carried out three times, and "add or remove an item of a list" is written four times
- **Status:** done, 2026-10-17: `afterRules(own, inherited, changes, schema)` (`packages/core/src/rule-changes.ts`) is core's one interpreter of a `Change` list: a task's own values after the rules (an added option adds to what the task shows, `inheritedLists`, ADR 084; an unknown option dropped, ADR 087), plus the parent and the other task fields `OwnValues` doesn't hold, so the Canonical's `OwnValues`-only shape was widened. `createTaskInViewTx` builds the new task from it (typed values win, a cleared tag list keeps the typed tags, [CMD-42]); `applyChangesTx` writes its difference from the task's own values through the task's writers, and its own `tasks_v` query per multi-select change is gone (and with it R-71's hand-quoted identifier, `SELECT "${property.key}"`). Test: a property test, `rule-changes.test.ts` (random changes on random top-level tasks, written and read back, equal to filter's `applyChanges` on tags, dates, a flag, a multi-select and a duration; it fails when the interpreter drops a remove or writes a wrong date). Not folded: `operations/tasks.ts`' `listAfter`, the commands' list rule, which toggles over several tasks ([CMD-25]), a different job. The [DROP-*], [CMD-25] tests pass unchanged.
- **Severity:** debt.
- **Evidence:**
  - `packages/filter/src/invert.ts:177-199` `applyChanges(row, changes, ctx)`: the pure interpreter every plan is judged by (`drop-rules.ts:113`, `:118`).
  - `packages/core/src/views.ts:212-248` `applyChangesTx`: the same per-field dispatch (`parent_id` → `moveTaskTx`, flag → `setFlagTx`, `tags`, multi-select add/remove with its own `tasks_v` query at `:235`, other property, else `updateTaskTx`).
  - `packages/core/src/views.ts:300-327` `createTaskInViewTx`: a third copy, applied into a `NewTask`. Its tag add (`:318`) pushes without de-duplicating; its multi-select add/remove (`:322-326`) repeats `:237`.
  - `packages/core/src/operations/tasks.ts:148-152` `listAfter`: a fourth add/remove/toggle.
  - The copies already differ: `applyChanges` sorts an added item and the writers don't; `applyChangesTx` queries `tasks_v` once per multi-select change although `applyViewToTasksTx` decoded the rows just before (`views.ts:263-267`).
- **Canonical:** one pure function in core, `ownValuesAfter(own, changes, schema)`, returning the next own values in the `OwnValues` shape `own-values.ts` already uses, with `listAfter` beside it as the one list rule. `createTaskInViewTx` writes its result through `createTaskTx`; `applyChangesTx` diffs it against `ownValues(row)` and writes the difference through the existing `…Tx` functions, as `editTaskInRow` already does (`operations/tasks.ts:232-246`). Core's writer owns this because it decides what is stored (§2); filter's `applyChanges` stays the evaluator's prediction.
- **Migration:**
  1. Extract `ownValuesAfter` from `createTaskInViewTx`'s loop, with `listAfter` moved beside it.
  2. `createTaskInViewTx` uses it.
  3. `applyChangesTx` computes `ownValuesAfter(ownValues(row), …)` from the row it is given and writes the difference.
  4. Delete the per-field dispatch.
- **Spec/ADR:** none. A line in ADR 068's "Where this lives". Do it together with R-95, which changes the `status` branch.
- **Tests:** a property test in `drop-rules.test.ts`: random changes on random rows, written, read back with `readTask`, compared with `applyChanges` on the fields that don't inherit (the [INV-26] case excepted). The [DROP-*] and [CMD-25] tests unchanged.

#### R-57 The Builder and the filter pill write and read filter syntax by string surgery, with five confirmed bugs
- **Status:** done, 2026-10-16 (ADR 119, the owner's Q48 and the ADR's details accepted in conversation): filter's `formatConditionValue`/`readConditionValue` (the grammar's start rules `BoxValue`, `BoxItems`) for the Builder and the rule editor's dates, `formatFilter(…, { symbols: true })` for the pill, `LIST_OPS` one list, signature `filter-text-surgery` (one-line form; its blind spot named in ADR 119). Tests: `packages/filter/src/roundtrip.test.ts` ([UI-20] property, [VIEW-04]), `packages/ui/src/logic/builder.test.ts` (the five bugs), each failing on the old code.
- **Severity:** debt (user-visible bugs, one on a built-in view; fix soon).
- **Evidence:**
  - The owner: `packages/filter/src/format.ts:121-126` (`word()` decides bare or quoted; `quote()` escapes `\` and `"`), `:115-116` (`relDate`), `:85-92` (a yes is the bare alias, [FILT-21]); the grammar's `RelDate`/`Range` (`packages/filter/src/grammar.peggy:79-89`); `NAMED_REL_RANGES` (`packages/filter/src/ast.ts:40`).
  - ui's second writer: `packages/ui/src/logic/builder.ts:69` (`quoteIfNeeded`: quotes only on whitespace and `& | ! ( ) [ ] , #`, never escapes `\`), `:90-103` (`conditionText` writes `no x`, `has x`, ranges and lists by hand), `:96` (its own copy of the named ranges).
  - ui's second reader: `builder.ts:72-87` (`valueText` strips `^alias = `, `^alias (in|within) `, `^#` from `formatFilter`'s output).
  - `packages/ui/src/logic/editor.ts:48` (`REL_TEXT`, a second `today±Nd` parser) and `:54` (a second writer of it).
  - `packages/ui/src/logic/format.ts:128-133` (`filterSummary` rewrites the whole text with `.replace(/ & /g, ' · ')` and friends, inside quoted strings too).
  - **Confirmed by running ui's code** (probe at 85161fa):
    - The Inbox view's filter (`packages/core/src/views.ts:68`) gives the Builder row `inbox eq "inbox"`, and `fromBuilder` fails with "inbox needs yes or no." at row 2. Any Builder edit of the Inbox, or of any view with a bare yes/no condition, shows that error and blocks Save.
    - A Builder value `a=b` or `a<b` is left bare and refused by the parser.
    - `C:\dir name` is quoted without escaping and refused.
    - The pill for `title contains "a & b <= c"` reads `title contains "a · b ≤ c"`.
    - A quoted value shows its quotes in the Builder's value box (`"a=b"`).
- **Canonical:** filter owns every piece of filter text. It exports a value-level reader and writer: `formatConditionValue(condition, ctx)`, its inverse `readConditionValue(field, op, text, ctx)` (the grammar's value rules as a peggy start rule), and `formatRelDate`/`readRelDate`. The Builder builds a `Condition` from the reader instead of writing whole filter text and parsing it again. The pill's prettifying becomes a `formatFilter` option applied to tokens, never to quoted strings. Filter is the one place that knows quoting, keywords and the bare yes form; the second writer has drifted three ways. The API's shape is Q48.
- **Migration:**
  1. Add the reader and writer in filter, with round-trip property tests over `packages/filter/src/arbitraries.ts`.
  2. Rewrite `valueText`, `conditionText` and `itemFilter` on them; delete `quoteIfNeeded`, the range regex and the alias stripping.
  3. `editor.ts`'s `REL_TEXT` and its `today±Nd` writer call `readRelDate`/`formatRelDate`.
  4. `filterSummary` calls `formatFilter(…, { pretty: true })`.
- **Spec/ADR:** no spec change (it restores [UI-20] "the Builder, Text and SQL tabs can't disagree" and [VIEW-04]). An ADR for filter's new value-level API (Q48). An owner-map row naming it.
- **Tests:** `builder.test.ts`: `fromBuilder(toBuilder(f)) ≡ f` over the arbitraries, plus [UI-20] cases for the Inbox filter, `a=b`, a backslash and a yes/no property; `format.test.ts`: `filterSummary` keeps quoted text as written; a signature `filter-text-surgery` (`formatFilter(` followed by `.replace(` outside filter).

#### R-58 Facts about tables live in four lists, and the export's has no completeness check
- **Status:** done, 2026-10-17: one catalogue, `packages/core/src/tables.ts` (a `Record<TableName, { trash, signed }>` in export order, so the type checker refuses a new table until it is described); `SYNCED_TABLES` (export and import), `hasTrash` (`lifecycle.ts`, was `WITH_TRASH`) and `isSigned` (undo, was `SIGNED`) are derived from it, and the three lists are gone. `tables.test.ts`: every `TableName` exported once ([EXP-01]), and each fact held to the storage's `SCHEMA` (signed where a row has `updated_by`, a Trash where it has `purged_at`). Searched for other lists of table names (`'task_tag'`, `'property_def'` and the rest, quoted, in core): `EXPORTED`'s filters (only the tables it filters, by key) and the import's checks (one check per table, by key) are maps keyed by table, not lists. R-85 reads `isSigned`.
- **Severity:** minor (export is the backup, so a new table left out would lose data silently).
- **Evidence:** `TableName`/`SCHEMA` (`packages/storage/src/adapter.ts:13`, `packages/storage/src/schema.ts:11`); `SYNCED_TABLES`, a hand list in dependency order with no check that it covers `TableName` (`packages/core/src/export.ts:9`), used by import too (`operations/import.ts:84`, `:91`); `WITH_TRASH` (`packages/core/src/lifecycle.ts:11`); `SIGNED` (`packages/core/src/undo-rows.ts:11`); `EXPORTED`'s filters (`export.ts:19-24`).
- **Canonical:** one table catalogue in core, a `Record<TableName, { trash, signed, exportOrder, … }>`. The type checker then refuses a new table until it is described. The three lists are derived from it.
- **Migration:** add the record; derive `SYNCED_TABLES`, `WITH_TRASH` and `SIGNED`; delete the lists.
- **Spec/ADR:** none.
- **Tests:** type-level; `export.test.ts` `[EXP-01]`: every `TableName` is exported.

#### R-59 Where an inherited value comes from is decoded in the app; derived column names are spelt in seven files
- **Status:** done (2026-10-17): filter's `ownColumn`, `fromColumn`, `rankColumn` name the derived columns everywhere (the SQL rename's `DERIVED` is built from them); core's `inheritedFrom(task, schema)` with tests (a parent, a grandparent, a property, an own value, a cycle); the pane maps its ids to titles, with one fallback; the signature `own-column-in-ui` covers `__from` and the two name functions.
- **Severity:** debt.
- **Evidence:**
  - `apps/app/src/state/panes.ts:62-70` reads `` t[`${f}__from`] `` and decides "inherited when `from !== t.id`". That is what a stored value means, which §2 puts in core. The fallback `'a parent task'` is written twice. `ownValues(t, s)` is recomputed per flag inside the same map (`:67`).
  - Core owns `__own` (`packages/core/src/own-values.ts:2`, signature `own-column-in-ui` at `scripts/arch/signatures.ts:213`, pattern `__own` only); nothing in core reads `__from`.
  - The suffixes `__own`/`__from`/`__rank` are built by hand in `packages/filter/src/fields.ts:109`, `:189`, `:192`; `filter/src/sql.ts:141`; `filter/src/compile.ts:116`; `filter/src/evaluate.ts:66`; `filter/src/invert.ts:196`; `packages/core/src/tasks-view.ts:97-118`; `core/src/query.ts:132-138`, `:226`; `core/src/own-values.ts:19-46`.
- **Canonical:** filter's `fields.ts` owns the column names (`ownColumn`, `fromColumn`, `rankColumn`, and `DERIVED` from them). Core's `own-values.ts` adds `inheritedFrom(task, schema)`: per field, the source task's id when the value is inherited. The pane only maps ids to titles. The agent and a phone then read the same answer.
- **Migration:** add the name functions → replace the template strings → add `inheritedFrom` with tests → switch `panes.ts` → widen the signature to `__(own|from)\b` in apps and ui.
- **Spec/ADR:** none (ADR 075 move 2 covers it). An owner-map row "Where an inherited value comes from".
- **Tests:** `own-values.test.ts` `[UI-44]`: own, inherited from a parent, from a grandparent, and in a cycle (no source). The widened signature.

#### R-60 The order of a date-grouped list is decided in core and again in ui; plain character order is written four times
- **Status:** done (2026-10-17): `displayOutline` gives a date grouping's items in group order in both modes (one `groupOrder`), and ui's `buildRows` draws them as given; [VIEW-18] says where "No value" goes. Plain character order is filter's `ordinal` (`packages/filter/src/text-order.ts`, not `ordering.ts` as proposed: `json.ts` needs it and `ordering.ts` → `tx.ts` → `json.ts` would be a cycle); eight copies replaced (the four named, and `canonicalJson`, `repairCycles`, `repairOldTypeValues` twice); the signature `hand-written-ordinal`.
- **Severity:** minor.
- **Evidence:** core sorts groups in context mode (`packages/core/src/display.ts:159`) and only labels items in flat mode (`:138-142`); `packages/ui/src/logic/rows.ts:78-89` (`groupByDate`) regroups and sorts again, so in flat mode ui alone decides. Plain character order: `packages/core/src/ordering.ts:21` (`ordinal`, private), `display.ts:68` (`textOrder`), `packages/core/src/tags.ts:18`, `packages/ui/src/logic/rows.ts:85`.
- **Canonical:** core's `Outline` carries groups in order for both modes (the agent and a phone need the same order); ui only draws headings. `ordering.ts` exports `ordinal`, the one place that says why `localeCompare` is wrong, and the copies use it.
- **Migration:** move flat-mode grouping into `displayOutline` → `rows.ts` takes groups as given → export `ordinal`.
- **Spec/ADR:** none.
- **Tests:** `display.test.ts` `[VIEW-18]`: a flat grouped view's groups come in date order, "no value" where the spec puts it.

#### R-61 Small duplicate helpers in core's reads
- **Status:** done (2026-10-17): `decodeOutlineRow` and `idsIn` in `query.ts` (both outline reads, `queryTasks`' two queries); a live task by id is `liveTask` in `pinTaskAsView` too, and the Trash's titles come from the schema's `taskState` (it knows tasks in the Trash), not a raw query; `inChunks(ids, read)` with one named size, `IN_CHUNK` (its doc says it is ADR 063's choice, not a measured limit), under `rowsWithIds` (the import's and undo's row reads) and undo's read of children, which also chunked by hand; `openBelowCte` is the one walk for the open tasks below a task, read by `queryTasks`' count and `openDescendantIds` (which so loses its second, unchunked `IN` query). The other `IN (…)` lists (rows a view shows, `matchingIds`) stay unchunked: they are bounded by what a list holds, far under SQLite's own limit on variables. Tests: the existing ones (core's 780 pass unchanged), plus R-120's review note: an upsert then an update in one step, and `touch` on a missing row.
- **Severity:** minor.
- **Evidence and canonical, one per item:**
  - Outline rows decoded twice, the same six lines (`packages/core/src/query.ts:203-210`, `:233-239`), and the id clause built twice (`:155-156`, `:198`) → one `decodeOutlineRow`, one `idsClause(ids)`.
  - A live task by id: `liveTask` (`packages/core/src/tasks.ts:95-99`) is copied in `operations/views.ts:143-144`; `packages/core/src/commands/trash.ts:10-11` runs a raw `storage.query` for a title `schema.taskState(id).title` already has (`query.ts:109`) → `liveTask`, and the schema's `taskState`.
  - Chunked `IN` reads: chunks of 500 in `undo-rows.ts:42` and a literal `500` in `operations/import.ts:43-44`; other `IN (…)` lists aren't chunked (`tasks.ts:267`, `views.ts:206`, `:266`, `query.ts:155`) → one `inChunks(ids, fn)` with one named size. Whether Evolu's SQLite needs a limit at all is a **suspicion** (ADR 063 gives no reason for 500).
  - Open tasks below a task, in SQL twice (`query.ts:164-169`, `tasks.ts:263-270`) → one CTE helper.
  - (The three property-by-key lookups go with R-113.)
- **Migration:** mechanical, each item alone.
- **Spec/ADR:** none.
- **Tests:** existing.

#### R-62 A property type's name has five word lists; Settings → Properties shows two names for yes/no in one list
- **Status:** done (2026-10-17): [PROP-25] (Q52 (a): "Yes / no", "Select", "URL"); filter's `typeLabel(type, form)` with a test over every type; Settings → Properties' menu, list and sentences, its built-in rows, completion's hints, the Builder's condition and Help's Values table read it; signature `type-word-list`. The Builder's value placeholders stay with R-63 (examples, not names).
- **Severity:** debt.
- **Evidence:**
  - `packages/ui/src/components/PropertySettings.vue:21-24` (`TYPES`: boolean "Checkbox", select "Select, ordered", url "Link"), used for the type menu and, by string surgery, for the list (`:115`, `typeLabel(p.type).split(',')[0]?.toLowerCase()`).
  - `packages/ui/src/logic/fields.ts:13` (`TYPE_TEXT`: boolean "yes / no"), drawn in the same list's built-in rows (`PropertySettings.vue:121`). A custom yes/no reads "checkbox", the built-in Inbox "yes / no".
  - `packages/ui/src/logic/quick-entry.ts:100-103` (`KIND`: "yes/no", "multi-select", long_text "text").
  - `packages/ui/src/components/ViewEditor.vue:152`, `:171` (`typeOf(field).replace('_', '-')`) and `:66-67` (`valuePlaceholder`, a sixth per-type map).
  - `packages/core/src/creating-help.ts:44-67` (Help's "Values" kinds).
- **Canonical:** one list beside `PROPERTY_TYPES` in `packages/filter/src/fields.ts`: `typeLabel(type, form)` with forms `name` and `hint`, like `builtinName(name, form)` (ADR 068). Filter already holds the built-in fields' types, and a built-in's type must be worded as a custom one's.
- **Migration:** add the function with a test over every `FieldType`; switch the four ui sites; Help reads it for the type part.
- **Spec/ADR:** the words are a spec choice (Q52), then a line in [PROP-21]/[PROP-04].
- **Tests:** every `FieldType` has a label in each form; a signature against an object literal with both `multi_select:` and `long_text:` keys outside the owner.

#### R-63 [PROP-20]'s "not a value" words and the duration example are written in four places, one a component
- **Status:** done (2026-10-17): core's `notAValue`, `notAValueNote` and `DURATION_EXAMPLE` (`values.ts`) for the panes, the picker and its placeholder and the rule editor; the filter's short-form wording is one `DURATION_NEEDS` (`durations.ts`) for its two readers. `[PROP-20]` test in `values.test.ts`; signature `value-words`. The Builder's value placeholders are examples of filter text, left in `ConditionRow`.
- **Severity:** debt.
- **Evidence:** `packages/ui/src/components/PropertyEditor.vue:83` ("Not a duration: 15m, 1h 30m…" / "Not a number", in a template, and "Not a number" for every type but duration); `packages/ui/src/logic/fields.ts:26-27`; `packages/ui/src/logic/editor.ts:61` (`RULE_ERRORS`, other words); `apps/app/src/state/pickers.ts:127` (placeholder); `packages/filter/src/literals.ts:44` ("a duration such as 45m or 1h 30m").
- **Canonical:** core's values module (`packages/core/src/values.ts`, the owner of `parseValue`) exports `valueProblemText(type)` and `DURATION_EXAMPLE`. §1 "Wording a spec ID defines": core, beside the reader; components keep only fixed labels.
- **Migration:** add them with a [PROP-20] test; PropertyEditor, `typedValueItems`, `RULE_ERRORS` and the picker's placeholder use them.
- **Spec/ADR:** none if the words stay.
- **Tests:** `values.test.ts` `[PROP-20]` per type; a signature: the literal `1h 30m` outside core and filter.

#### R-64 One look drawn per component: ADR 111's shared-class rule was applied to two looks, and eleven more are copied (two have drifted)
- **Status:** done (2026-10-17, ADR 132): every look the review listed is one class in `app.css` (names in ADR 132 decision 1, with `.modal-overlay`/`.modal-dialog` and `.bare-button` in place of `.overlay`/`.dialog`/`.icon-button`, and `.nav-tab`, `.form-control` added), and `ScreenHeader`, `PaneHeader`, `SettingsItem`, `ConditionRow` own the repeated markup; the two drifts are the owner's Q55 choices, a third (Settings → Properties' default buttons) and the combobox's missing shadow are D7–D8. The guard is a fingerprint test in `design.test.ts`, which found seven more frameless buttons on its first run. Each commit's strict snapshots changed only the pictures the decisions name.
- **Severity:** debt.
- **Evidence (each a copy of the same declarations):**
  - small uppercase label (`--text-label`, 600, `0.07em`, uppercase, `--mute`): 14 copies (`BulkPane.vue:111`, `ChipChooser.vue:117`, `Combobox.vue:139`, `CreatingTasksHelp.vue:84`, `DetailPane.vue:286`, `DragOverlay.vue:100`, `EntryField.vue:496`, `HelpPage.vue:19`, `HelpPane.vue:30`, `HelpScreen.vue:56`, `SettingsList.vue:33`, `SettingsPanel.vue:27`, `Sidebar.vue:175`, `ViewEditor.vue:363`);
  - a muted field label (`ViewSettings.vue:124`, `TagSettings.vue:134`);
  - pane title (`DetailPane.vue:204`, `BulkPane.vue:81`, `HelpPane.vue:47`) and panel title (`SettingsPanel.vue:35`, `ViewEditor.vue`);
  - a pane's × (`DetailPane.vue:185`, `BulkPane.vue:88` padding 0; `HelpPane.vue:38` padding 4px: **drifted**); a screen's × and tabs (`SettingsScreen.vue:234`/`:216`, `HelpScreen.vue:68`/`:94`);
  - a screen's header frame, markup and CSS (`ViewHeader.vue:41-71`, `TrashScreen.vue:93-126`);
  - modal overlay (`ConfirmDialog.vue:86-92`, `PickerDialog.vue:83-89`); dialog surface (`ConfirmDialog.vue:94-107` uses `--radius-row`, `PickerDialog.vue:91-103` `--radius-box`, which `tokens.css` says a dialog uses: **drifted**);
  - popover surface: `app.css:37` `.popover`, but `Combobox.vue:102` `.pk-popover` draws its own without the shadow;
  - primary button (`ConfirmDialog.vue:138`, `PropertySettings.vue:356`, `ViewEditor.vue:739`); danger text for `CommandButton`'s `danger` class written by each parent (`BulkPane.vue:138`, `TrashScreen.vue:199`), against ADR 104's goal;
  - a highlighted list item and its hint (`Combobox.vue:148`/`:181`, `EntryField.vue:478`/`:491`, `ContextMenu.vue:47`);
  - repeated markup: Settings list items four times (`ViewSettings.vue:38-39`, `:47-48`, `TagSettings.vue:56-57`, `PropertySettings.vue:112-113`), while `SettingsList.vue:15` depends on each writing `aria-current="true"`; the Builder's condition row twice (`ViewEditor.vue:143-153`, `:161-171`).
- **Canonical:** ADR 111 decision 5, applied to all of them. A pure look is one class in `packages/ui/src/styles/app.css` (`.section-label`, `.field-label`, `.pane-title`, `.panel-title`, `.icon-button`, `.overlay`, `.dialog`, `.button.primary`, `.danger`, `.list-item`/`.list-hint`), and `.popover` covers the combobox too. Markup that repeats with its a11y attributes becomes a component: `ScreenHeader`, `PaneHeader`, `SettingsItem` (owns `aria-current`), the Builder's `ConditionRow`. These are the looks `tokens.css` can't own; each copy is how the two drifts happened.
- **Migration:** one look per commit, with strict snapshots (ADR 103, ADR 110) showing no pixel change except the two drifts, which the owner decides (Q55); then a guard.
- **Spec/ADR:** extends ADR 111 with the list of shared classes.
- **Tests:** a `design.test.ts` case (or signature `shared-look`) that fails on a component `<style>` block matching a shared class's fingerprint outside `app.css`.

#### R-65 "Visually hidden" is done three ways
- **Status:** done (2026-10-17, ADR 132 decision 3 as amended, D6): one `.visually-hidden` class in `app.css` for Chip's count, the entry row's live regions and the dialogs' titles (not Reka's `VisuallyHidden`, which sets `aria-hidden`); the signature `visually-hidden-by-hand`.
- **Severity:** minor.
- **Evidence:** `Chip.vue:35-45` (`.sr-only`, seven declarations); `EntryField.vue:458-464` (`.qe-live`, four, without `margin: -1px` or `white-space: nowrap`; a different reading in some screen readers is a **suspicion**); Reka's `<VisuallyHidden>` in `ConfirmDialog.vue:63` and `PickerDialog.vue:53`. Known in `docs/progress.md:216`.
- **Canonical:** one of the two (Q54); the recommendation is Reka's `VisuallyHidden`, already a dependency.
- **Migration:** Chip's count and EntryField's two live spans use it; both rules go.
- **Spec/ADR:** none; it joins R-64's list.
- **Tests:** a signature on `clip-path: inset(50%)` or `clip: rect(` outside the owner.

#### R-66 A view's tone is drawn twice and typed as any string; an option's colour names live only in ui, unchecked by core
- **Status:** done (2026-10-17): the tones with R-64's `ScreenHeader` (`ViewTone`/`VIEW_TONES` beside `IconName`, one `.tone-*` set in `app.css`, `design.test.ts` holds the two to each other; `ok`, which no view used, went). Option colours (Q47 (a), ADR 124 decision 4): filter's `OPTION_COLORS` and `optionColor` (none or unknown reads as `mute`); core's `propertyPartsProblem` refuses another colour on create, edit (only a colour it changes: a stored one carried through an options edit passes, review F1 of `ce5d17a`) and import ([EXP-09]); ui's cycle and Settings' dot read through `optionColor`; [DATA-12] says so. Tests: `fields.test.ts`, `properties.test.ts` (refused; an edit of the name passes over a stored odd colour), `import-checks.test.ts`, `property-options.test.ts`, and `design.test.ts` (a `.dot.*` rule for each colour, no other).
- **Severity:** minor.
- **Evidence:** tones: `SidebarLink.vue:118-124` and `ViewHeader.vue:113-119` (the same seven rules), values from `apps/app/src/view-style.ts:12` (`tone: string`; `'mute'` has no rule). Option colours: `packages/ui/src/logic/property-options.ts:11` (`COLORS`) and `PropertySettings.vue:424-428` (`.dot.*`); core stores any string (`packages/core/src/operations/properties.ts:121`, no check in `propertyDefProblem`), so another client or an import can store a colour this one draws as nothing.
- **Canonical:** a `ViewTone` union beside `IconName` in `packages/ui/src/logic/icons.ts`, and one `.tone-*` set in `app.css`. Option colours: depends on Q47 (recommended: `OPTION_COLORS` in filter, checked by core's option check, an unknown colour read as muted, §4 rule 3).
- **Migration:** type the tone and fold the CSS; then, per Q47, add the list, the check and a tolerant reader.
- **Spec/ADR:** [PROP-02] says which colours an option may have (Q47).
- **Tests:** a test that every `ViewTone` and option colour has its class in `app.css`.

#### R-67 Second copies of one-line rules that have an owner
- **Status:** done (2026-10-17): every item: `shortWeekday` (and `weekday-names` catches `WEEKDAY_NAMES.map(`), `withKey` in `SidebarLink`, `chipTitle` for the deadline chip, core's `DATE_FIELD_COMMANDS` for the panes' date rows, one `keyOfFor` for `keys:` (the app and the stories) and `registry.dangerOf`, `ThemePreference` in Settings (read back through `THEME_CHOICES`, no cast), `useId()` for every component's ids and `domIdOfKey` for a row's, `builtinName` in the own tints, ui's `CompletionList`/`CompletionRow`; the carried two: `decodeTaskRow` reads filter's JSON columns, the detail pane's Tags row reads `paneText('tags')`.
- **Severity:** minor.
- **Evidence (copy → owner):**
  - short weekday: `packages/ui/src/logic/format.ts:5` → filter's `shortWeekday` (`packages/filter/src/dates.ts:49`);
  - a tooltip with a key: `SidebarLink.vue:21` → `withKey` (`packages/ui/src/logic/key-hints.ts:41`);
  - an inherited chip's tooltip: `Chip.vue:19` → `chipTitle` (`format.ts:117-120`);
  - a date field's command: `DateFieldRow.vue:25` → the table in `packages/core/src/commands/defaults.ts:221`, which core should export;
  - decoding `keys:`: `apps/app/src/App.vue:29` and `packages/ui/src/stories/setup.ts:8` → one `keyOfFor` in `key-hints.ts`; the stories' `DANGER_OF` (`setup.ts:12`) → the registry's `dangerOf`;
  - theme choices: `SettingsScreen.vue:27`, `:45` → `ThemePreference` (`packages/ui/src/logic/theme.ts:12`);
  - a unique DOM id: `EntryField.vue:43`, `PropertyEditor.vue:42` (`Math.random()`), `ChipChooser.vue:23` (`useId()`); `TaskList.vue:390` fixed `id="entry-hint"`; `TaskRow.vue:111` re-derives `task-${id}` → `useId()` everywhere, row ids only from `domIdOfKey` (`rows.ts:38-41`);
  - a built-in's name: `quick-entry.ts:162` (`'Tags'`), `:164` (`'someday'`) → `builtinName`;
  - ui's `Completion`/`CompletionItem` (`quick-entry.ts:83-98`) reuse core's names (`packages/core/src/completion.ts:9`, `:24`) for another shape → rename to `CompletionRow`/`CompletionList`, or derive it.
- **Migration:** one small commit.
- **Spec/ADR:** none.
- **Tests:** the existing signatures where they fit (`weekday-names` can also catch `WEEKDAY_NAMES.map(`); a unit test for `keyOfFor`.
- **Carried from the 2026-10-01 audit (2026-10-16):**
  - R-10: the JSON columns of `tasks_v` are listed twice: `decodeTaskRow` (`packages/core/src/query.ts:127-133`) and filter's `tasksViewColumns(…).json` (`packages/filter/src/fields.ts:193`); `decodeTaskRow` reads filter's set.
  - R-34: the detail pane's Tags row writes its label, tooltip and placeholder by hand (`packages/ui/src/components/DetailPane.vue:128`, `:136-137`), where the bulk pane reads `paneText('tags')`.

#### R-68 The view editor's draft ↔ view ↔ input mappings and a new view's defaults live in the app, a third copy of the defaults
- **Status:** done, 2026-10-16: core's `NEW_VIEW` (`packages/core/src/views.ts`) holds a new view's settings once; the built-in seed (`seedSettings`), the write of a view input (`viewColumns`) and the editor's new draft use it. `draftOf`, `toViewInput` and `draftAsView` moved from the app into `packages/ui/src/logic/view-editor.ts`, beside `validDraft`; `saveView` and the quick filter's "Save as view" call them. Tests in `view-editor.test.ts`: a stored view round-trips through the draft, and a new draft starts from `NEW_VIEW`.
- **Severity:** debt.
- **Evidence:** `apps/app/src/state/editor.ts:31-40` `draftOf` (sort manual, `context`, chips `default`, pinned); `:42-47` `asView` builds a fake `View`; `:176-179` `saveView` builds the `ViewInput`. The same defaults in core: `packages/core/src/views.ts:100-110` (`seedSettings`) and `packages/core/src/operations/views.ts:39-50` (`viewColumns`). The owner map names `packages/ui/src/logic/view-editor.ts` as the owner of "what Save stores", but the app assembles it.
- **Canonical:** core owns a new view's defaults (one `NEW_VIEW` or `viewInputDefaults()`), used by `seedSettings`, `viewColumns` and the new draft. `view-editor.ts` owns draft ↔ input (`draftOf`, `toViewInput`), next to `validDraft`. `asView` becomes core's "view from an input", or the rule checks accept a `ViewInput`.
- **Migration:** add the core defaults → move `draftOf`/`toViewInput` into `view-editor.ts` → `quick-filter.ts:62` and `editor.test.ts:86` import them.
- **Spec/ADR:** none. R-110's `changedFields` lands in the same module.
- **Tests:** `view-editor.test.ts`: `toViewInput(draftOf(v))` round-trips every stored column; a core test that a new draft saved unchanged stores `viewColumns`' defaults.

#### R-69 App.vue works out what the side pane shows a second time
- **Status:** done (2026-10-17): `panes.ts`' `pane` (`bulk`, `detail`, `syntax` with what each shows, or null) is what App.vue draws and what `paneShown` asks; the sidebar's `activeId` and `screen` are the chrome module's; tests for each. The detail pane's `update` → command mapping stays in App.vue: wiring an event to the command it names, as the other pane events do.
- **Severity:** minor.
- **Evidence:** `apps/app/src/state/panes.ts:84` `paneShown`; `App.vue:368`, `:378`, `:390` repeat its three conditions. Smaller derivations in App.vue: the Sidebar's `active-id` and `screen` (`App.vue:198`, `:203`), and which command the detail pane's `update` means (`:383`).
- **Canonical:** `panes.ts` returns `pane: 'bulk' | 'detail' | 'syntax' | null`; `paneShown` is `pane !== null`; App.vue switches on it, so [CMD-50]'s "whether the pane shows anything" and what is drawn can't drift.
- **Migration:** add the computed; use it in App.vue and `paneShown`.
- **Spec/ADR:** none.
- **Tests:** `panes.test.ts` asserts `pane` for each case `paneShown` has.

#### R-70 "What Enter saves" in the row editor is worked out twice in components, with different "changed" rules
- **Status:** done (2026-10-17): `rowEditOf` (built with R-110) is computed once, in `EntryField.vue` (`rowEdit`): its summary line says "changed" exactly when that is a save, and TaskRow's Enter reads it (`defineExpose`), so the line can't promise a save Enter cancels; `followKept` (was `followEdit`, untested) and `entryTaskOf` (was TaskList's `entryTask`) are in `packages/ui/src/logic/quick-entry.ts`. Tests: `quick-entry.test.ts` ([CMD-41] kept parts moved, kept, dropped; [CMD-44] text kept as text is a save; [CMD-27] [CMD-36] the entry row's task).
- **Severity:** minor.
- **Evidence:** `EntryField.vue:129-134` (the summary; "changed" counts removed tints, read spans, kept parts, an empty title) and `TaskRow.vue:74-87` (`edit()`; counts the title, read spans and `clearOf`, not kept parts); `TaskList.vue:282-287` (`entryTask`). `followEdit` (`EntryField.vue:57-66`) has no unit test.
- **Canonical:** `packages/ui/src/logic/quick-entry.ts` gets `rowEditOf(…)`, `entryTaskOf(…)` and `followKept(…)`; the summary and Enter both call `rowEditOf`, so the line can't promise a save that Enter cancels. Core's `previewRowEdit` stays the rule for values. Note R-110 changes what `edit()` sends for the title.
- **Migration:** move the three functions with tests; the components call them.
- **Spec/ADR:** none.
- **Tests:** `quick-entry.test.ts` `[CMD-44]`: for kept-as-text only, `rowEditOf` and the summary agree.

#### R-71 SQL quoting outside its owner: three string-literal quoters, and an identifier quoted by hand
- **Status:** done (2026-10-17): the hand-quoted identifier in `views.ts` (`SELECT "${property.key}"`) went with R-56, and `tasks.ts`' inline literal with ADR 124 decision 5's `storedPropValue`; `quoteLiteral` beside `quoteIdent` replaces `tasks-view.ts`' `literal` and ui's Show SQL quoter; `sql-ident-quote` also catches a name written into SQL in plain quotes, and the new `sql-literal-quote` the literal idiom and a value written in plain quotes; a property test round-trips any text through SQLite as a literal and as a name (`tests/integration/sql-grammar.test.ts`).
- **Severity:** minor.
- **Evidence:** literals: `packages/core/src/tasks-view.ts:21` (`literal`), `packages/core/src/tasks.ts:250` (inline in `propOwn`), `packages/ui/src/logic/editor.ts:10` (Show SQL). Identifier: `packages/core/src/views.ts:235` writes `SELECT "${property.key}"` without escaping (keys are validated, so not exploitable today). The `sql-ident-quote` signature (`scripts/arch/signatures.ts:238`) matches only the `replace(/"/g, '""')` idiom.
- **Canonical:** `quoteLiteral` beside `quoteIdent` in `packages/filter/src/compile.ts`, or a bound parameter where one fits (`propOwn`'s id). `views.ts:235` goes away with R-56.
- **Migration:** add `quoteLiteral` → replace the three copies → extend the signature to hand-built literals and `"${` inside SQL templates.
- **Spec/ADR:** none; add `quoteLiteral` to the §1 row.
- **Tests:** `compile.test.ts`: `quoteLiteral` round-trips quotes through SQLite; the signature.

#### R-72 A view's stored `sort` has no reader of its own, unlike `group_by` and `chips`
- **Status:** done, 2026-10-17 (ADR 124 decision 3, Q45 (a)): `sortingOf`, `isManualSort`, `sortsSubtasks`, `sortProblems` (`packages/core/src/sorting.ts`), the one `ViewSort` and `SortField`; a stored view's `sort` is `StoredSort` (`unknown`), so the type checker refuses a raw read in every `.ts` and `.vue` file (probed: `v.sort.kind` in `drag.ts` fails `vue-tsc`), in place of the signature the Migration proposed. Every reader moved: the move keys and drops (`defaults.ts`, one rule now), `placement.ts`, the layout (`display.ts`, `loading.ts`), the drag (`drag.ts`), `settingsFields` (a non-list `fields` no longer throws inside `viewProblems`), `viewInputOf`, the editor's draft (`draftOf`) and "Sort subtasks too" (`view-editor.ts`). [VIEW-11] says how an unreadable sort reads. Found on the way: (1) since R-110 (ADR 126) saving no longer repaired a view whose grouping or sort needs repair, since the editor's opened snapshot came from the tolerant readers; it was then `storedDraftOf` (as stored), now core's `viewRepairPatch` under the person's changes (ADR 124 decisions 6–7), so the repair is sent ([VIEW-18]'s "saving it repairs it"); (2) a key rename rebuilt a fields sort without `subtasks: false`, turning "Sort subtasks too" back on; it keeps the rest of the sort, and leaves a sort it can't read as stored. Tests: `sorting.test.ts`, `views.test.ts` ([VIEW-11] needs repair, no throw), `placement.test.ts`, `commands.test.ts` (the keys agree), `properties.test.ts` ([PROP-06] subtasks kept), `editor.test.ts` (saving repairs a grouping and a sort); each fix fails them when undone alone. Searched the sort's readers by `.sort.kind`, `.sort.fields`, `.sort.subtasks` and `sort: v.sort` across `packages/` and `apps/`, then let the type check list the rest.
- **Severity:** debt.
- **Evidence:**
  - `decodeView` trusts the JSON (`packages/core/src/views.ts:143`). Grouping is read through `groupingOf` (`grouping.ts:17`), chips through `chipsModeOf`; sort has no equivalent.
  - "Sorted by hand?" is decided two ways: `sort.kind === 'manual'` (`packages/core/src/commands/defaults.ts:36`, the move keys) and `sort.kind !== 'fields'` (`defaults.ts:352`, `packages/core/src/placement.ts:10`, `:19`, `apps/app/src/drag.ts:83`, `:110`). For a kind a newer version writes, the keys are refused but drops are treated as manual.
  - "Sort subtasks too" is worked out twice (`packages/core/src/display.ts:101`, `packages/ui/src/logic/view-editor.ts:113`).
  - The sort shape is declared three times (`views.ts:24`, `display.ts:30`, `view-fields.ts:9`).
  - `settingsFields` reads `v.sort.fields.map` (`packages/core/src/view-fields.ts:29`), so a `fields` sort whose `fields` isn't an array throws inside `viewProblems`, the function meant to report it.
- **Canonical:** `sortingOf(view)` beside `groupingOf`, normalising the stored value and giving `isManual` and `sortsSubtasks`; `viewProblems` reports a sort it can't read (ADR 074's pattern); one `ViewSort` type.
- **Migration:** add `sortingOf`/`sortProblems` → switch the readers → delete the inline checks and copied types → a signature on `sort.kind` outside the owner.
- **Spec/ADR:** a line in [VIEW-11] on how an unreadable sort reads (Q45).
- **Tests:** `views.test.ts` `[VIEW-11]`: an unknown kind and a non-array `fields` read as manual and are reported; `placement.test.ts` and the command's `when` agree.

#### R-73 Which properties inherit, and a property's own value in SQL, are worked out again for moves
- **Status:** done, 2026-10-17: the schema's rule for which properties exist (the lowest id for a key, a valid key; [DATA-39], [PROP-22]) is one function, `schemaProperties` (`query.ts`), which `loadSchema` and a move's `inheritedFlags` (`tasks.ts`) both ask, so a move to the top level ([TREE-15]) writes no value for a flagged property or a key's losing twin. Threading the whole `Schema` into `moveTaskTx` (the Canonical) was not needed for that: it would add a parameter to a function already at the limit and its fifteen callers. `propOwn` had already gone with ADR 124 decision 5's fix (`storedPropValue`, review F1 of `676d002`). Test: `tasks.test.ts` [TREE-15] (fails with the old query). Also R-95's review notes: F2, one `openSubtasksBelow` (`tasks.ts`) for `completeTasks` and a drop that completes; F1, several dropped tasks ask once and a dropped subtask isn't asked about (`operations/tasks.test.ts`).
- **Severity:** debt.
- **Evidence:** `tasks_v` decides inheritance from `schema.properties` (valid keys only, lowest id per key, [DATA-39]) through `carriedFields` (`packages/core/src/tasks-view.ts:56-65`). `inheritedFlags` runs its own query (`packages/core/src/tasks.ts:217-224`), which includes flagged properties ([PROP-22]) and the losing twins of a duplicate key, so `moveTaskTx` ([TREE-15]) rewrites values for properties no reader sees. `rebasedFlags`' `propOwn` (`tasks.ts:250`) copies `tasks-view.ts:27` `propValue`.
- **Canonical:** the schema answers "which properties exist and inherit". `moveTaskTx` takes the `Schema` and asks `schema.inherited` and the schema's inherited yes/no properties. `tasks-view.ts` exports its own-value SQL piece.
- **Migration:** thread `schema` into `moveTaskTx` → delete `inheritedFlags` and `propOwn` → use the exported piece.
- **Spec/ADR:** none.
- **Tests:** `tasks.test.ts` `[TREE-15]`: with a flagged inherited yes/no property and a duplicate-key twin, a move writes no `task_prop` row for either (`storedRows`).

### Category 2: layering and boundaries

#### R-74 The import file is parsed in the app, with words the spec doesn't have
- **Status:** done (2026-10-17): `data.import` and core's `importData` take the file's text (`{ text, mode }`); core reads it (`parsedFile` in `operations/import.ts`), and text that isn't JSON gets the refusal a file of another format already got, a `CoreError` (one message, `NOT_AN_EXPORT`, no new words); [EXP-08] says so. The app's `JSON.parse` in a `catch {}`, its unspecified toast and Settings' then unused `toast` dependency are gone. Tests: `export.test.ts` ([EXP-08], text that isn't JSON, nothing imported), the store's `settingsActions.importData` with a text file and with an export's text (fails on the old app code).
- **Severity:** minor.
- **Evidence:** `apps/app/src/state/settings.ts:125-134`: `JSON.parse` in a `catch {}` that toasts "That file isn’t JSON.", text in no spec ([EXP-01], [EXP-08], [EXP-09] word the import's refusals in core). §3: user-facing errors are `CoreError` in the spec's words.
- **Canonical:** `data.import` takes the file's text, and core reads it with a `CoreError`.
- **Migration:** core accepts text → a spec sentence → the app drops its try/catch.
- **Spec/ADR:** a line in [EXP-08] or [EXP-09] for a file that isn't JSON.
- **Tests:** a core command test for non-JSON text.

#### R-75 [TREE-11]'s question is worded half in core, half in App.vue
- **Status:** done (2026-10-17): `completeSubtasksQuestion` returns `SubtasksQuestion` (title, message, `all`, `only`), the type the registry's `askCompleteSubtasks` and the app's `state.ask` take, and App.vue binds every word. The class searched (a `ConfirmDialog` whose words are half core's): the view editor's [UI-67] question wrote its title, "Discard" and "Keep editing" in the component; `discardChangesQuestion` now returns all four, and ConfirmDialog's story draws both questions from core. Tests: `task-words.test.ts` (the title and "Complete all"), `words.test.ts` ([UI-67]'s four words).
- **Severity:** minor.
- **Evidence:** `packages/core/src/commands/task-words.ts:11-15` builds the message and the "only" label; `App.vue:408` ("Complete subtasks?") and `:412` ("Complete all", spec text) write the rest.
- **Canonical:** `completeSubtasksQuestion` returns the title and both labels; App.vue binds them.
- **Migration:** extend the return type; bind it.
- **Spec/ADR:** none.
- **Tests:** the `task-words` test asserts the title and "Complete all".

#### R-76 The view editor component holds a save rule, a raw error and a layout number
- **Status:** done (2026-10-17): core's `viewRuleCheck` (`packages/core/src/rule-check.ts`, with `dropRuleProblems` and `dropRuleSamples` moved there from `views.ts` and `drop-rules.ts`) holds R-15's carried rule (no check for a view a new task already matches, with no rules) and `blocking` ([DROP-08]: problems of rules you wrote); ui's `canSave(session, check)` beside `validDraft` (the name through core's `viewShapeProblem`, not a second copy), asked by the button and by the store's `saveView`, so ⌘⏎ and any other caller meet the same rule; the SQL box shows `filterSql`, the validator's words for a filter that doesn't read (no `try`/`catch` of `compileFilter`); the preview indents by `var(--indent)` (32 → 28px, a visible change) and its "more" is `previewMore`. Tests: `rule-check.test.ts` (the skip, `blocking`), `view-editor.test.ts` (`canSave`, `previewMore`), `editor.test.ts` (`filterSql`), the store's `saveView` refusing a blocking rule and a blank name (fails without the store's check).
- **Severity:** minor.
- **Evidence:** `ViewEditor.vue:78-80` decides whether Save is allowed (a name, `validDraft`, [DROP-08]'s `blocking`), while the store's `saveView` (`apps/app/src/state/editor.ts:171-187`) checks only `validDraft`; `ViewEditor.vue:52-58` shows `compileFilter`'s exception text in the SQL box (§3: no raw error text); `ViewEditor.vue:254` indents by `depth * 32px` beside the `--indent` token (28px); `:96` `moreCount` is arithmetic in the component.
- **Canonical:** `canSave` beside `validDraft` (in `view-editor.ts`, given the rule check), and `saveView` asks it; the compile error through `problemText`; `calc(${depth} * var(--indent))`.
- **Migration:** move `canSave`; `saveView` asks it; replace the catch; use the token.
- **Spec/ADR:** none.
- **Tests:** `view-editor.test.ts` `[DROP-08]`: `canSave` false with a failing rule; `saveView` refuses it.
- **Carried from the 2026-10-01 audit (2026-10-16):** R-15: the state module beside it decides when [DROP-08]'s problems are skipped ("already matches and no rules", `apps/app/src/state/editor.ts:65`); the rule moves into core's `dropRuleProblems`, with its test there.

### Category 3: one canonical way per job

#### R-77 "A screen takes the list's place" and "back to the list" are written six times, and each clears something different
- **Status:** done, 2026-10-16 (ADR 127, Q49 (a)): `showScreen(screen)` and `toList()` in `apps/app/src/state/screens.ts` are the one way a screen takes the list's place and the one way back; `showScreen` always runs `leaveList()` (the picker, the detail pane, Filter syntax, the editor, the entry row, the row editor), so Settings and the view editor end the same set as Help and the Trash. Settings' `open`, the editor's `openViewEditor`/`leaveEditor`, the quick filter's `showTag` and `closeScreen` call them; `openTaskNow` in `selection.ts` serves the row's double-click and the palette's pick. Signature `screen-assignment`: no `state.screen =` outside `screens.ts`. Test in `screens.test.ts`: each of the four screens, opened over a row editor, the detail pane and Filter syntax, closes them.
- **Severity:** debt.
- **Evidence:**
  - `apps/app/src/state/screens.ts:22-29` `leaveList()` clears `picker`, `detailOpen`, `helpPane`, `editor`, `entry`, `editingId`; used by `openTrash`, `openHelp`, `showTag`.
  - `apps/app/src/state/settings.ts:88-95` `open()` clears only `picker`, `detailOpen`, `editor`.
  - `apps/app/src/state/editor.ts:160-161` `openViewEditor()` clears only `picker` and `detailOpen`.
  - Back to the list: `screens.ts:31-41` `closeScreen()`; `editor.ts:122-123` `leaveEditor()` by hand; `quick-filter.ts:68-72` `showTag()` re-implements `closeScreen` without its `returnTo` branch.
  - "Open a task's details": `selection.ts:57-60` (`openRow`) and `pickers.ts:170-172` (`palettePick`) each write `selectNow(…, 'replace'); state.detailOpen = true`.
  - Effect: open Filter syntax in the pane, press ⌘, and close Settings: the syntax pane is back. Through the Trash it is gone. Settings and the editor also leave a row editor or entry row in `state`, and `showsTags` (`tag-list.ts:31-32`) then reloads tags on every refresh while Settings is open.
- **Canonical:** `screens.ts` owns the transitions: one `showScreen(screen, { section?, returnTo? })` that always runs `leaveList()`, and one `toList()` for every way back. `selection.ts` exports `openTaskNow(key)`. The owner map already gives `screens.ts` "closing a screen".
- **Migration:** add `showScreen` and `toList` → replace the five copies → pass `showScreen` to `settings` and `editor` → no `state.screen =` outside `screens.ts`. Do it with R-78, which queues the same entry points.
- **Spec/ADR:** none if every screen clears the same set (Q49); otherwise a sentence in [CMD-51].
- **Tests:** `screens.test.ts`: for each screen opened with the entry row, the row editor and the syntax pane open, none is open afterwards; a signature counting `state.screen =` outside `screens.ts`.

#### R-78 Store entry points that change the screen or read storage run outside the queue (ADR 053 decision 5, [CMD-47])
- **Status:** done, 2026-10-17 (ADR 127 decisions 3–4): the store's surface queues `openSettings`, `openHelp`, `openViewEditor` and `closeScreen` (`screenActions`, `apps/app/src/store.ts`), Settings → Views' New view (`settings.ts`), the quick filter's reading of its text (the filter and the reload are one job; the text itself stays the field's, set at once, review F1 of `fd47631`) and Save as view (`quick-filter.ts`), and the type-change preview (`property-settings.ts`); the modules' own versions stay direct inside jobs. `property.create` without a key picks the next free key and name in its transaction and reports `property-created`, which selects the new property while Settings → Properties shows ([PROP-24]). The synchronous exceptions, with reasons, are in `docs/architecture.md`'s "Running work in order" row (`loadRows`, `editorChange` and the pure UI flags). Searched the store's whole returned surface for others that set `screen`, `viewId`, `quick` or the Settings section, or read storage: none left besides those exceptions. Tests: `store.test.ts` holds the queue and checks each action changes nothing before its turn (each fails with its own wrap undone, checked one at a time), and two quick New property clicks make two keys; `commands.test.ts` checks core picks the key.
- **Severity:** structural.
- **Before Phase 4:** yes. Synced refreshes post jobs; an action outside the queue then races them.
- **Evidence:**
  - The store's surface returns `openSettings: settings.open` unqueued (`apps/app/src/store.ts:283`). `settings.open` loads usage and tags (`apps/app/src/state/settings.ts:88-102`). App.vue calls it directly: `App.vue:238` (`@section`) and `:386` (`@edit-fields`). (The command path, `store.ts:175`, goes through `leaveEditor` and the queue.)
  - `App.vue:226`, `:239`, `:281` → `closeScreen()` directly (the editor's Cancel, Settings' and Help's close); `App.vue:281` `@page` → `openHelp(k)`.
  - `App.vue:257` `viewActions.create()` → `openViewEditor` unqueued (`apps/app/src/state/settings.ts:58`), while its sibling `viewActions.edit` is enqueued (`:54-57`). `App.vue:321` `quick.save()` → `openViewEditor` (`quick-filter.ts:58-63`). Both run `loadSamples`, a storage read (`editor.ts:159`).
  - `quick.type` (`quick-filter.ts:36-50`) writes `state.quick` at once and queues only the reload; a job already queued reads the new filter against the old outline (`loading.ts:36`, `linger.ts:76`, `:104`, `:112`, `:123`). The effect on lingering is a **suspicion**: no test confirms it.
  - `settingsActions.previewType` (`apps/app/src/state/property-settings.ts:88-91`) reads storage outside the queue.
  - `settingsActions.create` (`property-settings.ts:76-81`) reads `newPropertyNames` outside the queue and writes that key in a later job. Two quick clicks can get the same key: a read-then-write ([PROP-24], [DATA-39]).
  - Why it matters: `pinTarget` (`apps/app/src/target.ts:29-37`), `runKey`'s `screenTakes` (`state/commands.ts:160`) and `context.list` (`:82`) read `state.screen` at a job's turn. A key queued behind a slow job sees a screen a later click already switched. `openFromSidebar` (`editor.ts:128-131`) and `viewActions.edit` show the right form.
- **Canonical:** every surface action that changes `screen`, `viewId`, `quick`, the selection or the Settings section, or reads storage, is posted. Pure UI flags stay synchronous (`cursorShown`, `toastHold`, the drag pointer, `editorLeave.stay`, `closePicker`, `endRename`) and are listed with reasons. `property.create` picks its key inside core's command, in the transaction, so the app passes none.
- **Migration:**
  1. Wrap `settings.open`, `closeScreen`, `openHelp`, `viewActions.create`, `quick.save`, `previewType` and `quick.type`'s state change in `post`/`enqueue` on the store's surface; inside jobs the module-internal versions stay direct.
  2. `property.create` works without a `key`; the app's read goes.
  3. List the synchronous exceptions in the "Running work in order" row.
- **Spec/ADR:** an amendment note on ADR 053 decision 5 naming screen switches; a line in ADR 069 or [PROP-24] for `property.create`.
- **Tests:** `store.test.ts`: hold the queue (`exposeQueue`), call each surface action, assert `state.screen` and `quick` haven't changed, release; two `settingsActions.create()` calls make two properties with different keys.

#### R-79 A draft that survives a refresh is hand-made five ways; the detail pane's property field saves to the selection, not its task
- **Status:** done; step 1, 2026-10-16 (the bug): `PropertyEditor.vue` takes `subject` (the task or tasks it shows) and holds, while typed in, the subject it was focused for and the text then (`typing = { subject, was }`, as `DetailPane`'s title and notes); a change of subject while typing saves to the old one first; every `set` names its subject. `DetailPane` emits `set-property` and `set-flag` with the task's id, `BulkPane` (new prop `ids`, from the bulk pane's state, `apps/app/src/state/panes.ts`) with its ids, and `App.vue` pins all three with `store.on(...)`. A blur with the text unchanged no longer saves: before, a "Mixed" field in the bulk pane focused and left saved its empty text, which cleared the property on every selected task (found from review note F1 of `6552d4d`). Tests: [CMD-44] in `tests/e2e/queue.spec.ts` (a property typed while a queued key moves the pane is saved to its task; it failed on the old code, the text left in the next task's field, and fails when the save on a subject change or App's pin is removed); [UI-51] [UI-53] in `tests/e2e/bulk.spec.ts` (a Mixed field focused and left changes nothing; it fails with the skip removed, the estimate cleared). Not reached by a test: the bulk pane's pin (the same path with several ids), `set-flag`'s pin (a select's change runs at once, when the pane's task and the selection agree). Steps 2–3 done, 2026-10-17: `useDraft` (`packages/ui/src/logic/draft.ts`, built from `DetailPane`'s behaviour, with unit tests in `draft.test.ts`: [UI-53] a refresh while typing keeps the text, [CMD-44] a new key saves to the old one, nothing typed saves nothing) and every field the finding named on it: `DetailPane`'s title and notes, `PropertyEditor`, `PropertySettings`' name and key (now saved to the property typed for, where a change of selection used to drop them) and its option labels (`OptionLabelField.vue`, by property and option id, saved to the property they were typed for rather than the one selected when the change fires), `SettingsScreen`'s device name (its trimmed-name rule is `sameText`), `TagSettings`' rename (no `save`: Rename saves, so a change of tag drops the text, as before). Searched the components for other drafts (`typing`, `activeElement`, `ref('')`, `ref(props.…)`, a plain `v-model`): the rest have no stored value to follow (the entry row, the pickers' queries) or are edit sessions that keep what they opened with (the row editor, the view editor; ADR 099, 126). Not covered: a field removed while typed in (its row unmounted by a synced change) loses the text, as before; no blur fires.
- **Severity:** debt (an edit can land on the wrong task).
- **Before Phase 4:** yes. The pane switches under a focused field when a synced deletion moves the selection.
- **Evidence:**
  - **The bug.** `App.vue:383` pins the title and notes with `store.on([id])`; `:384` (`@set-property`) and `:385` (`@set-flag`) pass no target, so `run` pins `now()` when the event fires. `PropertyEditor.vue:28-41` keeps its draft while `typing` and commits on blur (`:76-81`); its `watch` on the value skips while typing, so the old task's text stays in the box after a switch. The pane can switch tasks while the field has focus (`followRows` on a synced deletion, `apps/app/src/state/loading.ts:49-61`), and the blur's `set` then goes to the new selection. ADR 055 rule 3 and [CMD-44]: "the detail pane emits its task's id with every edit". (Read, not run.) `BulkPane`'s `@set-property` (`App.vue:375`) is pinned the same way.
  - **The class: five drafts.**
    - `DetailPane.vue:44-77`: `typing = { field, id, was }`, saves on a task switch, emits with the id (the reference).
    - `PropertyEditor.vue:28-41`: a boolean, no id.
    - `PropertySettings.vue:55-74` (`typing: 'name' | 'key'`, reset on `selected.id`) and `:97-98`, `:180-186` (`labelDrafts` by option id): two mechanisms in one file.
    - `SettingsScreen.vue:69-75`: compares `document.activeElement`.
    - `TagSettings.vue:37-41`: reset on selection only.
- **Canonical:** one composable in `packages/ui/src/logic/`, `useDraft(source, { key, save })`: the text follows `source` unless being typed in, resets when `key` (an id) changes, and `save` receives the key it was typed for. Every field binds it. `DetailPane` emits `set-property`/`set-flag` with the task id, and App.vue pins `store.on([id])`; `BulkPane` pins the ids it showed.
- **Migration:**
  1. Fix the bug first: ids on the two emits, PropertyEditor commits with the id held at focus, App.vue's three handlers pin.
  2. Build `useDraft` from DetailPane's behaviour, with unit tests.
  3. Move PropertyEditor, PropertySettings (both), SettingsScreen and TagSettings onto it.
- **Spec/ADR:** none ([UI-53], ADR 055 and [CMD-44] already require it). A §1 row "A field's draft".
- **Tests:** E2E with `__holdQueue`: type in a number property, change the selection, blur; the value is on the first task. `useDraft` unit tests: `[UI-53]` a refresh while typing keeps the text; a key change saves to the old key.

#### R-80 Two ways to open a view from the sidebar; the right-click one skips [UI-67]'s question and [CMD-51]'s closing
- **Status:** done, 2026-10-16 (ADR 127 decision 2, Q50 (a)): `onViewContext` opens the view through `openFromSidebar` (skipped when it is already the open view on the list), so a right-click closes Settings, Help or the Trash and asks first when the editor has changes, as a click does; `selectView` lost its inner gate (every caller closes a screen first: a key or the palette through `listFirst`, the sidebar through `openFromSidebar`, a tag through `toList`; `showCreated` and Settings → Views' Edit run where the screen is meant to stay). [UI-57] says so. Test in `editor.test.ts` (fails with the old right-click): with changes in the editor it asks and keeps the session; in Settings it closes Settings. While it asks, the menu has nothing in it (OQ-23 (a), the owner's, 2026-10-17): `viewMenu` is empty while `editor.leaving` is set, and `ContextMenu.vue` closes Reka's root whenever it is open with no items (the root can't be held closed, and an open empty root held the keys and showed the menu later at the old pointer, for the wrong view); `tests/e2e/sidebar-menu.spec.ts` checks no menu appears, before or after Keep editing or Discard, and the keys still reach the page (fails with the old `ContextMenu.vue`). Searched: `ContextMenu` is the one menu (signature `menu-parts`), so the fix reaches its three users; the Trash's had the same fault (a right-click in its list on no row, with none selected, opened an empty root, and the menu appeared once a row was selected), tested in `tests/e2e/trash.spec.ts` (fails with the old component); the task list stops a right-click off its rows itself (`onTreeContextMenu`).
- **Severity:** debt (confirmed by reading, not run).
- **Evidence:** a click: `apps/app/src/state/editor.ts:128-131` `openFromSidebar` (`leaveEditor`, `listFirst(…, 'sidebar')`, `selectView`). A right-click: `apps/app/src/store.ts:208-210` `onViewContext` posts `selectView` only. `selectView`'s own gate (`apps/app/src/state/selection.ts:79`) uses `'control'`, for which `listFirst` (`apps/app/src/screen-keys.ts:35-38`) closes nothing for Settings or the editor. So a right-click while Settings is open changes `viewId` behind it; in the editor with unsaved changes, the menu's "Edit view…" (`view.edit`, `packages/core/src/commands/views.ts:8`) calls `openViewEditor` (`editor.ts:155-165`), which replaces the session without asking.
- **Canonical:** a right-click opens the view by the click's path, then shows the menu (Q50). `selectView` loses its inner gate; every caller already decides whether a screen goes first.
- **Migration:** `onViewContext` → `openFromSidebar` (skipped when already open) → remove `selection.ts:79` after checking its callers (`showCreated`, `jumpToPinnedView`, `settings.actions.edit`, `showTag`).
- **Spec/ADR:** [UI-57] says a right-click opens the view as a click does, [UI-67] included.
- **Tests:** `editor.test.ts`: right-clicking a view with changes in the editor sets `editor.leaving` and keeps the session; in Settings, it closes Settings.

#### R-81 Controls that run a command take two paths; `trash.empty` isn't marked as destroying
- **Status:** done (2026-10-17, ADR 132 decision 4): the view's notice, the quick filter's "Syntax" and "Empty trash" are `CommandButton`s (their `App.vue` handlers and the Trash's `empty` action are gone); `trash.empty` is `danger` (Q53), so it and any destroying notice action draw red; [UI-63] says so. No signature (D9).
- **Severity:** minor.
- **Evidence:** `ViewNotice.vue:16` (emits an id; `App.vue:310` runs it), `QuickFilterBar.vue:48` ("Syntax"; `App.vue:322`), `TrashScreen.vue:58` ("Empty trash"; `apps/app/src/state/screens.ts:77`). `trash.empty` (`packages/core/src/commands/trash.ts:46-51`) deletes every Trash row forever with no `danger: true`; `trash.purge` (one row) has it (`:35-36`).
- **Canonical:** every control that runs one command is a `CommandButton` (ADR 101 decision 1 widened from "a control that shows a key"), so its tooltip, look and run come from one id.
- **Migration:** the three become `CommandButton`s; `trash.empty` gets `danger` if the owner agrees (Q53).
- **Spec/ADR:** a line in ADR 101's scope; ADR 104's list if `trash.empty` joins it.
- **Tests:** `commands.test.ts`' list of danger commands; a signature for a component event wired in App.vue to `store.run(`.

#### R-82 Keyboard lists use three ARIA patterns; the Trash announces nothing as ↑↓ move
- **Status:** done (2026-10-17): the Trash's listbox keeps the focus and sets `aria-activedescendant` to the selected row, each row with an id from `useId()` ([UI-63] says so; an E2E test over ↓ ↓ ↑). Settings lists keep focus on their buttons (they are buttons that act on a click; `SettingsItem` owns `aria-current`), a pattern that announces as well, so they stay.
- **Severity:** minor.
- **Evidence:** the task list: `role=tree` with `aria-activedescendant` (`TaskList.vue:351-356`, `rows.ts:38`); the completion list the same (`EntryField.vue:310`); Settings lists: buttons that take focus (`SettingsList.vue:12-16`); the Trash: `role=listbox` with `aria-selected` options but no `aria-activedescendant`, and options never take focus (`TrashScreen.vue:62-70`).
- **Canonical:** focus on the container, pointing at the selected item with `aria-activedescendant` (the tree's way), item ids from one helper like `domIdOfKey`. At least the Trash takes it.
- **Migration:** TrashScreen sets `:aria-activedescendant` and gives each option an id.
- **Spec/ADR:** [UI-63] gains the ARIA line.
- **Tests:** E2E `[UI-63]`: after ↓, the listbox's `aria-activedescendant` names the selected row.

#### R-83 The stacking order is magic numbers in six files
- **Status:** done (2026-10-17, ADR 132): named layers in `tokens.css` in [CMD-28]'s order, the toast now below a modal (Q56, [UI-72]), the combobox's popover on the popover layer (it was on the dialog's); stylelint takes a `z-index` only from a layer; `design.test.ts` holds the order.
- **Severity:** minor.
- **Evidence:** `z-index` 1 (`EntryField.vue:394`), 40/41 (`ConfirmDialog.vue:91`, `:106`; `PickerDialog.vue:88`, `:102`; `Combobox.vue:109`), 50 (`app.css:45`, `Toast.vue:43`), 60 (`App.vue:435`), 70/71 (`DragOverlay.vue:39`, `:116`). **Suspicion:** the toast (50) draws above the modal question and pickers (41), so its Undo can be clicked while a modal holds every key ([CMD-28]).
- **Canonical:** named layers in `tokens.css` (`--layer-dialog`, `--layer-popover`, `--layer-toast`, `--layer-drag`) in the order [CMD-28] gives the keys; stylelint's token rule extended to `z-index`.
- **Migration:** add the tokens, replace the numbers, place the toast (Q56).
- **Spec/ADR:** a line in ADR 111.
- **Tests:** stylelint: `z-index` only from a `--layer-*` token.

#### R-84 Deleting and reviving rows of the tables without a Trash is written by hand in about 19 places
- **Status:** done, 2026-10-17: `lifecycle.ts` gains `deleted(table)` for a table without a Trash (its type refuses `task`, which has `trashed`/`purged`); every hand-written `isDeleted: 0`/`1` (19 by `git grep 'isDeleted: [01]'`, plus `task-options.ts`' row helper, which took it as a number) goes through `deleted` or `revived`; one `removeTagRowTx` (`tasks.ts`) is the four copies of "remove this tag row". The signature `lifecycle-write` now matches `isDeleted:` on any table (allowed: `lifecycle.ts`, and `tx.ts` for an insert), with its type form let through; `arch.test.ts` covers both. §2 says `isDeleted` is the one system column core names, written only there. Searched after: no `isDeleted:` write outside the two files (the signature's count is 0). Behaviour unchanged: the [DATA-24], [DATA-40] row tests pass as before.
- **Severity:** debt.
- **Evidence:** `lifecycle.ts` owns lifecycle writes (§1), but `isDeleted: 1`/`0` is written directly in `packages/core/src/operations/properties.ts:175`, `:183`, `:185`; `operations/tags.ts:28`, `:36`; `operations/views.ts:95`; `settings.ts:18`; `task-options.ts:44`, `:81`; `tasks.ts:141`, `:147`, `:163`, `:195`, `:212`; `views.ts:118`; `tx.ts:74` (19 hits by `git grep 'isDeleted: [01]'`). `lifecycle.ts` has `revived(table)` (`:32-34`) but nothing uses it for these, and has no "deleted" write for a table without a Trash. The `lifecycle-write` signature matches only `deleted_at`/`purged_at` (`scripts/arch/signatures.ts:156`). "Remove this tag row" is open-coded four times (`tasks.ts:147`, `:163`; `operations/tags.ts:28`, `:36`). `isDeleted` isn't in `SCHEMA` or `StorageColumns`; `checkMutation` special-cases it (`packages/storage/src/schema.ts:104`), and §2's list of system columns core never names ends in "…".
- **Canonical:** `lifecycle.ts` gains `deleted(table)` (refusing `task`, which uses `trashed`/`purged`); every write uses it or `revived`; one `removeTagRowTx`. §2 and `StorageColumns` say `isDeleted` is the soft-delete column core may name, and only `lifecycle.ts` writes it.
- **Migration:** add `deleted` → replace the writes → extend `lifecycle-write` to `isDeleted\s*:` (allowed: `lifecycle.ts`, `tx.ts`) → update §2.
- **Spec/ADR:** none, or a line in ADR 080/082's "Where this lives".
- **Tests:** the signature; the [DATA-24], [DATA-40] row tests cover behaviour.

#### R-85 Every task write signs itself by hand (`updated_by: ctx.device`), and undo keeps a second list of signed tables
- **Status:** done, 2026-10-17 (Q46, option 1): `Tx` signs every write to a signed table (R-58's `isSigned`) with the context's device unless the write names `updated_by` itself (undo; a repair's context is `repair`), still only along with a change; `tx.touch` signs a row alone, in place of the two private `touch` copies (`tasks.ts`, `operations/tags.ts`). The 16 hand-written `updated_by: ctx.device` are gone, and undo reads the catalogue (R-58). The signature `hand-signed-write` refuses `updated_by:` in core and the app outside `tx.ts` (one reasoned exception: `blankTaskRow`, a preview row never written); its catch and let-through cases in `arch.test.ts`. Tests: `tx.test.ts` [DATA-09] (signed with the context's device, a no-op unsigned, a write's own signer kept, another table unsigned); removing the signing fails 16 core tests. ADR 084's "Where this lives" says so. The test helper `writtenElsewhere` asks `isSigned` too (R-58 review F1).
- **Severity:** debt.
- **Evidence:** 16 hand-written `updated_by:` in core: `packages/core/src/tasks.ts:102`, `:119`, `:134`, `:210`, `:259`, `:290`; `ordering.ts:120`; `cycles.ts:38`; `operations/tags.ts:37`; `operations/trash.ts:18`, `:29`, `:36`; `repairs/lifecycle-mixes.ts:22`; `repairs/orphans.ts:37`; `repairs/statuses.ts:16`. `operations/tags.ts:37` re-implements `tasks.ts`' private `touch` (`:102`). Undo keeps its own `SIGNED` (`packages/core/src/undo-rows.ts:11`) next to `Tx`'s `BOOKKEEPING` rule (`tx.ts:26`, `:114`). [DATA-09] holds only while every author remembers it.
- **Canonical:** `Tx` signs a write to a signed table unless it names `updated_by` itself, under its existing "only along with a change" rule; one list of signed tables (R-58's catalogue) read by `Tx` and undo. `repairContext` already sets `ctx.device` to `repair`. This moves responsibility for [DATA-09] to `Tx` (Q46).
- **Migration:** `Tx` adds the signature → remove the literals → export `touch` for `operations/tags.ts`.
- **Spec/ADR:** none for [DATA-09]; a sentence in ADR 084's "Where this lives", or an ADR if the owner wants the move recorded (Q46).
- **Tests:** `tx.test.ts` `[DATA-09]`: every task write through `Tx` is signed with the context's device, and a write that changes nothing isn't; a signature against `updated_by:` outside `tx.ts`.

### Category 4: accretion

#### R-86 The store's surface: unused members, Settings under eight names, and two meanings of `selectView`
- **Status:** done (2026-10-17), one unit: `registry` and `editorChange` are off the surface; Settings' eight members are one `store.settings` (`actions`, `views`, `viewActions`, `selectView`, `tagActions`, `editableProperties`, `selectedPropertyKey`, `builtinInherited`), so `selectView` there highlights a Settings row and the view-opening one is `openView` everywhere else; the row editor's opening and closing are `apps/app/src/state/row-editor.ts` (`createRowEditor`, in the owner map). Carried items: `rowData` asks for the schema once, outside its loop; `store.bulk` and `store.detail` are gone (and `createPanes` no longer returns them), the tests reading `pane` through `detailShown`/`bulkShown` (`testing.ts`), with `paneFor` opening the pane first. Tests: the type checker, and the state tests unchanged in what they assert.
- **Severity:** minor.
- **Evidence:** `apps/app/src/store.ts:280` returns `registry` and `:283` returns `editorChange`; neither has a caller outside the store (knip can't see object members). Settings' surface is `settingsActions`, `viewActions`, `tagActions`, `settingsViews`, `selectSettingsView`, `selectedPropertyKey`, `editableProperties`, `builtinInherited` (`:281-287`). `selection.ts:78` `selectView` opens a view; `settings.ts:141` `selectView` highlights a Settings row (exported as `selectSettingsView`). The row editor's opening is logic left in `store.ts` (`:156-162`, `:283`), with no module in the owner map.
- **Canonical:** drop the two members; one `store.settings` object; rename the internal `selectView` to `openView`; move the row editor's open/close into a module named in the owner map.
- **Migration:** mechanical, one commit per item.
- **Spec/ADR:** none; update the owner-map row.
- **Tests:** the type checker.
- **Carried from the 2026-10-01 audit (2026-10-16):** review F1 of `4856e18` (deferred to R-30): the schema's presence is asked once per row (`apps/app/src/state/loading.ts:125`, `own: d.schema.value ? ownValues(…) : undefined`); ask it once, outside the loop.

- **Carried (2026-10-17, review F1 of `455cc7a`):** `store.bulk` and `store.detail` are on the store's surface for two state tests only, now that App.vue draws `store.pane`; drop them and have `panes.test.ts` and `selection.test.ts` read `pane`.
#### R-87 Core accretion: unreachable layouts, a borrowed seed helper, and a report listed by hand five times
- **Status:** done (2026-10-17): `layoutProblem` is gone (only a list can be written; [VIEW-06] says a later layout brings its own check); `fixedFilter(text)` reads a filter written in core's code, for the built-in views and "Pin as view"; `REPAIRS` in `maintenance.ts` is the one list of repairs, in pass order, and the report's type, `NO_REPAIRS`, a pass and the sum of passes are worked out from it (`repairToast` names only the three that speak).
- **Severity:** minor.
- **Evidence:** `layoutProblem`'s `board`/`calendar` branches (`packages/core/src/views.ts:172-175`) can't be reached from a write: `viewShapeProblem` refuses every layout but `list` first (`operations/views.ts:21-22`), and only `views.test.ts:118-123` reaches them. `pinTaskAsView` parses `open` through `seedFilter({ key: 'pinned', … })` (`operations/views.ts:148`), a built-in-view helper given a made-up key. Every repair kind is listed by hand in `MaintenanceReport` (`maintenance.ts:14-27`), `NOTHING` (`:32`), `wrote` (`:33`), the merge (`:64-71`) and `everyRepair` (`:42-51`).
- **Canonical:** delete the unreachable branches (Phase 5's layouts bring their own check); a `parseFilterText` (or a constant) for the pin; the report a record keyed by repair, with the rest derived.
- **Migration:** each item alone.
- **Spec/ADR:** none.
- **Tests:** existing `maintenance.test.ts`; the board/calendar assertions go.

#### R-88 Stale and dead paths in ui
- **Status:** done (2026-10-17): `formatDeadline` has no phone branch (Phase 5's [UI-27] brings it with its caller and tests); `ToastState.action` is gone (an Undo toast is one with `undoVersion`); `DatePicker.vue` asks `isIsoDate` before `parseDate`, no `try`/`catch`; `contrast.ts` and `fake-timers.ts` are folded into ui's `testing.ts`, already test support (D10 in `docs/reviews/2026-10-17-delegated-decisions.md`, not a new `*.testing.ts` name). Tests: the existing ones, on the new names.
- **Severity:** minor.
- **Evidence:** `packages/ui/src/logic/format.ts:50-51` `formatDeadline`'s `device: 'phone'` branch ([UI-27], Phase 5) has no caller and no test; `packages/ui/src/logic/toast.ts:7` `ToastState.action` repeats `undoVersion`, read only by a test (`apps/app/src/state/commands.test.ts:99`); `DatePicker.vue:29-35` catches `parseDate`'s exception to mean "not a date" instead of asking `isIsoDate`; `packages/ui/src/logic/contrast.ts` and `fake-timers.ts` are test-only modules among product modules.
- **Canonical:** drop the phone branch until Phase 5 (or test it); drop `action`; `isIsoDate(iso) ? parseDate(iso) : undefined`; test helpers named `*.testing.ts` so the layer rule sees them (with R-99).
- **Spec/ADR:** none.
- **Tests:** none beyond existing.

#### R-89 Docs, comments and config that no longer describe the code
- **Status:** done (2026-10-17; Q63 (b), Q64 (a), ADR 133, D12): the owner map's rows describe the code (the guide's status, `sqlUsesKey`, the combobox's popover, `IconName`, the test core's forms and helpers, `sqliteFunctions` and `filterBy`); §4 rule 2 names Q27 option C's exceptions; the move comment in `operations/tasks.ts`; ADR 084's Status line, decision 5 and index row; `tests/fixtures` and `packages/core/commands` corrected in the spec and `docs/README.md` (CLAUDE.md's line 25 is the owner's: proposed, not changed); `spikes/` gone from `lefthook.yml`, `eslint.config.js`, `scripts/lib/paths.ts` and `.gitignore`; the perf budget's comment (Q63 (b)); [FILT-12]'s manual check recorded (no platform can: Evolu reads and writes through one connection; [FILT-11]/[FILT-18] are the guard). The guard (Q64, ADR 133): `docs:check` refuses an ADR missing from the index, a missing back-link in a Status line or index row, and a path in §1 or an accepted ADR's "Where this lives" that doesn't exist (`scripts/docs-check/links.ts`, with tests); its first pass fixed 22 Status lines, 36 index rows, ADR 132's missing index row and three moved paths (ADRs 052, 056, 057).
- **Severity:** minor.
- **Before Phase 4:** the ADR 084 and [FILT-12] items only (Phase 4 starts by reading them).
- **Evidence:**
  - Comments: `packages/core/src/operations/tasks.ts:86-88` says several tasks "can't be chained one after another yet"; they are, since ADR 081 (`:94`).
  - The owner map: `docs/architecture.md:13` ("R-01…R-55 lists where it doesn't", all done); `:33` names `isValidPropertyKey` (`packages/filter/src/fields.ts:132`), which nothing calls; `:42` names private `sqlFragments` and omits the exported `sqlUsesKey` (`packages/core/src/view-fields.ts:40`); `:92` says the view editor's "+ Add" popover is "next" (it exists, `ChipChooser.vue:104-109`); `:99` lists `.popover` users without the combobox; `:101` names `ICON_NAMES`, gone since ADR 116; `:108` says `createTestCore({ adapter, clock })` (it takes no adapter; `openTestCore` does), keeps "(extend: R-39)", and omits `testClock`, `addMockProperties`, `propertyDef`, `optionId`; `:110` omits `support/settings.ts`, `sqliteFunctions()`, `filterBy()`.
  - §4 rule 2 (`docs/architecture.md:172`) has no exceptions, but Q27 option C made `property_def.options` and a view's JSON columns last-writer-wins on purpose.
  - ADRs: ADR 084's Status says decision 6 is "to build" (`docs/adr/084-synced-values-two-devices-edit.md:3`) and the index agrees (`docs/adr/README.md:88`), but `task_option` is built (`packages/storage/src/schema.ts:46-52`, `packages/core/src/task-options.ts`); its decision 5 still names "the old map", which ADR 090 removed. Back-links missing from Status lines: 022 and 040 lack 072; 035 lacks 073; 082 and 084 lack 087; 063 lacks 088; 029 lacks 091; 042 lacks 092; 008 lacks 100; 013, 064 and 068 lack 102; 109 lacks 111; 046 lacks 114, 115, 118; 085 lacks 114; 116 lacks 117; 114 lacks 118; the index's Status column lacks about 30 more.
  - Spec and top-level docs: `docs/spec/filters.md:47` and `docs/README.md:63` name `tests/fixtures`, which doesn't exist (ADR 050); `docs/spec/commands.md:12` and `CLAUDE.md:25` say `packages/core/commands` (it is `packages/core/src/commands`). [FILT-12] (`docs/spec/filters.md:99`) is a manual check nothing records.
  - Config: `spikes/` (deleted in `a253195`) is still named in `lefthook.yml:11`, `:15`, `eslint.config.js:16`, `scripts/lib/paths.ts:66`, `.gitignore:16`. `tests/perf/budget.test.ts:5-6` says off Apple Silicon "the numbers are reported but not enforced"; nothing prints them (Q63).
  - Unused: `packages/core/src/testing.ts:16` `TODAY`'s export (read in its own file at `:24`) duplicates `FIXTURE_TODAY`; `isValidPropertyKey`.
- **Canonical:** the map rows describe the code (§1 rule); dead config entries go. Whether `docs:check` should hold back-links and paths is Q64.
- **Migration:** one docs commit for the text; delete `isValidPropertyKey` and `TODAY` in ADR 117's core and filter units, which report them; add Q27's exceptions to §4 rule 2; record [FILT-12]'s answer (Evolu runs every query on one worker connection, so presumably "it can't"; confirm before writing it).
- **Spec/ADR:** text fixes only; ADR 084's Status line corrected.
- **Tests:** per Q64, a `docs:check` step for back-links and backticked paths.

#### R-90 Script entry points re-decide what their modules decided, or keep untested rules inline
- **Status:** done, 2026-10-16: `choose()` drops targets whose spec file is gone, so an all-deleted choice is `none`, never an empty Playwright list that runs everything (`verify-fast.ts` runs `choice.files` and `choice.tests` as given); `fastSteps` trusts `choose()`'s `visual` for docs; the fast budget went with ADR 122 (`fastTrends` from the records); `mapAge` in `gather.ts` for the chooser and the report; `exceptionsByRule` and `RULE_MAY_BE_WRONG` in `scripts/arch/scan.ts` for `arch:check` and the report; `fullRunPlanFor` in `analysis.ts` (its look-back of 20 named); `slowerThanBaseline` in `scripts/lib/stats.ts` for `bench`. Tests in `choose.test.ts`, `analysis.test.ts`, `arch.test.ts`, `stats.test.ts`. Left inline in `test-report.ts`: only formatting of what those functions return.
- **Severity:** minor.
- **Evidence:**
  - `scripts/verify-fast.ts:58-59` removes tests whose file is chosen, which `choose()` already did (`scripts/test-impact/choose.ts:323`), and filters out deleted targets; when all are filtered, Playwright runs the whole suite while the log records a `some` choice (`verify-fast.ts:84-85`). A failure there being reported as an ESCAPE (`analysis.ts:41-46`) is a **suspicion**.
  - `verify-fast.ts:48`, `:67` test `choice.mode !== 'docs'` beside `choice.visual`, which `choose()` always sets false in docs mode (`choose.ts:280`): a check for something that can't happen.
  - The fast budget is computed three times (`verify-fast.ts:82`, `scripts/test-report.ts:40`, `:41`), though each run's record holds its own `budget`.
  - The map's age twice (`scripts/test-impact/gather.ts:75-76`, `test-report.ts:100-101`); the exceptions-by-rule tally and its "three or more" threshold twice (`scripts/arch/check.ts:63-69`, `scripts/arch/report.ts:39-41`).
  - Inline rules with no test: `scripts/verify-commit.ts:42-52` (its literal 20), `scripts/bench.ts:22-25` (the 20% rule), `test-report.ts:33-53`.
- **Canonical:** each rule in the module beside its entry point, with a test (§2 "Scripts"): targets in `choose()`'s result; `overBudget(run)` from the record; `mapAge` in `gather.ts`; `exceptionsByRule` in `scripts/arch/`; `fullRunPlanFor` in `analysis.ts`.
- **Migration:** move each rule, delete the copies, drop the impossible checks.
- **Spec/ADR:** none.
- **Tests:** `choose.test.ts` (every chosen target exists; all deleted is `none`); `analysis.test.ts` (`overBudget` reads the record); `arch.test.ts` (the tally).

#### R-91 Two generators for one job: `gen.ts` and `docs-gen.ts`
- **Status:** done, 2026-10-16: `regenerate(artifacts, { check, folders })` in `scripts/lib/generated.ts` is the one loop: a missing file is stale, any other read error throws, and a file in an output folder that nothing produces is flagged (`docs/generated`; the parser's folder holds a hand-written `parser.d.ts`, so `gen.ts` names none). `gen.ts` and `docs-gen.ts` only wire it; `HEADER` is no longer exported. Tests: `scripts/lib/generated.test.ts` (stale, missing, orphan, unreadable).
- **Severity:** minor.
- **Evidence:** `scripts/gen.ts:13-49` and `scripts/docs-gen.ts:13-34` with `scripts/docs-gen/generators.ts:9-16` both render, compare, then write or fail with `--check`. `docs-gen.ts:25-28` flags orphans, `gen.ts` doesn't; `gen.ts:35-39` treats any read error, permission included, as "missing" (a swallowed error). `generators.ts:40` exports `HEADER`, which nothing imports.
- **Canonical:** one `scripts/lib/generated.ts` with `regenerate(artifacts, { check })`: a missing file is stale, any other read error throws, orphans are flagged per output folder.
- **Migration:** extract the loop, port both entry points, drop `HEADER`'s export.
- **Spec/ADR:** none.
- **Tests:** `generated.test.ts`: stale, orphan and unreadable cases.

#### R-92 Two JSON-lines logs in the same folder are read with three error policies
- **Status:** done, 2026-10-16: `scripts/lib/jsonl.ts` (`appendJsonLine`, `readJsonLines`: a line that doesn't parse is named on stderr with its file and line, and skipped) is the one way to keep a JSON-lines log; `runlog.ts` and `review/store.ts` use it (searched: no other `.jsonl` or `appendFileSync` in scripts or tests). `readMap` reads one JSON file, not lines, and keeps its warning. Test: `scripts/lib/jsonl.test.ts`.
- **Severity:** minor.
- **Evidence:** `readRuns` (`scripts/test-impact/runlog.ts:47-55`) drops a malformed line silently (`catch { return []; }`), and this log feeds the commit gate, escapes and the full run's plan; `readReviewLog` (`scripts/review/store.ts:85-88`) throws, taking `npm run test:report` down; `readMap` (`scripts/test-impact/gather.ts:12-20`) warns. The append code is copied (`runlog.ts:42-45`, `store.ts:80-83`).
- **Canonical:** `scripts/lib/jsonl.ts` with `appendJsonLine` and `readJsonLines`: a bad line is named on stderr with its file and line, and skipped (`readMap`'s policy).
- **Migration:** add the module; use it in `runlog.ts` and `store.ts`.
- **Spec/ADR:** none.
- **Tests:** `scripts/lib/jsonl.test.ts`: a malformed middle line is skipped and reported.

### Category 5: spec, ADR and code agreement

#### R-93 `updateTaskTx` compares a raw status, bypassing ADR 113
- **Status:** done, 2026-10-16: `liveTask` (`packages/core/src/tasks.ts`), the one reader of a raw task row in the writes, returns its status read through `statusOf`, typed `Status`, so `updateTaskTx` and every later reader of it compare a read value. Test: [DATA-06] [DATA-07] in `packages/core/src/tasks.test.ts` (a stored `NULL` and a newer version's value, completed, get `completed_at`; it failed on the old code with `completed_at: null`, on both adapters). The search for the class: the three other comparisons of a `.status` with a literal in core and the app read `getTask`'s `tasks_v` rows or decoded `TaskRow`s, already read by `readStatus`. Not done as the migration proposed: a code pattern in `status-read` can't tell a raw row from a decoded one and would flag those three; what it doesn't see is a new raw `SELECT *` on `task` whose `.status` is compared in code, left to review.
- **Severity:** minor (a real bug, in the window before `maintenance()` repairs a stray status).
- **Before Phase 4:** yes (one line; sync is what stores a stray status).
- **Evidence:** `packages/core/src/tasks.ts:130-132` compares `current.status` (a raw row from `liveTask`) with `'open'`. ADR 113 says a raw row is read through `statusOf` (`packages/core/src/status.ts:19`). Completing a task whose stored status is `NULL` or a newer version's value writes `status: 'done'` with no `completed_at`, breaking §4 rule 6 and leaving it out of the Logbook's `completed_at` sort. The `status-read` signature (`scripts/arch/signatures.ts:160`) matches only SQL.
- **Canonical:** `const was = statusOf(current.status)`, then compare with `was`.
- **Migration:** the one-line fix; extend `status-read` with a code pattern for a raw row's `.status` compared with a literal.
- **Spec/ADR:** none.
- **Tests:** `tasks.test.ts` `[DATA-06]` `[DATA-07]`: a row stored with `status: NULL`, completed, gets `completed_at`. (Related: R-95 also touches `updateTaskTx`'s status path.)

#### R-94 `updateProperty` re-checks a definition by hand instead of asking `propertyDefProblem`
- **Status:** done (2026-10-17): `propertyDefProblem` is the key's check (`propertyKeyProblem`, which `checkNewKey` asks too) and the parts' (`propertyPartsProblem`, which checks only the parts given); `updateProperty` asks the parts' check of what it writes. Not the whole check: an edit must not refuse a value it leaves alone (a key flagged by [PROP-22], a blank name from sync; review F1 of `849ad9a`), which a test holds.
- **Severity:** minor.
- **Evidence:** `propertyDefProblem` (`packages/core/src/operations/properties.ts:30-35`) is the check for create and import; `updateProperty` writes its own copy of two of its rules, same messages (`:117`, `:122`). A rule added to `propertyDefProblem` wouldn't apply to an edit.
- **Canonical:** `updateProperty` builds the edited definition and asks `propertyDefProblem` (ADR 088: every write and the import share one check).
- **Migration:** replace the two checks with the call.
- **Spec/ADR:** none.
- **Tests:** `[DATA-11]`: an edit to an empty name and an empty option label are refused in `propertyDefProblem`'s words.

#### R-95 A drop or "Move to…" onto a view whose rule completes tasks completes a parent without [TREE-11]'s question
- **Status:** done, 2026-10-17 (ADR 131, Q43 (a)): a view's rule that completes goes through `completeTaskTx` and one that reopens through `reopenTaskTx` (`writeStatus`, `views.ts`), never a plain status write. `applyViewToTasksTx` first works out each task's plan, and when a rule completes an open task with open subtasks not among the dropped tasks and no choice was given, it writes nothing and returns `needsChoice` (`completionChoice`); `moveToView` passes the choice on; `task.moveTo` asks ADR 044's question with the command to run again (`again`), and the app's `answerAsk` runs it, so a drag and Move to… ask as `X` does. [TREE-11] and [DROP-01] say so. Tests: `operations/tasks.test.ts` (to the Logbook: no choice writes nothing; `only-this`, `all`; none needed without subtasks), `commands.test.ts` (the question with the drop to run again), `commands.test.ts` in the app (the answer drops again: the drop's toast, not completing's; fails with `again` ignored), `tests/e2e/drag.spec.ts` (a drag onto the Logbook asks; Complete all completes the branch). Also R-56's review notes F1 (a second touch in `renameTag`) and F3 (a rule's tag compared as stored, with a test).
- **Severity:** debt.
- **Evidence:** [TREE-11] (`docs/spec/hierarchy.md:34`): completing tasks with open subtasks without a choice writes nothing. The Logbook's rule is `status → done` (`packages/core/src/views.ts:84`), and the inverter infers the same for any view whose filter needs `done`. `applyChangesTx` writes it with a plain `updateTaskTx(… { status: 'done' })` (`views.ts:246`), never `completeTasks`. So dragging a parent with open subtasks onto the Logbook completes only the parent, silently. ADR 044 decision 4 lists the ways to complete and not a drop; no test covers it.
- **Canonical:** a rule that changes `status` goes through `completeTasks`/`reopenTasks`, so [TREE-11] and [CMD-26] have one owner; `applyViewToTasksTx` returns `needsChoice`, and `task.moveTo` and the drag ask as `X` does. Whether a drop should ask is Q43.
- **Migration:** Q43 → [TREE-11] and [DROP-01] name the drop → the `status` case calls the completion operations; `moveToView` returns the choice → the app's drag and Move to… ask. Do it with R-56.
- **Spec/ADR:** [TREE-11], [DROP-01]; an ADR 044 amendment for the drop path.
- **Tests:** core: `moveToView` of a parent with open subtasks to the Logbook, with no choice, writes nothing and returns `needsChoice`; with `all`, the branch is done. One E2E for the drag's question.

#### R-96 The agent spec has rules the operations and schema can't meet as written
- **Status:** done, 2026-10-17 (ADR 129, Q41): [AGENT-06] and [DATA-09] say `updated_by` is a task's (no other table has it); `run_view` takes the view's id and `list_views` gives ids; `query`'s `read_only_sql` is `sql_where`, one WHERE-expression over `tasks_v` ([AGENT-05]; the name the owner chose 2026-10-17); `completeTasks` returns every id it completed, the subtask ids with `subtasks: 'all'` (the app's toast counts them), [AGENT-11]. ADR 077's tool mapping points to ADR 129.
- **Severity:** debt.
- **Before Phase 4:** yes, the spec wording.
- **Evidence:**
  - [AGENT-06] (`docs/spec/agent-api.md:37`): "every mutation made by the agent sets `updated_by`". Only `task` has `updated_by` (`packages/storage/src/schema.ts:12-34`; `SIGNED`, `packages/core/src/undo-rows.ts:11`). [DATA-09] reads the same.
  - [AGENT-11] (`agent-api.md:41`): "returns the ids it completed". `completeTasks` returns the ids asked for and only a count of subtasks (`packages/core/src/operations/tasks.ts:76`).
  - `run_view(view, limit?)` (`agent-api.md:22`) doesn't say id or name; view names aren't unique, and §4 rule 5 says identity is an id.
  - [AGENT-05] (`agent-api.md:36`): `read_only_sql` goes through "the same validation as raw `sql` filter nodes", which accepts one expression over `tasks_v` ([FILT-11], [FILT-18]), not a `SELECT`.
- **Canonical:** the spec says what is meant and core returns what it promises (Q41): `completeTasks` returns the subtask ids it completed; [AGENT-06]/[DATA-09] say "every task the agent creates or changes"; `run_view` takes an id and `list_views` gives ids; `read_only_sql` is an expression, renamed.
- **Migration:** Q41 → `agent-api.md` and [DATA-09] → `completeTasks`' return.
- **Spec/ADR:** spec (`agent-api.md`, [DATA-09]); a note in ADR 077's tool mapping. Write with R-114.
- **Tests:** `completeTasks` with `all` returns every id it wrote ([AGENT-11]); the tool tests in Phase 4.

#### R-97 ADR 114's premise ("`npm run` scripts wait for a full run themselves") holds for four scripts only
- **Status:** done, 2026-10-16 (Q61): `lint`, `lint:deps`, `lint:css`, `test:evolu`, `test:perf`, `e2e`, `visual` and `bench` start with `tsx scripts/wait-for-full-run.ts <name> &&`; `scripts/test-impact/tier-lock.test.ts` reads `package.json`: every script that starts Vitest, Playwright, ESLint, stylelint, dependency-cruiser, `tsc` or a `tsx scripts/` entry waits first, waits inside (`verify:fast`, `arch:check`), or is exempt by name with its reason (`spec:check`, `docs:check` and the light ones). ADR 085 amended, ADR 114 corrected, `guard.mjs`'s comment fixed.
- **Severity:** debt.
- **Evidence:** the agent's guard lets every `npm run` through on that premise (`scripts/review/guard.mjs:38-44`; ADR 114 decision 1). Only `test` and `typecheck` (`package.json`, through `scripts/wait-for-full-run.ts`), `arch:check` (`scripts/arch/check.ts:132`) and `verify:fast` (`scripts/verify-fast.ts:24`) wait. `e2e`, `visual`, `test:evolu`, `test:perf`, `bench`, `lint`, `lint:deps`, `lint:css`, `spec:check`, `docs:check` and `gen:check` start their tools directly. These are the heaviest runs, and their load is what makes a full run's SLOWER lines and the perf budget lie (ADR 065).
- **Canonical:** every npm script that starts a test or check tool waits, by the same `wait-for-full-run.ts` prefix, with a named exempt list (Q61). `FULL_RUN_PID_ENV` (`scripts/test-impact/tier-lock.ts:92`, `:123`) already lets the full run's own steps through.
- **Migration:** prefix the scripts (minus the exempt ones) → fix guard.mjs's comment and ADR 114's sentence.
- **Spec/ADR:** an amendment to ADR 085 (its list of waiting scripts); a factual correction in ADR 114.
- **Tests:** a unit test reading `package.json`: every script whose command starts `vitest`, `playwright`, `eslint`, `stylelint`, `depcruise` or `tsx scripts/` waits, is a waiting entry point, or is on the exempt list with a reason.

#### R-98 Three gates read changed paths with `git diff --name-only`, which drops a rename's old path
- **Status:** done, 2026-10-16: `changedPaths(from, to | 'index')` and `commitPaths(sha)` in `scripts/lib/git.ts`, beside `changesAgainstHead`, all three reading `--name-status --no-renames -z` through one parser; the review gate (`rangePaths`, `scripts/review/store.ts`), the commit-msg spec rule and `--staged` (`scripts/spec-check.ts`), the CI branch's commits (`commitPaths`, now `-z` too) and the full run's plan (`scripts/verify-commit.ts`) use them; `spec-check.ts`'s own `git` wrapper and `lines()` are gone (`git`, `gitLines`). Signature `name-only-outside-lib` (`--name-only` in `scripts/`, allowed in `scripts/lib/git.ts`), at zero. Tests: `scripts/lib/git.test.ts` (a rename out of `packages/` and a non-ASCII path, named whole between commits, in the index and in one commit, a root commit too; fails without `--no-renames` and without `-z`); the signature's cases in `scripts/arch/arch.test.ts`.
- **Severity:** debt (a hole in the review gate and the spec-before-code rule).
- **Evidence:**
  - Confirmed in a scratch repo: after `git mv packages/core/src/a.ts scripts/a.ts`, `git diff --cached --name-only` and `git diff --name-only HEAD~1 HEAD` print only `scripts/a.ts`; `git diff-tree -r --name-only` prints both. The repo sets no `diff.renames`, so git's default rename detection applies.
  - The review gate: `rangePaths` (`scripts/review/store.ts:37`) → `gateProblems` (`scripts/review/lib.ts:81`). Moving product code out of `packages/*/src` needs no review.
  - The commit-msg spec rule: `scripts/spec-check.ts:46` (`--cached --name-only`) and `:61` (`--staged`). Moving a product file out of a product path needs no spec or ADR.
  - The full run's plan: `scripts/verify-commit.ts:45`.
  - ADR 115 fixed this class in `changesAgainstHead()` (`scripts/lib/git.ts:44-50`, `--no-renames -z`); the three above also split on newlines, so a path git quotes reaches `isCode` with its quotes. The CI branch (`spec-check.ts:54`, `diff-tree` without `-M`) is correct. `spec-check.ts:28-33` keeps its own `git` wrapper and `lines()`, a copy of `gitLines` (`scripts/lib/git.ts:32`).
- **Canonical:** one `changedPaths(from, to | 'index')` in `scripts/lib/git.ts`, built like `changesAgainstHead` (`--name-status --no-renames -z`), returning `Change[]`.
- **Migration:** add it → use it in `rangePaths`, `spec-check.ts`'s two staged reads and `verify-commit.ts:45` → drop `spec-check.ts`'s wrapper and `lines()`.
- **Spec/ADR:** none (ADR 115's class, extended).
- **Tests:** `scripts/lib/git.test.ts`: a rename out of `packages/` and a non-ASCII path, both names whole; a signature `name-only-outside-lib` (`'--name-only'` in `scripts/**`, allowed in `scripts/lib/git.ts`).

#### R-99 "What counts as test code" is defined five times, and the definitions disagree
- **Status:** done, 2026-10-16 (ADR 123, Q58 (c)): one list, `TEST_SUPPORT` and `TEST_CODE` with `isTestCode` in `scripts/lib/paths.ts`; `isCode` leaves test helpers out (no spec rule or review for a helper alone; the seed stays product code); the signatures (`scan.ts`) and the structural ESLint pass import it (`apps/app/src/state/testing.ts` now skips the size limits and keeps `no-floating-promises`); `test-helpers-only-in-tests` also refuses a core module importing core's `testing.ts` (none does). `paths.test.ts` checks every tool on sample paths and the cruiser rule's regexes. Every config reads the list: `eslint.config.js` (a sixth copy, found by review F1 of `51ef624`), both cruiser configs through `TEST_CODE_PATTERN` (`core-allowed-deps` adds the seed, which may use a concrete adapter); `paths.test.ts` fails on a config that writes the list out again.
- **Severity:** debt.
- **Evidence:** `TEST_CODE` (`scripts/arch/signatures.ts:40`); `NOT_TESTS`, a copy (`eslint.arch.config.js:10`); `isTestFile`/`isCode` (`scripts/lib/paths.ts:7-22`); `.dependency-cruiser.cjs:21` (adds `/seed/`); `.dependency-cruiser.arch.mjs:37-38` (adds `apps/app/src/state/testing.ts`). `apps/app/src/state/testing.ts` is a test helper to the cruiser but product code to the signatures, the size limits and `isCode`; `packages/*/src/testing.ts` is exempt from signatures yet `isCode` is true for it, so changing only a test helper demands a spec change or waiver and a review. **Suspicion (reasoned, not run):** a core product module may import `packages/core/src/testing.ts` unchecked (`test-helpers-only-in-tests` excludes `packages/core/` from its `from`).
- **Canonical:** one `TEST_SUPPORT` list and `isTestSupport(path)` in `scripts/lib/paths.ts`, the §1 owner of path kinds; the signatures and ESLint import it; the cruiser configs build from it or a test checks they agree. Whether helpers need review is Q58.
- **Migration:** add the list → import it → add `apps/app/src/state/testing.ts` → widen `test-helpers-only-in-tests`'s `from` → an agreement test.
- **Spec/ADR:** an ADR only if the owner changes whether test helpers need review (Q58).
- **Tests:** a `paths.test.ts` case on sample paths for each tool; a cruiser case refusing a core module that imports `./testing`.

#### R-100 The duplication check skips every unit test, though ADR 046 says it covers tests
- **Status:** done, 2026-10-16 (ADR 123 decision 2, Q59 (a)): jscpd checks unit tests (`JSCPD_IGNORE`, its test in `arch.test.ts`). Measured first: 110 duplicated lines in 7 test files, all folded, none raised: `maintainAll()` and `twoWithTrip()` on the sync harness (nine and two copies), the local `two()` helpers gone (`twoReplicas()`), `northView()` in the app's test store (three), ui's one `EDITOR_CONTEXT` for the editor's test and story (new `packages/ui/src/testing.ts`). The note's operation-in-a-transaction copies, counted by a whole-file scan that matches each `inTx(` call's parentheses (reviews F1 of `d20900a`, `6f9b44b` and `c28128f` each found copies a line-bound search had missed): every transaction that runs one operation and reads `await t.schema()` now calls `runOp` (54, counted by the diff: 54 `inTx` calls removed, 54 `runOp` added). What reads `await t.schema()` inside `inTx` and stays: two transactions of two writes each (`tasks-view.test.ts:53`, `properties.test.ts:134`: one undo step, which `runOp` doesn't model), a loop of writes in one transaction (`tests/sync/chips.test.ts:24`), and two row writers (`setPropertyTx`, `tests/sync/keys.test.ts:22`, `:24`). Not folded: 107 transactions in 21 files that pass a schema loaded earlier (`s`, `schema`), some on purpose, so a mechanical fold could change what they test.
- **Severity:** minor.
- **Evidence:** `scripts/arch/collect.ts:67` passes `**/*.test.ts` in jscpd's `--ignore`; ADR 046 (`docs/adr/046-architecture-rules-guard-rails-and-review.md:130`) says jscpd runs on `tests` and "a block repeated anywhere fails"; §6 doesn't mention the exclusion. That is why R-102's and R-103's copies never showed.
- **Canonical:** whatever Q59 decides; then ADR 046, §6 and `collect.ts` agree.
- **Migration:** if included, measure first and fold copies (after R-102, R-103); if excluded, amend ADR 046 and §6 with the reason.
- **Spec/ADR:** an ADR 046 amendment either way.
- **Tests:** `arch.test.ts` asserting jscpd's ignore list equals the one the ADR states.
- **Note (2026-10-16, R-109):** `runOp(t, op, input)` (`packages/core/src/testing.ts`) is the owner for running an operation in a test; about 60 copies of `inTx(t.ctx, async (tx) => op(tx, t.ctx, await t.schema(), …))` in 19 test files are left to fold here, with jscpd's measure.

#### R-101 A docs/spec-only commit is never arch-checked, though `arch:check` counts per spec file
- **Status:** done, 2026-10-16: `npm run arch:spec` (`arch:check --spec-only`: only `tests/e2e-only-spec-id`, `collectSpecOnly`; every other rule keeps the baseline's counts, `keepRules`) runs in verify:fast's docs branch when `docs/spec` changed (`docsSteps`) and in the full run's `unit` plan (`fullRunSteps('unit')`); 1 s. Tests in `choose.test.ts` and `analysis.test.ts`; ADR 048's docs-only decision amended.
- **Severity:** minor.
- **Evidence:** the e2e-only count is per spec file (`scripts/arch/collect.ts:112-118`). No tier runs `arch:check` for a docs-only change: lefthook excludes `docs/**` (`lefthook.yml:17-21`), `verify:fast`'s docs mode runs `docs:check`, `spec:check` and the unit tests (`scripts/verify-fast.ts:40-44`), and the full run's `unit` plan the same (`scripts/test-impact/analysis.ts:151-153`). A spec commit that moves an e2e-only ID changes the count unseen; the next code commit's `arch:check` fails for it, and ADR 115's report, against HEAD, names nothing.
- **Canonical:** when `docs/spec` changed, the docs tier runs the e2e-only count against the baseline (`arch:check --spec-only`).
- **Migration:** split the e2e-only count out as a mode of `check.ts` → run it in `verify-fast.ts`'s docs branch and the full run's `unit` plan.
- **Spec/ADR:** a line in ADR 048's docs-only decision.
- **Tests:** `analysis.test.ts`: `fullRunSteps('unit')` includes it; `choose.test.ts` for docs mode with `docs/spec`.

### Category 6: tests as a mirror of the architecture

#### R-102 Test writes "from another device or an older version" have no owner: about 60 raw `storage.mutate` calls and six local helpers, and the guard covers only reads
- **Status:** done, 2026-10-16 (ADR 120): `writtenElsewhere`, `storedAs`, `OTHER_DEVICE` in `packages/core/src/testing.ts` (test `packages/core/src/testing.test.ts`); the 61 raw writes in 25 files and the six local helpers moved onto them (two small wrappers kept, each building its values); `syncedChange()` signs a task row too; the signature `test-storage` (reads and writes; core's, the apps' and the sync tests) at zero, one reasoned exception (a counting wrapper), tested in `scripts/arch/arch.test.ts`. Blind spot: an adapter under another name (`a.mutate`), which storage's own tests and `tests/integration/` use, outside the scope. Searched for other raw writers: `tests/integration/fixture.test.ts`'s one write moved too; `tests/e2e/` writes only through `syncedChange` (`e2e-storage`). Signing showed one hidden write: `repairCycles` signs the row it moves (`cycles.test.ts`). Step 3: the projection's builder stays local (decision 4).
- **Severity:** structural (Phase 4 adds a sync-shaped write to almost every test it touches).
- **Before Phase 4:** yes.
- **Evidence:**
  - E2E has one owner, `syncedChange()` (`tests/e2e/support/device.ts:15-28`), enforced by `e2e-storage` (`scripts/arch/signatures.ts:289-292`).
  - Unit and sync tests: `git grep -c "storage.mutate("` finds 61 calls in 23 test files outside `scripts/`, including `packages/core/src/tasks-view.test.ts` (23), `tx.test.ts` (4), `maintenance.test.ts` (4), `repairs/keys.test.ts` (3), `views.test.ts` (3), `tests/sync/status.test.ts`, `tests/sync/options.test.ts`, `tests/sync/lifecycle.test.ts`.
  - Six local helpers: `synced` in `packages/core/src/cycles.test.ts:8-9` and again in `tree.test.ts:10`, with different signatures; `elsewhere` (`undo-rows.test.ts:57-58`); `deletedElsewhere` (`repairs/orphans.test.ts:13-14`); `stored` twice (`repairs/statuses.test.ts:8-11`, `repairs/lifecycle-mixes.test.ts:12-15`).
  - The guard is one-sided: `test-reads-storage` (`signatures.ts:294-296`) matches `storage.query` only, and leaves out `tests/sync/**`.
  - `tasks-view.test.ts:18-21` makes ids with `idFromString('tasks-view <name>')` and gives every task `order_key: 'a0'`.
  - **Suspicion:** only `tx.test.ts:36` signs its raw write with another device; the rest write with no device, which a synced row never has, so rules keyed to the signer (§4 rule 9) aren't exercised.
- **Canonical:** `packages/core/src/testing.ts`, beside `storedRows()` (its read twin): `writtenElsewhere(t, table, id, values, { device = 'other-device' })`, one write straight to storage signed by another device, mirroring `syncedChange`; and `storedAs(t, values)` for "a task an older version left like this". `testing.ts` already owns what tests may do to rows (ADR 049).
- **Migration:**
  1. Add the two helpers.
  2. Replace the six local helpers and the raw writes, file by file.
  3. Keep `tasks-view.test.ts`'s raw-row builder only if the projection needs rows core can't write; then move it into `testing.ts` as `rawTask()`.
  4. Widen the signature to `storage\??\.(query|mutate)` on `packages/*/src/**/*.test.ts`, `apps/*/src/**/*.test.ts` and `tests/sync/**`, `testing.ts` allowed.
- **Spec/ADR:** an amendment to ADR 049 (it settled reads, not writes).
- **Tests:** catch and let-through cases for the widened signature in `scripts/arch/arch.test.ts`; a test that `writtenElsewhere` stamps `updated_by`.

#### R-103 Test cores and clocks are still opened about six ways: R-39 is half done
- **Status:** done, 2026-10-16. Part (c) done: tests and stories take the day from `FIXTURE_TODAY` (99 copies of `2026-09-27` and `Date.UTC(2026, 8, 27` in 36 files at HEAD, searched by the pattern; instants on that day stay literal, as stored times), with the signature `fixture-date-literal` on test files, testing modules and stories; allowed: filter's `testing.ts` and `packages/core/src/clock.test.ts` (a table of instants and zones), and one reasoned exception in `dates.test.ts` (the answer for another day); the seed's dataset, product code, writes its dates out as the mocks show them. Review F1 of `d33d2e8` folded: `row-edit.test.ts` writes option ids with `fixtureOptionId`. The factories are one (`coreOn`) and its documented forms (`createTestCore`, `openTestCore`, `testCore`). Part (a) done: `testClock` starts from `fixedClock()`'s instant; `FIXTURE_DEVICE` (`packages/core/src/seed/build.ts`) is the seed's and the test cores' one device; `addMockProperties` is the seed's step, `createFixtureProperties`; `tests/integration/fixture.test.ts`, `tests/integration/docs-examples.test.ts`, `tests/perf/measure.ts` and `tests/e2e/support/dataset.ts` (now on `fixedClock()`, so its export is the same every run) open a core through `createTestCore`, `tests/integration/evolu-adapter.test.ts` through `coreOn` with its default clock; `export.test.ts` no longer passes the default; `storedRows`, like `writtenElsewhere`, takes anything with a `storage`. Part (b) done: one readable option id, filter's `fixtureOptionId(label)` (`o-<label>`, lower case, `packages/filter/src/testing.ts`), used by filter's fixture, core's `propertyDef` and ui's tests and story (ui's own copy of `propertyDef` in `quick-entry.test.ts` gone; three tests and `ViewEditor.story.vue` wrote ``o-${l}`` by hand); no two test properties share a label, so the ids stay unique.
- **Severity:** debt.
- **Evidence:**
  - Factories in `packages/core/src/testing.ts`: `coreOn` (`:43`), `createTestCore` (`:64`), `openTestCore` (`:73`), `testCore` (`:84`). By hand: `tests/integration/fixture.test.ts:19-22` (`makeCtx`, with the instant written as a literal); `tests/perf/measure.ts:37-38`; `tests/integration/evolu-adapter.test.ts:38` (a third clock shape); `tests/e2e/support/dataset.ts:14` (`createContext` with `systemClock`, so the export file it makes changes each run).
  - Clocks: `fixedClock` (`testing.ts:19-20`) and `testClock` (`:23-26`), whose start `Date.UTC(2026, 8, 27, 9, 0, 0)` is a second copy of `FIXTURE_TODAY` (`packages/filter/src/testing.ts:8`). `export.test.ts:82`, `:102` pass the default explicitly. `createTestCore` defaults to the advancing `testClock` (`:65`), `createTestStore` to the frozen `fixedClock()` (`apps/app/src/state/testing.ts:53`). The date is a local literal in `packages/ui/src/logic/format.test.ts:5`, `packages/core/src/overdue.test.ts:4`, `packages/ui/src/stories/TaskList.story.vue:8`.
  - `addMockProperties` (`testing.ts:88-95`) copies the seed's `properties()` loop (`packages/core/src/seed/build.ts:89-95`).
  - Two readable-id schemes for `FIXTURE_PROPERTIES`: `o-<key>-<label>` (`testing.ts:98-99`) and `o-<label>` (`packages/filter/src/testing.ts:33-36`).
  - `'mac-studio'` three times: `testing.ts:45`, `seed/build.ts:58`, `tests/e2e/support/dataset.ts:14`.
- **Canonical:** R-39's target finished: `openTestCore({ adapter, clock, device, storage?, onFault? })` the one factory, the others its documented forms; `fixedClock(today)` the one frozen clock and `testClock` derived from `FIXTURE_TODAY`; `addMockProperties` calls the seed's step; one option-id scheme (filter's, since filter's tests can't import core); one `FIXTURE_DEVICE`.
- **Migration:** derive `testClock`'s start → replace the hand assemblies → `dataset.ts` signs with the seed's device on `fixedClock()` → one id scheme → replace date literals. Do it after R-102.
- **Spec/ADR:** none; ADR 050 covers it. Record the finish in R-39's status line.
- **Tests:** a signature `fixture-date-literal` on test files (`'2026-09-27'`, `Date.UTC(2026, 8, 27`), allowed in `packages/filter/src/testing.ts`.

#### R-104 `testCore()` promises both adapters, but four files that call it run on the stand-in only
- **Status:** done, 2026-10-16 (Q60): `ON_BOTH_ADAPTERS` is derived from every test file that calls `await testCore(` (`vitest.config.ts`); `both-adapters.test.ts` compares it with `git ls-files`, names the four, and keeps the `createTestCore(` check; ADR 049 decision 3 amended. `test:evolu` 21.4 s → 21.8 s; the four pass on Evolu.
- **Severity:** minor.
- **Evidence:** `testCore()` is "the core for tests that run on both adapters" (`packages/core/src/testing.ts:80-85`); which files run on Evolu is a hand list (`ON_BOTH_ADAPTERS`, `vitest.config.ts:7`). `packages/core/src/device.test.ts`, `ordering.test.ts`, `own-values.test.ts` and `row-edit.test.ts` call `await testCore(` but aren't listed. `ordering.test.ts` covers order keys under sync, where the adapters could differ. The guard checks one direction (`tests/integration/both-adapters.test.ts:8-14`).
- **Canonical:** the list is derived: every test file that calls `testCore(` runs on both. One fact, no list to forget (Q60).
- **Migration:** derive `ON_BOTH_ADAPTERS` (or add the reverse assertion) → measure `test:evolu`.
- **Spec/ADR:** a line in ADR 049 decision 3.
- **Tests:** `both-adapters.test.ts` both ways (it fails today on these four).

#### R-105 Six copies of "a store on the Inbox with these tasks" in the state tests
- **Status:** done, 2026-10-16: `inboxWith(titles, options)` in `apps/app/src/state/testing.ts` (`task` adds fields to each task); searched by the pattern (`run('view.jump.1')` then `core.task(… inbox: true`), it replaced the seven named and four more: `linger.test.ts`, `screens.test.ts`'s `trashWith`, `chrome.test.ts` (twice) and `drag.test.ts`. Helpers that add a step stay as thin wrappers on it (`inboxSelected`, `inboxShown`, `travelInbox`, `trashWith`, `pinnedTrip`).
- **Severity:** minor.
- **Evidence:** `inboxWith` in `apps/app/src/state/commands.test.ts:9`, `editor.test.ts:5`, `loading.test.ts:4`, `pickers.test.ts:8`, `selection.test.ts:5`; `storeWithTasks` (`menus.test.ts:8`); `inboxStore` (`entry.test.ts:21`). Each does `createTestStore` → `run('view.jump.1')` → `core.task(…)` → `idle()`.
- **Canonical:** one `inboxWith(titles, options)` in `apps/app/src/state/testing.ts`.
- **Migration:** add it; replace the seven definitions.
- **Spec/ADR:** none.
- **Tests:** n/a (R-100 would catch these if tests were included).

#### R-106 E2E specs re-declare landmark locators, and find the entry row by a CSS class
- **Status:** done (2026-10-17): `tests/e2e/support/landmarks.ts` (`sidebar`, `toast`, `screenTitle`, `viewSubtitle`, `settings`, `help`, `trash`, `viewEditor`, each on a page or a part of it); `entry.ts` owns the entry row by role and name (`entryRow`, and `ENTRY_ROW_NAME`, the name's one pattern, for `entry-placement.spec.ts`' in-page script; review F1 of `e671380`), so `.entry-input` is in no spec; `fixtures.ts`' three openers are `goToApp(page, url)`, and today.spec's own-clock URL is `APP_OWN_CLOCK`. 44 specs rewritten (locals that would have shadowed a helper renamed in their block). Guard: the signature `e2e-landmark` (specs only; `tests/e2e/support/**` allowed), with its catch and let-through cases in `arch.test.ts`. Left local on purpose: landmarks one spec reaches alone (Filter syntax's pane, Settings → Properties' panels), and a spec's own `page.goto` of a URL whose page has no rows (a new install).
- **Severity:** minor.
- **Evidence:** `sidebar` declared in seven specs, `toast` in five, `settings` in four, `heading` in four (one by `page.locator('h1')`, `sidebar-menu.spec.ts:10`), the editor's form twice (e.g. `complete-subtasks.spec.ts:9-10`, `screen-keys.spec.ts:9-13`, `trash.spec.ts:9`, `:13`). The entry row is `.entry-input` in 14 places across 10 specs (`keyboard.spec.ts:38`, `keys.spec.ts:48`, …), although it is a named combobox (`EntryField.vue:299-306`) and `tests/e2e/support/entry.ts:16-20` owns `entryOpen()`. Three openers of the app in `tests/e2e/support/fixtures.ts` (`:44`, `:54`, `:60`).
- **Canonical:** landmarks by role in one support module; `entry.ts` owns the entry row both ways, by role and name; one `goToApp(page, url)`.
- **Migration:** add the helpers; replace spec by spec.
- **Spec/ADR:** none.
- **Tests:** a signature for landmark roles and `.entry-input` in specs, allowed in `tests/e2e/support/**`.
- **Carried from the 2026-10-01 audit (2026-10-16):** R-41: a spec writes the app's URL by hand (`tests/e2e/today.spec.ts:17`, `'/?seed=fixture'`, without `today=` on purpose); a named URL in `tests/e2e/support/fixtures.ts` beside `APP`.

#### R-107 The dev hooks' shapes are re-declared by cast in every helper, and one spec asserts store state
- **Status:** done (2026-10-17): `DevHooks` in `apps/app/src/dev.ts` is the one shape; the app sets each hook through it (`exposeStore` replaces App.vue's cast), and the e2e helpers reach them only through `withHooks(page, fn, arg)` (`tests/e2e/support/hooks.ts`, one cast, of `window` to `DevHooks`), so `syncedChange`, `storageFault`, `storedTask`, `sqliteFunctions`, the queue's three and `listRowCount` are typed by the app's declaration (`syncedChange`'s storage is the real `StorageAdapter` now). The store-state assertion moved from `list-cursor.spec.ts` to `settings.test.ts` ([UI-58], [UI-74]: after a delete, the selected view is the next one); `support/settings.ts` is gone. Guard: the signature `dev-hook-by-cast` (the app and every e2e file), with its tests.
- **Severity:** minor.
- **Evidence:** the app declares each hook by a cast (`apps/app/src/App.vue:85`, `apps/app/src/dev.ts:41`, `:53`, `:88`); each helper re-declares it by another cast (`tests/e2e/support/device.ts:17-18`, `:32`, `:41`, `:50-51`; `queue.ts:9`, `:12`, `:17`; `rows.ts:18`; `settings.ts:5`). `tests/e2e/list-cursor.spec.ts:75` asserts the store's `selectedViewId`; since ADR 112 that belongs in `apps/app/src/state/settings.test.ts`.
- **Canonical:** a `DevHooks` interface exported from `dev.ts`, typed on both sides, one `hooks(page)` accessor; the state assertion in the store's unit test.
- **Migration:** declare it → type both sides → move the assertion → delete `support/settings.ts`.
- **Spec/ADR:** none.
- **Tests:** the type checker (`tsconfig.e2e.json`); the moved unit test ([UI-58], [UI-74]).

#### R-108 Story sample chips are hand-written text, not made by the chip formatter
- **Status:** done (2026-10-17): `packages/ui/src/stories/sample.ts` makes each sample row's chips with `rowChips` from a task record on `FIXTURE_TODAY`, with the fixture's default chips (Priority, Estimate) as `chipProps`; the chips came out the same as the hand-written ones, so no picture changed (strict comparison of TaskRow, TaskList and DragOverlay). A change to chip wording now changes the snapshots.
- **Severity:** minor.
- **Evidence:** `packages/ui/src/stories/sample.ts:4-20` writes chip text by hand (`'Sat 3 Oct'`, `'Due Wed'`, `'Overdue'`, …), feeding `TaskList.story.vue:21-23` and `DragOverlay.story.vue:36`. The app makes chips with `rowChips()` (`packages/ui/src/logic/format.ts:89`). A change to chip wording leaves the snapshots green with the old words.
- **Canonical:** stories build chips with `rowChips()` from records on `FIXTURE_TODAY`.
- **Migration:** replace the literals; the snapshots change once, with a `visual-change:` line.
- **Spec/ADR:** none.
- **Tests:** the snapshots.

#### R-109 Two Phase 4 sync rules have no test although their write paths exist, and several operations lack §4 rule 10's two-replica test
- **Status:** done, 2026-10-16. Two-replica tests that drive the operations: [SYNC-05] and [SYNC-07], an option removed while set elsewhere ([DATA-12]), a property deleted while its value is written ([PROP-16]) in `tests/sync/properties.test.ts`; `renameTag`/`deleteTag` against a tag add, and a delete against a remove and re-add (`tags.test.ts`); `emptyTrash` against a restore, never a lifecycle mix (`trash.test.ts`); `moveToView`, `indentTasks`, `outdentTasks` against edits (`moves.test.ts`); `deleteView` against a rename (`views.test.ts`); the convergence and cycle tests now call `updateTask` and `moveTasks`. One owner for the usual pair, `twoReplicas()` in `tests/sync/harness.ts` (about 20 copies folded), and `runOp(t, op, input)` in `packages/core/src/testing.ts`. Found: a rename against a concurrent removal of the old tag brings the tag back under the new name (OQ-22, asked). Not built: the optional check that every exported operation is named by a sync test (most of the 40-odd exports are pure checks or have no concurrency of their own; §4 rule 10 and the review checklist ask for the test per write path).
- **Severity:** debt.
- **Before Phase 4:** yes, before sync is switched on in the app.
- **Evidence:** [SYNC-05] and [SYNC-07] (`docs/spec/sync-security.md:33-35`) are cited by no test, yet `setPropertyTx`, `renamePropertyKey` and the harness (`tests/sync/harness.ts`) exist. Operations with concurrency behaviour and no test in `tests/sync/`: `renameTag`/`deleteTag` against a tag add (`packages/core/src/operations/tags.ts:21-38`); `deleteProperty` against a value write on the same deterministic row (`operations/properties.ts:180-186`); `updateProperty` removing an option another device sets ([DATA-12]); `moveToView`; `emptyTrash` against a restore; `indentTasks`/`outdentTasks`; `deleteView` against an edit. The convergence tests call `updateTaskTx`, not operations (`tests/sync/convergence.test.ts:67-68`, `:82-83`).
- **Canonical:** each sync rule and each operation gets a test on `createReplicas` + `concurrently()` that drives the operation (§4 rule 10, ADR 049). Phase 4's "conflict and reparent-race integration tests" start from this list.
- **Migration:** [SYNC-05] and [SYNC-07] first; then one test per path. After R-102.
- **Spec/ADR:** none.
- **Tests:** the tests; optionally a check in `scripts/arch/` that every exported operation is named by some `tests/sync/` test.

### Category 7: readiness for Phase 4 (sync)

#### R-110 An edit session saves its opening snapshot, so a change that arrived by sync while it was open is reverted
- **Status:** done, 2026-10-16 (ADR 126, Q36 (a)): the view editor's Save of an existing view sends `changedFields(opened, draft)` (`view-editor.ts`; the session keeps `opened`); `view.save` with an id passes it to `updateView` as a `ViewPatch`, checked over `viewInputOf(stored)` and writing only the columns it names; the row editor sends `title` only when it changed (`RowEdit.title` optional; `rowEditOf` in `packages/ui/src/logic/quick-entry.ts`, R-70's owner, which `TaskRow.vue` calls; `editTaskInRow`; `task.rename`, whose undo step is named for the task); `Tx` and undo compare a JSON column by its parsed value (`sameValue({ storage, table, column }, a, b)` over `StorageAdapter.isJson`), and `changedFields` by value too, through one `canonicalJson` (`packages/core/src/json.ts`). Spec: [UI-21], [CMD-44]. Tests: `tests/sync/edits.test.ts` (both editors, two replicas), `changedFields` and the session's `opened` (`view-editor.test.ts`), a filter patch leaves a name changed elsewhere and a patch is checked as stored (`views.test.ts`), a reordered stored filter writes nothing while a text column compares as text (`tx.test.ts`). Left: `renameKeyInViews` keeps its own comparison (it filters before writing, so no empty update is made); `task.setTags { set }` stays (tests only).
- **Severity:** structural.
- **Before Phase 4:** yes, before sync is switched on.
- **Evidence:**
  - `Tx.changed` compares each value with the row as stored when the step runs (`packages/core/src/tx.ts:105-117`), not with what the editor opened with. A column the person never touched, whose stored value changed meanwhile, differs from the stale draft and is written back.
  - View editor: `saveView` builds a full `ViewInput` from the draft (`apps/app/src/state/editor.ts:171-187`); the session is made once from `initial` and never rebased (`packages/ui/src/logic/view-editor.ts:183-205`). A rename or unpin from the phone is reverted by the Mac's Save of a filter change.
  - `updateView` always writes `name`, `filter` and `layout` (`packages/core/src/operations/views.ts:74-90`, `namedColumns`). Its comment says a caller that changes only the filter "never resets a view's chips or sort", but the agent's `update_view` must still send the name it read.
  - Row edit: `editTaskInRow` always writes `title: input.title` (`packages/core/src/operations/tasks.ts:238`). The row editor keeps the title it opened with ([UI-53], `packages/ui/src/components/TaskRow.vue:60-66`, `:78`), so Enter after changing only a date reverts a title another device changed. The detail pane gets it right: it saves the title only if it differs from the text when typing began (`DetailPane.vue:57-62`). One rule, two paths.
  - ADR 084 decision 2 (`docs/adr/084-synced-values-two-devices-edit.md:20`) says decision 1 keeps a rename and a re-filter apart. Its test (`tests/sync/views.test.ts:25-31`) reads the view inside `concurrently()`, just before writing, so it never models a snapshot taken before a change arrived.
  - Already safe: the row edit's dates, tags and options are deltas over the stored own values (`packages/core/src/row-edit.ts:84-95`); the tag picker sends `toggle`/`add`. `task.setTags { tags }` (`packages/core/src/commands/defaults.ts:243`) is the one remaining whole-list task write, used only by tests.
  - **Suspicion, same class (from C-17):** `Tx.changed` compares JSON columns as text (`tx.ts:29`, `:111`), and `updateView` always re-encodes `filter` (`operations/views.ts:41`, `:85`). If a stored value's text differs from `JSON.stringify(decode(it))` (an import, another version's writer), a rename also writes back the unchanged filter, overwriting a concurrent filter change. No app path was found that produces such text. `renameKeyInViews` compares JSON itself for this reason (`operations/properties.ts:93-98`), against the §1 rule that no call site compares.
- **Canonical:** an edit sends what the person changed, never the whole object (Q36). Each editor diffs its draft against the snapshot it opened with and passes only the changed fields:
  1. `updateView` takes a patch; `checkView` validates the stored view with the patch laid over it; `name`, `filter` and `layout` are written only when named.
  2. `editTaskInRow` writes `title` only when it differs from the title the editor opened with (the app leaves it out, as DetailPane does, or `RowEdit` carries the opened title).
  3. The view editor sends `changedFields(initial, validDraft)`, a pure function in `view-editor.ts` (with R-68's mappings).
  4. `Tx` compares JSON columns by parsed value, so no caller compares (closes the suspicion and lets `renameKeyInViews` drop its own comparison).
  Rebasing the draft on refresh was considered and rejected: it loses unsaved edits to the same field ([UI-53]) and needs a merge UI. A diff keeps both edits when they touch different fields, and the later write wins on the same one, which is what ADR 084 decision 2 meant.
- **Migration:** spec first ([UI-21]/[UI-67] and [CMD-44]: a save writes only what was changed) → `changedFields` with tests → `updateView` patch → the row edit's title → JSON compared parsed in `Tx` → ADR 084 decision 2 amended to name the mechanism. Optionally drop `{ set }` from `task.setTags` (no product path uses it).
- **Spec/ADR:** yes: an ADR amending ADR 084 decision 2 and ADR 099 (what Save sends), plus the spec lines.
- **Tests:** a two-replica test per editor: the Mac's session opens, the phone renames the view and it syncs, the Mac changes the filter and saves; both devices have the phone's name and the Mac's filter. The same for the row edit's title. Unit tests for `changedFields`; `updateView({ id, filter })` leaves the name alone; `tx.test.ts` `[DATA-09]`: a stored filter with keys in another order, "updated" to the same filter, writes nothing.

#### R-111 Synced settings are read without the check every write applies (§4 rule 3)
- **Status:** done, 2026-10-16 (ADR 124 decision 1, Q42 (a)): `settings.ts` owns each setting's key (`WEEK_START_SETTING` replaces the literal), default and check (`settingProblem`, moved there); `readSetting` (and `inheritedFields`) read a value that doesn't parse or that the check refuses as never set, warn, and leave the row; `weekStart`, `readPBinding` and `inheritedFields` read through it, so `loadSchema` no longer throws on a bad setting. [DATA-27] and [DATA-31] say so. Tests in `settings.test.ts`: 0, 8, `"1"` and malformed JSON read as Monday with the row left; a stored `"false"` isn't a no; a P binding that isn't an id reads as unset. Found on the way and asked (ADR 124's Consequences): a property value that isn't JSON fails every task query.
- **Severity:** structural.
- **Before Phase 4:** yes.
- **Evidence:**
  - Writers check: `settingProblem` (`packages/core/src/operations/settings.ts:43-48`) on every write and on import.
  - Readers trust: `getSetting` parses with no guard (`packages/core/src/settings.ts:14`); `weekStart` returns whatever is stored (`:23`); `inheritedFields` casts with `as boolean | undefined`, so a stored `"false"` counts as inherited (`:50-51`); `readPBinding` casts to `string` (`:33`).
  - Effects: a week start of `0`, `9` or `"1"` reaches `startOfWeek`/`startOfNextWeek` (`packages/filter/src/dates.ts:51`, `:54`) and silently shifts every "this week" filter, the date pickers and quick entry. Malformed JSON makes `getSetting` throw inside `loadSchema` (`packages/core/src/query.ts:99`, `:108`), so no refresh succeeds.
  - Views, properties and statuses have "tolerant reader plus repair or needs-repair" (`groupingOf`, `chipsModeOf`, `viewProblems`, `statusOf` + `repairStatuses`, `Schema.flagged`). Settings have neither, and their rule lives beside the writer.
  - The literal `'week_start'` is written four times (`settings.ts:23`; `operations/settings.ts:11`, `:13`, `:45`); `P_PROPERTY_SETTING` is a constant.
- **Canonical:** `settings.ts` owns each setting's key, default and check. A reader takes the stored value only when `settingProblem` accepts it, else the default (and logs). `settingProblem` moves to `settings.ts`; a `WEEK_START_SETTING` constant replaces the literal. Whether a bad value is also rewritten is Q42.
- **Migration:** move `settingProblem` → one `readSetting(ctx, key, fallback)` that parses safely and applies the check → route `weekStart`, `inheritedFields`, `readPBinding` through it → name the key. Do it before R-115 adds the home time zone setting.
- **Spec/ADR:** [DATA-27] and [DATA-31] say what a reader does with a value it can't use (Q42).
- **Tests:** `settings.test.ts`: `[DATA-27]` a stored week start of 0, 8, `"1"` and malformed JSON each read as the default; `[DATA-31]` a stored `"false"` isn't inherited.

#### R-112 The command context's `schema()` returns the last refresh's copy, not the current schema core's contract promises
- **Status:** done, 2026-10-16: `ChangeTracker.upToDate()` (`apps/app/src/changes.ts`) is true only when the last *finished* refresh started at the current change count; the command context's `schema()` is `currentSchema(changes, cached, load)`, which reuses the refresh's copy only then. Tests: `changes.test.ts` (false from a change until the refresh after it finishes; a failed refresh leaves it false), `commands.test.ts` (`currentSchema`). The store-level case (review F1 of `12792ce` and of `89c6e30`): `createTestStore`'s `onStorage` hook lands a rename written elsewhere at the second query of one command's catch-up refresh, after it has read the schema, while another command waits behind it naming the new key; measured, it fails with the old wiring for landings at queries 2–10 and passes now (later landings fall inside the waiting command, after its own read: a race no reader can close).
- **Severity:** structural.
- **Before Phase 4:** yes.
- **Evidence:**
  - `apps/app/src/state/commands.ts:86`: `schema: async () => d.schema.value ?? loadSchema(d.core)`.
  - Core's contract (`packages/core/src/commands/registry.ts:109-110`): "Loads the current schema … commands call it when they need it." 17 call sites in core commands (`defaults.ts` 10, `properties.ts` 5, `settings.ts` 1, `views.ts` 1).
  - Core's tests and the two-replica harness load it fresh (`tests/sync/undo.test.ts:86`), so no test covers the app's path.
  - A synced change (a property renamed, retyped or deleted; inherited fields; week start) posts its refresh behind jobs already queued (`apps/app/src/changes.ts:37`). Those jobs decide what to write from the old schema. On one device the copy is always fresh because every command ends with `catchUp`, which is why nothing shows it before Phase 4.
- **Canonical:** `schema()` returns the current schema. To keep the cache's speed, it reuses `d.schema.value` only when no change has arrived since the refresh that produced it: a counter, not a value comparison (§4 rule 5). Note that `catchUp` sets `refreshedAt = count` when a refresh *starts* (`changes.ts:24`), before the new schema is stored, so the check must be "a refresh that started at this count has finished", not `count === refreshedAt`.
- **Migration:** add to `ChangeTracker` a counter of the last *finished* refresh and an `upToDate()` that compares it with `count` → `schema: async () => (d.changes.upToDate() && d.schema.value) || loadSchema(d.core)` → leave `loaded` as it is (its contract is "as the screen last loaded").
- **Spec/ADR:** none (it restores core's contract); a note in ADR 057's consequences.
- **Tests:** `commands.test.ts`: a property rename written through `t.core` without `idle()`, then `task.setProperty` with the new key succeeds; `changes.test.ts`: `upToDate()` is false during a refresh started after a change; a two-replica case through the store's context.

#### R-113 Property commands are addressed by key, a value sync can change or duplicate, while Settings → Properties selects by id
- **Status:** done, 2026-10-16 (ADR 125, Q37): `property.update/rename/changeType/delete` and `property.setP` take `{ id }`, as do `propertyUsage` and `previewTypeChange`; the key-takeover question names the property by id; the panel (`PropertySettings.vue`) selects and emits ids, and the app's actions pass them. One `propertyByKey(schema, key, { flagged })` (moved to `query.ts` beside `propertyById`, to keep `properties.ts` out of a cycle) replaces the three lookups, each caller saying its scope (R-61's item). Tests: core, two live properties sharing a key, `property.delete { id }` removes the one named ([DATA-39]); app, Delete acts on the selected property though a sync gave its old key to another first. Not built: a two-replica case through the store's panel (the store-level race is covered by the app test, since the command carries the id the panel holds).
- **Severity:** structural.
- **Before Phase 4:** yes.
- **Evidence:**
  - `apps/app/src/state/property-settings.ts:1-4`, `:40` select by id ("§4 rule 5, so a rename … keeps it"). Every action passes a key: `:82` `update`, `:85` `rename`, `:90` `previewTypeChange`, `:92` `changeType`, `:93` `setP`. The panel's events emit keys (`App.vue:268-277`).
  - Core's commands take `{ key }` and look the id up when they run (`packages/core/src/commands/properties.ts:20-63`, `commands/settings.ts:17-25`, through `propertyByKey`, `packages/core/src/properties.ts:13-17`). ADR 077 unit e3 made the operations take ids; the step from the screen to the command still goes by value.
  - Keys change ([PROP-06]) and, under sync, two live properties can share one until the repair runs ([DATA-39]; `loadProperties` gives it to the lowest id, `packages/core/src/query.ts:40`). A Delete pressed for B, queued while a sync gives B's old key to A (the race `tests/sync/keys.test.ts:43` builds), deletes A. A rename that arrives first makes the command fail with "There's no property".
  - A property is looked up by key three times with one message but different scopes: `properties.ts:13-17` (flagged included), `tasks.ts:189-190` and `operations/tasks.ts:187-188` (valid keys only).
- **Canonical:** commands that act on one property definition take its `id`, as tasks and views do; the panel already holds it, and `editableProperties` carries it (`apps/app/src/state/settings.ts:72`). Keys stay where a key is what the person typed (a filter, quick entry, the agent's `props`), through one `propertyByKey(schema, key, { flagged })` that makes each caller say its scope. All five commands are `palette: false`, so no palette path needs a key-to-id step.
- **Migration:** core's `property.update/rename/changeType/delete`, `property.setP`, `previewTypeChange` and `propertyUsage` take `id` → the app passes `selectedProperty` and the panel emits ids → one scoped `propertyByKey`.
- **Spec/ADR:** an ADR, or an amendment to ADR 077 unit e3 (it changes command arguments; Q37).
- **Tests:** core: two live properties sharing a key, `property.delete { id: <higher> }` deletes that one ([DATA-39]); app state: a rename synced between select and delete still deletes the selected property; a two-replica rename-plus-takeover while the other replica's panel holds the old property.

#### R-114 The agent API can change tags and multi-select options only by writing whole lists across tool calls; `create_task` ignores unknown fields
- **Status:** done, 2026-10-17 (ADR 129, Q38 (a)): [AGENT-16] (list changes are deltas) and the `update_task` row in `agent-api.md`; `updateTask` takes `tags: { add, remove }` and a multi-select's `props.<key>: { add, remove }`, handing them to `changeTags` and `changeOption`, and refuses a whole list for either before anything is written; `createTask` refuses a field it doesn't know through the same check `updateTask` uses (`refuseUnknownFields`, `operations/tasks.ts`), [AGENT-10]. Tests: `operations/tasks.test.ts` (each fails with its change undone), and the two-replica test in `tests/sync/options.test.ts` (the agent's replica adds an option and a tag by delta while the Mac removes an option: both survive). The tools themselves come with `apps/agent` in Phase 4.
- **Severity:** structural (it blocks the Phase 4 agent).
- **Before Phase 4:** yes, the spec decision; the code with the agent.
- **Evidence:**
  - `docs/spec/agent-api.md:18-31`: no tool adds or removes a tag or a multi-select option. `changeTags`/`changeOption` (`packages/core/src/operations/tasks.ts:176-195`) map to no tool.
  - `update_task` → `updateTask` (`operations/tasks.ts:210-226`) takes `props` by key and writes each through `setPropertyTx`; a multi-select there is a whole list. The patch can't carry tags at all (`isPatchField`, `:203`). To add `#errand` the agent must `get_task`, compute the list, and write it back in a second call; an option another device removed meanwhile is revived. §4 rule 2 (`docs/architecture.md:172`) forbids this; ADR 077 R6 named the gap without closing it on the agent's side.
  - `create_task` → `createTask` accepts `tags` and `props`, but `validatePatch` (`packages/core/src/tasks.ts:59-70`) iterates `TASK_FIELDS` and silently ignores any other key, so `create_task({ title, due: '2026-10-20' })` creates a task without a due date and reports success. `updateTask` refuses unknown fields (`operations/tasks.ts:219`). One rule, two paths.
- **Canonical:** the agent's list writes are the same deltas the app sends (`{ add, remove }`, routed to `changeTags`/`changeOption`; the tool shape is Q38). `createTask` refuses unknown fields through the field check `updateTask` uses.
- **Migration:** Q38 → `agent-api.md`'s tool row and a new [AGENT] rule that list changes are deltas → one shared input check for `createTask` and `updateTask` (core, unit-tested) → the tool tests in Phase 4.
- **Spec/ADR:** spec (`agent-api.md`); an amendment to ADR 077's tool mapping. Write with R-96.
- **Tests:** core: `createTask` refuses an unknown field ([AGENT-10]); a two-replica test where the agent replica adds an option while the Mac removes another, both survive (as `tests/sync/options.test.ts:31` does for the app).

#### R-115 ADR 035 (the synced home time zone) is in Phase 4's scope but has no spec, and the spec's "today" rules assume a device
- **Status:** done, 2026-10-17, as far as it is before Phase 4 (the spec, by the spec-first rule): ADR 128 (Q39 (b); decisions 5–6, the unset zone and how it is chosen, the owner's answers 2026-10-17) amends ADR 035's schedule; [DATA-42] (the home time zone setting) and [AGENT-15] (the agent's clock, and its refusal with no zone set) are new and scheduled for Phase 4; [DATA-03], [FILT-09] and [DROP-02] say "the clock's zone: the device's own, or the home time zone for a replica with no device of its own"; `phases.md` says only ADR 035 decision 3 is Phase 4's. `createContext` requires its clock (`CoreOptions.clock`, a type test in `clock.test.ts`), so no caller gets the host's zone silently. Left for Phase 4, held by the two scheduled spec IDs: the setting's key, check and reader in `settings.ts`, its command and Settings row, the write when an account is created, and the agent's `zonedClock(homeZone)`.
- **Severity:** structural (Phase 4's exit needs Hermes to run `run_view("Today")`).
- **Before Phase 4:** yes, the spec (it is Phase 4's first unit by the spec-first rule).
- **Evidence:**
  - `docs/phases.md:58` puts "Times of day and the synced home timezone (ADR 035)" in Phase 4. ADR 035 is accepted (`docs/adr/035-times-of-day-and-timezones.md:3-5`).
  - No spec ID defines a home time zone, fixed due or deadline times, `now` in filters, or the new columns.
  - [DATA-03] (`docs/spec/data-model.md:14`), [FILT-09] (`docs/spec/filters.md:92`) and [DROP-02] (`docs/spec/views.md:58`) say "the device's local timezone"; for the agent's replica that is the VPS's zone, which ADR 035's own context calls wrong. [DATA-03] already allows "a clock for another zone (the agent's)" but no rule says where that zone comes from.
  - `createContext` defaults to `systemClock` (`packages/core/src/context.ts:33`), the host's zone. An agent that forgets the clock gets the wrong "today" with no error.
  - [DATA-26]'s reserved prefixes `do_`/`due_`/`deadline_` and the reserved `now` (`packages/filter/src/fields.ts:117-121`) are already built for ADR 035, with no spec rule to explain them.
- **Canonical:** spec first. The home time zone is one synced setting row through `setSettingTx` ([DATA-27]'s pattern, default worked out when read, read through R-111's checked reader); `agent-api.md` says the agent's clock is `zonedClock(homeZone)`; [DATA-03], [FILT-09] and [DROP-02] say "the clock's zone: the device's own, or the home zone for a replica with no device of its own". `createContext` requires `clock`, so no caller silently gets the host's zone. How much of ADR 035 is Phase 4 is Q39.
- **Migration:** Q39 → the spec IDs → the setting, its reader and its command ([CMD-01]) → the agent's clock.
- **Spec/ADR:** spec, yes. ADR 035 already decides; an amendment only if the owner splits it.
- **Tests:** core tests with `fixedClock` in Asia/Kolkata against UTC around midnight (ADR 035 decision 9): `run_view('Today')` gives the home zone's day; a two-replica test that the setting syncs; `createContext` without a clock doesn't compile (if made required).

#### R-116 An order key the library can't read has no import check, no tolerant reader and no repair
- **Status:** done, 2026-10-17 (ADR 124 decision 2, Q44 (a)): `orderKeyProblem(key)` (`packages/core/src/ordering.ts`) asks the library itself, as a neighbour on either side; the import asks it of every ordered row's key (task, view, sidebar group, property; `import-checks.ts`), refusing the file with the row named ([EXP-09]); every key made beside stored ones reads them through `readableKey`/`lastReadableKey`, so an unreadable key counts as missing and is never rewritten: a task's neighbours (`taskPositionKey`, the twins' upper bound too; the row stays a sibling, so a move after it still works), `nextViewOrder`, `nextSidebarGroupOrder`, `nextPropertyOrder`. No repair (Q44). [TREE-05] and [EXP-09] say so. Searched every key builder (`keyBetween(`, `appendKey(`, `seedKeys(` across `packages/`): these four, and the seed's fixed keys. Tests: `ordering.test.ts` (the check against the library's own refusals and every key the app makes; a task first, last, after a readable and after the unreadable sibling; a view, group and property after an unreadable last), `import-checks.test.ts` (each table's key refused, named).
- **Severity:** debt (recommended before Phase 4, not blocking).
- **Evidence:** `keyBetween` calls `generateKeyBetween` (`packages/core/src/ordering.ts:46-55`), which throws on keys it can't parse (reviewer 5 checked: `""`, `"a"`, `"!x"` all throw). An import checks every task field but `order_key` (`packages/core/src/operations/import-checks.ts:52-53`), and no key of `view`, `property_def` or `sidebar_group`. `siblingsOf` skips a null key (`ordering.ts:84`) but keeps a malformed one. After a merge import of a damaged file, every insert or move next to that task fails with raw library text worded as "Couldn't finish …" ([UI-73]). No repair touches keys (`packages/core/src/maintenance.ts:43-52`); [TREE-05] says nothing about it.
- **Canonical:** `orderKeyProblem(key)` in `ordering.ts`; the import asks it of every ordered row (as [EXP-09] asks each write's check); a reader that builds a key treats an unreadable neighbour as missing, or `maintenance()` re-keys it from its id, signed `repair` (Q44).
- **Migration:** spec line in [TREE-05]/[EXP-09] → `orderKeyProblem` with tests → import check → tolerant reader or repair.
- **Spec/ADR:** spec yes; an ADR only if a repair is added (a new write path under ADR 087).
- **Tests:** an import with `order_key: "a"` is refused, naming the task ([EXP-09]); `orderKeyProblem` against the library's own validation; a two-replica test if a repair is chosen (§4 rule 10).

#### R-117 The CSP fixes the relay's host at build time, while onboarding and Settings let the person type a relay URL
- **Status:** done, 2026-10-17, as far as it is before Phase 4 (the decision): ADR 130 (Q40 (a)) amends ADR 093; [SYNC-19] (the relay URL is the build's, its host named in `connect-src`, nothing wider; scheduled for Phase 4), [UI-23] (onboarding asks for no relay), [SYNC-15] and [SYNC-18] say so, and `phases.md`'s Settings shows the relay read-only. `tests/integration/tauri-config.test.ts` holds `connect-src` to exactly Tauri's IPC, so the relay's host is added on purpose. Left for Phase 4, held by [SYNC-19]: the build setting, the relay in the CSP and in `transports`, Settings' read-only row.
- **Severity:** debt (a typed relay on another host fails silently in the built app; E2E can't see it, ADR 093 decision 3).
- **Before Phase 4:** yes, the decision (it shapes onboarding).
- **Evidence:** `APP_CSP`'s `connect-src 'self' ipc: http://ipc.localhost` (`scripts/lib/tauri-config.ts:13-25`); ADR 093's consequences: Phase 4 adds the relay's `wss://` host "when the relay URL is known"; `docs/architecture.md:115` "added here, by name". [UI-23] (`docs/spec/ui.md:92`) has onboarding ask for "the relay URL"; `docs/phases.md:58` has Settings show it; [SYNC-15] says "the configured relay URL(s)". No rule says the URL is fixed, or how the CSP follows it.
- **Canonical:** decide whether the relay belongs to the build or the account (Q40), then the spec says which and `tests/integration/tauri-config.test.ts` checks it.
- **Migration:** Q40 → [UI-23], [SYNC-18] → the CSP generator and onboarding.
- **Spec/ADR:** spec; an ADR 093 amendment.
- **Tests:** `tauri-config.test.ts` asserts `connect-src` names exactly what the spec says; if URLs are refused, a unit test of the refusal's words.

#### R-118 Opening Evolu is written twice, web and Node, and Phase 4 changes exactly this code
- **Status:** done, 2026-10-17: one `openEvolu(run, options)` (`packages/storage/src/evolu/open.ts`) does every step; `openEvoluWeb` and `openEvoluNode` build only their run and pass their extra options (one options type, `OpenEvoluOptions`, extended by each). The copied `?? ''` went: in this Evolu version an app owner's `mnemonic` is not optional. The carried R-40 item: `openEvolu` returns `dispose`, and every opener in the tests calls it (the harness's `close`, the contract suite after each test, `evolu-adapter.test.ts` after all, `openTestCore`'s cores at each file's end through `tests/setup/close-evolu.ts`, which runs before every test file). Searched by the steps (`createAppOwner`, `createEvolu(`, `mnemonicToOwnerSecret`) across `packages`, `apps` and `tests`: only `open.ts` now; the contract-734 probe's child process opens Evolu through `openEvoluNode` and exits. Tests: the contract suite opens the Node path, the end-to-end tests the web one; `evolu-adapter.test.ts` checks the transports are set in `open.ts` alone and both platforms open through it.
- **Severity:** debt.
- **Before Phase 4:** yes, before the sync setup is written.
- **Evidence:** `packages/storage/src/evolu/web.ts:28-43` and `packages/storage/src/evolu/node.ts:124-141` repeat the same steps: a secret from the mnemonic or a new one, `createAppOwner`, `createRun`, `forwardFaults`, `createEvolu(EVOLU_SCHEMA, { appName, appOwner, transports })`, and `mnemonic: appOwner.mnemonic ?? ''`. The option types repeat their fields (`web.ts:10-21`, `node.ts:111-122`). Phase 4 adds restoring an owner and relays; each would be written twice, and the `?? ''` (a missing mnemonic made empty) is already copied.
- **Canonical:** one `openEvolu(deps, options)` in `evolu/adapter.ts` (or `evolu/open.ts`); the platform files build only their deps and extra options (`memoryOnly`, `isolated`, `onStorageUnavailable`).
- **Migration:** extract → both entry points call it → one options type with platform extensions.
- **Spec/ADR:** none.
- **Tests:** the contract suite opens the Node path; the app's E2E covers web.
- **Carried from the 2026-10-01 audit (2026-10-16):** R-40 step 4 (review F4 of `b5c785c`): `openEvoluNode` returns no way to close its Evolu instance; the harness's `close` (`tests/sync/harness.ts`) closes only the relay, and the contract suite (`packages/storage/src/contract.test.ts`) and `openTestCore` never close what they open. `openEvolu` returns a `dispose`, and every opener in the tests calls it.

### Category 8: carried from the audit of the 2026-10-01 review (2026-10-16)

The 2026-10-01 report's 50 findings were checked against the code at 24b0de5: 32 done, 18 in part. What is left is carried by a finding here (ADR 065 counts only this report): most by findings above (a line "Carried from the 2026-10-01 audit" under R-67, R-76, R-86, R-106, R-118; the rest already named), and these seven.

#### R-119 Built-in field lists still written by hand (R-01's rest)
- **Status:** done (2026-10-17): each catalogue entry says what each list asks (`inBuilder`, `sortRank`, `inRules`, `quick`, `stampedNow`, `patched`), and `BUILDER_FIELDS`, `SORT_FIELDS`, `RULE_FIELDS`, `QUICK_FIELDS`, `STAMPED_FIELDS`, `PATCHED_FIELDS` are derived from it, pinned in `fields.test.ts`; quick entry, the editor, `ruleFields`, `entryPlacement` (a fifth list, `['created_at', 'updated_at']`, found by the search) and the task patch read them; `TASK_FIELDS` is gone. `builtin-field-list` covers the tuple form, a `!==`/`&&` pair and nine more field names, each old list among its catch cases.
- **Severity:** debt (ADR 035 adds date fields; each list must be found and changed).
- **Before Phase 4:** no.
- **Evidence:** quick entry's `BUILTINS` names six built-ins with their kinds as tuples (`packages/core/src/quick-entry.ts:23-26`); the editor's `NOT_FILTERED` and `SORTED` (`packages/ui/src/logic/editor.ts:24-25`); `ruleFields` leaves out `parent_id` and `do_time` by name (`packages/core/src/drop-rules.ts:32`); `TASK_FIELDS` (`packages/core/src/tasks.ts:16`), kept "for R-20", which closed without it. The signature `builtin-field-list` doesn't see a list of tuples.
- **Canonical:** `BUILTIN_FIELDS` (`packages/filter/src/fields.ts`) carries what each list asks (filterable, sortable, rule-settable, quick entry's kind and words, patchable), and each list is derived from it (R-01's Canonical, ADR 068).
- **Migration:** one attribute per list → derive each → widen the signature to the tuple form, run first on the old code.
- **Spec/ADR:** none (ADR 068's catalogue).
- **Tests:** the derived lists pinned in `fields.test.ts`; the signature's catch and let-through cases in `scripts/arch/arch.test.ts`.

#### R-120 `Tx.update` writes to a row that doesn't exist, and storage makes a partial row (R-20's deferred guard)
- **Status:** done (2026-10-17, Q66 (a)): `Tx.update` refuses an id neither stored nor written earlier in the same step (`CoreError`, "That doesn’t exist."), after the read `capture` already makes; no product write relied on creating (core's 777 tests and the rest pass unchanged). ADR 084's "Built later" says so. Tests: `tx.test.ts` (an unknown id is refused and nothing is stored; a row inserted earlier in the step, and a deleted one, can be updated).
- **Severity:** structural (Phase 4's agent passes ids from outside).
- **Before Phase 4:** yes, decided.
- **Evidence:** review F2 of `b5c785c` deferred "`Tx.update` refuses a missing row" to R-20, which closed without it. `Tx.update` (`packages/core/src/tx.ts:79-82`) records `existed: false` and writes anyway; on both adapters an update of a missing row creates a row with only those columns (ADR 049 decision 2; `contract.test.ts`). Today core's writes read their row first (`liveTask` throws "That task doesn't exist."), so none is known to reach it; 28 `tx.update(` calls in core's product code would each have to keep doing so.
- **Canonical:** `Tx.update` refuses a row it can't read (a `CoreError`), and a write that may create uses `upsert` (Q66, the owner's choice).
- **Migration:** if refused: the guard in `Tx.update`, then every caller that relies on creating (if any) moves to `upsert`.
- **Spec/ADR:** a line in ADR 084 (`Tx`'s rules), if the guard is chosen.
- **Tests:** `tx.test.ts`: an update of an id never written throws and writes nothing.

#### R-121 Eleven floating promises left as baseline debt, and the git-failure test R-24 proposed (R-24's rest)
- **Status:** done (2026-10-17, Q67 (a); D11): the nine in ui and the app return or await their promise where something takes it: `EntryField.vue`'s three handlers are `async` and await `nextTick`, its text measure is a `flush: 'post'` watcher, `QuickFilterBar.vue`'s focus and App.vue's watcher return theirs to Vue, `DatePicker.vue`'s key handler and EntryField's completion key return theirs to the keymap's dispatcher, which now reports a rejected one (`createKeyScopes(report)`, the store's `showProblem`), and the drop's pointer listeners catch into the same. Storage's two Evolu fibers keep `void` as reasoned exceptions (Evolu's documented pattern). The git-failure case is in `scripts/lib/git.test.ts` (a failed call throws, `allowFail` gives null). Tests: `keymap.test.ts` (a rejected handler is reported), `git.test.ts`; the lint at zero but the two exceptions.
- **Severity:** minor (one can drop a rejection).
- **Before Phase 4:** no.
- **Evidence:** `scripts/arch/baseline.json`, `no-floating-promises`: `App.vue` 3 (one is `void s.endDrag().then(focusList)`, whose rejection nothing handles), `EntryField.vue` 4 and `QuickFilterBar.vue` 1 (`void nextTick`), `DatePicker.vue` 1, `packages/storage/src/evolu/node.ts` 2. The owner's rule (2026-10-02): existing ones are removed as their code is touched. R-24's proposed test "a spec-check git failure is reported, not read as no change" doesn't exist (`scripts/lib/git.test.ts` tests renames).
- **Canonical:** remove the eleven now (Q67, the owner's choice).
- **Migration:** each awaited, or posted as a job where it is one; ratchet the baseline to zero.
- **Spec/ADR:** none.
- **Tests:** the lint rule at zero; the git-failure case in `scripts/lib/git.test.ts`.

#### R-122 Settings → Properties' state module has no unit tests (R-30's rest)
- **Status:** done, 2026-10-16: `apps/app/src/state/property-settings.test.ts` on `createTestStore`: [PROP-03] a rename keeps the selection (it is the id); [UI-74] a property deleted on another device gives way to the one that took its place; [PROP-09]/[PROP-11] the type-change question goes once the type has changed; [PROP-24] New property twice makes two keys. No code change: all passed.
- **Severity:** minor.
- **Before Phase 4:** no.
- **Evidence:** `apps/app/src/state/property-settings.ts` has no test file; review F2 of `0ec9ba0` deferred two of its branches to R-30 (a property deleted elsewhere gives way to the first, `:51-53`, `:62-64`; the type-change question goes once the type changes, `:67-68`), both tested end to end only. `apps/app/src/state/settings.test.ts` covers the arrow keys.
- **Canonical:** `apps/app/src/state/property-settings.test.ts` on `createTestStore`, as the other state modules.
- **Migration:** the tests; no code change unless one fails.
- **Spec/ADR:** none.
- **Tests:** [PROP-03] the selection by id; [PROP-11] the question goes with the type change; `create` twice gives two keys (with R-78's).

#### R-123 Colours are checked twice, and a length is written in a component (R-32's rest)
- **Status:** done (2026-10-17): `--completion-min-width` and `--completion-max-width` in `tokens.css`, which `EntryField.vue`'s `.qe-list` draws with; `list-placement.test.ts` reads the widest from `tokens.css` (and checks the list draws with the token) against `LIST_RIGHT_ROOM`. `design.test.ts`' colour scan reads only what stylelint can't (`.ts` modules, a `.vue` file without its `<style>` blocks; stylelint's `color-no-hex` checked first on a colour in a `.vue` style), with its own cases: a colour in a `.ts` module and in a template are found, one in a style block and an `href="#top"` aren't. Its stale `contrast.ts` exclusion (R-88 folded that file) is gone.
- **Severity:** minor.
- **Before Phase 4:** no.
- **Evidence:** `packages/ui/src/logic/design.test.ts:55-70` scans `.vue` and `.css` by regex for colours, which stylelint already refuses there (R-32's Canonical: stylelint the one checker, the scan for `.ts` and templates). `.qe-list { max-width: 320px }` (`packages/ui/src/components/EntryField.vue:473`) is a size outside `tokens.css` (CLAUDE.md), and `list-placement.test.ts:56` reads it by regex over the CSS; review F1 of `803aa0a` deferred the token to R-32 (`e62c6c6`), and ADR 111 added none. stylelint's token rule doesn't cover widths.
- **Canonical:** a token for the list's width, read by the test from `tokens.css`; the colour scan limited to what stylelint can't read.
- **Migration:** the token → the test reads it → narrow the scan, run first on a colour in a `.ts` file.
- **Spec/ADR:** none.
- **Tests:** `list-placement.test.ts`; `design.test.ts`.

#### R-124 The guard for repairs outside `maintenance()` lists the repairs by name and misses one (R-51's rest)
- **Status:** done, 2026-10-16: `repair-outside-maintenance` matches every repair its modules export, read from `packages/core/src/repairs/` and `cycles.ts` when the check loads (`REPAIRS` in `signatures.ts`), so `repairStatuses` is guarded and so is a repair added later, whatever its context is named (`d.core`, `t.ctx`); a `repair…` helper elsewhere (`repairNote`) isn't one. Catch and let-through cases in `arch.test.ts`. (A shape match, `repair…(ctx`, was tried first and missed `repairStatuses(d.core)`.)
- **Severity:** minor (the guard's own blind spot).
- **Before Phase 4:** no (do it before Phase 4 adds a repair).
- **Evidence:** `repair-outside-maintenance` (`scripts/arch/signatures.ts:201`) matches five names; `repairStatuses` (`packages/core/src/repairs/statuses.ts`, ADR 113) isn't among them, so a call outside `maintenance()` passes.
- **Canonical:** the pattern matches any exported repair (`repair[A-Z]\w*\(`, the module folder `packages/core/src/repairs/**`), so a new repair is guarded from its first line.
- **Migration:** widen; run on the old code, on a call of `repairStatuses` outside `maintenance()` (caught), and on `repairContext`/`repairToast` (let through).
- **Spec/ADR:** none (ADR 087).
- **Tests:** catch and let-through cases in `scripts/arch/arch.test.ts`.

#### R-125 A hidden property keyed like a built-in field can't be told apart from it in a filter (R-06's known limit)
- **Status:** done (2026-10-17): [PROP-22] says the name means the built-in (Q65 (a)); `renamePropertyKey` rewrites no view for such a key, and `viewProblems` doesn't flag a view for naming it; a test holds both (and fails with either reverted).
- **Severity:** minor in reach (only a key that arrived by sync or import, or was made before [DATA-26]), but its rename changes other views' data.
- **Before Phase 4:** no.
- **Evidence:** R-06's Status: "a flagged key equal to a built-in field's name (`title`) can't be told apart from that field in a stored filter; the view reads the built-in." No spec rule, ADR or question says so, and [PROP-12] says a view naming a key the app reserves needs repair. Worse, found in the audit: renaming such a property, the fix [PROP-22] offers, rewrites every view's references to the old key (`renameKeyInViews`, `packages/core/src/operations/properties.ts:83`): filters, sorts, groupings and drop rules on the built-in `title` become the new key, built-in views included, silently.
- **Canonical:** a key that is a built-in field's name means the built-in in every view, [PROP-22] says so, and renaming the property rewrites no view (Q65, the owner's choice).
- **Migration:** a spec line, and a test of the choice.
- **Spec/ADR:** [PROP-22] or [PROP-12].
- **Tests:** `properties.test.ts` [PROP-22]: renaming a flagged `title` property leaves a view sorted and filtered by `title` as it was (for (a)).

---

## 3. Open questions for the owner

All are answered (the owner, 2026-10-16, in conversation): each is worked out in [2026-10-16-decisions.md](2026-10-16-decisions.md), with its options, recommendation and the owner’s decision (the recommendation for all but Q63, where the owner chose to correct the comment).

36. **Save and concurrent edits (R-110).** When another device changed a field while an editor was open, does Save write only what you changed, ask first, or write the whole editor?
37. **Property commands by id (R-113).** Should every command that acts on one property definition take its id instead of its key?
38. **The agent's list changes (R-114).** How does the agent add or remove a tag or an option, and should `create_task` refuse a field it doesn't know?
39. **ADR 035 in Phase 4 (R-115).** All of it, or only the synced home time zone and the agent's "today"?
40. **The relay URL (R-117).** Part of the build, or of the account?
41. **The agent spec's wording (R-96).** What [AGENT-06] covers, whether `run_view` takes an id or a name, and what `read_only_sql` is.
42. **A synced setting a device can't use (R-111).** Read the default and leave the row, or also rewrite it, or also show a notice?
43. **A drop that completes a parent (R-95).** Ask as `X` does, complete the branch, or complete only the dropped task?
44. **An unreadable order key (R-116).** Refuse it on import only, or also repair it?
45. **A view sort this version can't read (R-72).** Manual and "needs repair", or manual silently?
46. **Who signs a task write (R-85).** Should `Tx` sign task writes itself?
47. **Option colours (R-66).** Is the set of colours a synced-data rule core checks?
48. **Filter's value-level API (R-57).** May filter grow a value-level reader and writer for the Builder?
49. **Opening a screen (R-77).** Does every screen in the list's place end everything that belongs to the list?
50. **Right-click on a sidebar view (R-80).** Does it open the view exactly as a click does?
51. **"Pin as view" and same-named groups.** Keep the name check as a hint and accept duplicates, or make it a core rule with a merge repair?
52. **The yes/no type's name (R-62).** "Yes / no" everywhere, or "Checkbox"?
53. **"Empty trash" (R-81).** Is it a destroying command?
54. **Visually hidden (R-65).** Reka's component, or a class?
55. **The two drifted looks (R-64).** Which corner for a dialog, which padding for the Help pane's ×?
56. **A toast and an open modal (R-83).** Below the modal, or above as now?
57. **`MCP_SERVER_NAME` and `AGENT_SYSTEM_USER` under ADR 117.** Exempt in `knip.jsonc`, move to the agent later, or delete?
58. **Test helpers as product code (R-99).** For the spec rule and the review gate: test code, product code, or the seed product and `testing.ts` test?
59. **jscpd on unit tests (R-100).** Include them, as ADR 046 says, or amend the ADR?
60. **The four `testCore()` files (R-104).** List them, switch them, or derive the list?
61. **Which npm scripts may run beside a full run (R-97)?**
62. **A failure only `test:evolu` or `test:perf` can find.** Keep it a failed step, run Evolu in `verify:fast`, or count it as an escape of its own kind?
63. **The perf budget off Apple Silicon.** Print the numbers, or correct the comment?
64. **`docs:check` and back-links (R-89).** Should it refuse a missing ADR back-link and a dead path in the owner map?

From the audit of the 2026-10-01 review (asked and answered 2026-10-16, the recommendation each time):

65. **A hidden property keyed like a built-in (R-125).** While a flagged property is keyed `title`, does `title` in a view mean the built-in (and renaming the property rewrites no view), or does every view naming `title` need repair until it is renamed?
66. **An update of a row that doesn't exist (R-120).** Should `Tx.update` refuse it, or is the operations' read first the only check?
67. **The eleven floating promises (R-121).** Remove them now, or keep the 2026-10-02 rule (removed as their code is touched)?

---

## 4. Suggested order of work

Findings marked **★** should be done, or decided, before Phase 4 starts.

**Already scheduled next: ADR 117** (accepted 2026-10-15, not built): knip's `includeEntryExports` for `packages/filter`, `packages/core` and `packages/storage`, one package per unit. Do it first. It trims the barrels these findings add to, so their new exports land under the guard and are counted from zero. Findings that touch the same files:
- filter's barrel and `packages/filter/src/fields.ts`: R-57 (value-level reader and writer), R-59 (column-name functions), R-62 (`typeLabel`), R-66 (`OPTION_COLORS`), R-71 (`quoteLiteral`), R-89 (`isValidPropertyKey`, which ADR 117's filter unit will report and delete);
- core's barrel and `packages/core/src/testing.ts`: R-60 (`ordinal`), R-61, R-58 (table catalogue), R-111 (`settingProblem` moves to `settings.ts`), R-102 and R-103 (`testing.ts` gains and loses exports), R-89 (`TODAY`), and Q57 (`app-info.ts`'s two names);
- storage's barrel: R-118 (`openEvolu`), R-84 (`isDeleted` in `StorageColumns`).

**Step 0: decisions first (no code).** Answer the questions that block design: Q36–Q41 (Phase 4), then Q42–Q46 and Q48. Each that changes behaviour gets an ADR first, per the owner's rule (see "ADRs to write" in the decisions file).

**Step 1: present bugs, small and independent.**
- ★ **R-93** raw status in `updateTaskTx` (one line).
- ★ **R-79** step 1: the detail pane's property field pins its task.
- **R-57** the Builder (needs Q48 for the API; the Inbox bug is visible today).
- **R-98** git rename paths in the gates (closes a hole in the review gate).

**Step 2: test foundations for Phase 4.**
- ★ **R-102** one owner for "written elsewhere", then **R-103** cores and clocks, **R-104** (Q60), **R-105**.
- ★ **R-109** the missing two-replica tests, on R-102's helper.
- **R-99** (Q58), **R-97** (Q61), **R-100** (Q59, after R-102 and R-103), **R-101**, **R-90**, **R-92**, **R-91**, **R-122**, **R-124**.

**Step 3: sync correctness in core and the app.**
- ★ **R-111** checked setting readers (Q42), before R-115 adds a setting.
- ★ **R-112** a current schema for commands.
- ★ **R-113** property commands by id (Q37), with R-61's lookups. R-78's `property.create` change touches the same file; do them together.
- ★ **R-110** edits send what changed (Q36), after **R-68** (the draft mappings move into `view-editor.ts`, where `changedFields` goes) and with **R-70** (the row editor's title).
- ★ **R-78** queue the store's surface, with **R-77** (Q49) and **R-80** (Q50), which change the same entry points.
- ★ **R-79** steps 2–3: one `useDraft`.
- ★ **R-118** one `openEvolu`, before the sync setup.
- **R-116** order keys (Q44), **R-72** sort reader (Q45).
- ★ **R-120** `Tx.update` on a missing row (Q66), before the agent's write tools.

**Step 4: the agent's spec (spec-first for Phase 4).**
- ★ **R-115** home time zone (Q39), after R-111.
- ★ **R-114** and ★ **R-96** together in `agent-api.md` (Q38, Q41).
- ★ **R-117** relay and CSP (Q40).

**Step 5: core consolidation.**
- **R-58** table catalogue, then **R-85** `Tx` signs (Q46, uses R-58's list) and **R-84** lifecycle writes.
- **R-95** drop that completes (Q43) with **R-56** (both rewrite `applyChangesTx`); **R-71**'s identifier goes with R-56.
- **R-73** inheritance on moves; **R-59** `__from`; **R-60**; **R-94**; **R-87**; **R-119** (built-in lists), **R-125** (Q65).

**Step 6: UI consolidation.**
- **R-64** shared looks (Q55), **R-65** (Q54), **R-83** (Q56), **R-66** (Q47), **R-62** (Q52), **R-63**, **R-67**, **R-81** (Q53), **R-82**, **R-76**, **R-69**, **R-74**, **R-75**, **R-86**, **R-88**.
- **R-106**, **R-107**, **R-108**, **R-123**, **R-121** (Q67).

**Any time:** **R-89** docs drift as one commit (★ for its ADR 084 and [FILT-12] items, which Phase 4 reads first).

### Dependencies at a glance
| Finding | Depends on |
|---|---|
| R-110 | Q36, R-68; with R-70 |
| R-113 | Q37; with R-61 and R-78's `property.create` |
| R-114, R-96 | Q38, Q41 |
| R-115 | Q39, R-111 |
| R-117 | Q40 |
| R-111 | Q42 |
| R-95 | Q43; with R-56 |
| R-116 | Q44 |
| R-72 | Q45 |
| R-85 | Q46, R-58 |
| R-57 | Q48 |
| R-77, R-78 | Q49; with R-80 (Q50) |
| R-79 steps 2–3 | R-79 step 1 |
| R-103, R-109 | R-102 |
| R-100 | Q59, R-102, R-103 |
| R-104 | Q60 |
| R-120, R-121, R-125 | Q66, Q67, Q65 |
| R-99 | Q58 |
| R-97 | Q61 |
| R-71 (identifier) | R-56 |
| R-64, R-65, R-83, R-66, R-62, R-81 | Q55, Q54, Q56, Q47, Q52, Q53 |
| R-57, R-59, R-60, R-62, R-66, R-71, R-58, R-61, R-102, R-103, R-111, R-118 | ADR 117 (same barrels; do it first) |

---

## Appendix: reviewer ids → R ids

| Reviewer id | R id | | Reviewer id | R id |
|---|---|---|---|---|
| C-1 | R-56 | | U-1 | R-57 |
| C-2 | R-111 | | U-2 | R-64 |
| C-3 | R-72 | | U-3 | R-65 |
| C-4 | R-73 | | U-4 | R-62 |
| C-5 | R-93 | | U-5 | R-63 |
| C-6 | R-84 | | U-6 | R-79 |
| C-7 | R-85 | | U-7 | R-70 |
| C-8 | R-58 | | U-8 | R-66 |
| C-9 | R-71 | | U-9 | R-81 |
| C-10 | R-59 | | U-10 | R-82 |
| C-11 | R-104 | | U-11 | R-67 |
| C-12 | R-118 | | U-12 | R-76 |
| C-13 | R-60 | | U-13 | R-88 (code), R-89 (owner-map rows) |
| C-14 | R-89 | | U-14 | R-83 |
| C-15 | R-61 (property lookups: R-113) | | T-1 | R-102 |
| C-16 | R-94 | | T-2 | R-103 |
| C-17 | R-110 (suspicion) | | T-3 | R-98 |
| C-18 | R-87 | | T-4 | R-97 |
| A-1 | R-77 | | T-5 | R-99 |
| A-2 | R-78 | | T-6 | R-104 |
| A-3 | R-112 | | T-7 | R-100 |
| A-4 | R-113 | | T-8 | R-92 |
| A-5 | R-79 | | T-9 | R-90 |
| A-6 | R-80 | | T-10 | R-91 |
| A-7 | R-59 | | T-11 | R-106 |
| A-8 | R-68 | | T-12 | R-107 |
| A-9 | R-69 | | T-13 | R-89 |
| A-10 | R-74 | | T-14 | R-101 |
| A-11 | R-75 | | T-15 | R-108 |
| A-12 | R-86 | | S-1 | R-110 |
| A-13 | R-105 | | S-2 | R-114 |
| | | | S-3 | R-115 |
| | | | S-4 | R-95 |
| | | | S-5 | R-113 |
| | | | S-6 | R-116 |
| | | | S-7 | R-109 |
| | | | S-8 | R-117 |
| | | | S-9 | R-89 |
| | | | S-10 | R-96 |

Questions: reviewer 1's 1–4 → Q42, Q45, Q57, Q46; reviewer 2's 1–4 → Q49, Q50, Q37, Q51; reviewer 3's 1–7 → Q52, Q53, Q54, Q47, Q55, Q56, Q48; reviewer 4's 1–6 → Q58, Q59, Q60, Q61, Q62, Q63; reviewer 5's Q-1–Q-8 → Q36, Q38, Q39, Q43, Q44, Q40, Q41, Q64.
