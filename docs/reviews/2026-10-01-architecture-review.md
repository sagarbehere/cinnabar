# Architecture review, 2026-10-01 (before Phase 4)

This review follows [prompt.md](prompt.md). It covers the code at 62594e7.

**Audited 2026-10-16** (at 24b0de5, read-only, one fresh-context agent per group of findings, and one for the 17 `review-deferred:` lines in `git log` that point at an R-nn): every finding's Migration and Tests lines and every "left" in its Status were checked against the code. 32 are done; 18 are in part, each Status line saying what is left and which finding of [the 2026-10-16 report](2026-10-16-architecture-review.md) carries it (R-119 to R-125 are new, the rest were already there), since ADR 065 counts only the newest report. Five of the 17 deferred lines had not been done when their finding closed (R-20's guard, R-30's tests, R-32's token, R-40's `dispose`, and a note under R-30).

**How it was done.** Five reviewers worked in parallel, all read-only:
1. `core`, `filter` and `storage`;
2. `apps/app` and `store.ts`;
3. `packages/ui`;
4. tests and `scripts/`;
5. spec and ADR agreement, and Phase 4 readiness.

Their findings were merged and de-duplicated. The headline evidence was checked again by hand:
- the raw-SQL string test;
- the queue code;
- the change signal;
- seeding and retiring built-in views;
- restore and purge columns;
- undo of a creation and the Trash;
- the `mac-studio` device;
- the chooser's handling of unmapped lines (against the recorded map);
- the vitest include;
- the spec-check `codeChanged` rule.

Three probes were run in a scratch directory with tsx: R-05, R-06, and the `all tasks` check in R-33. A few items could not be confirmed and are marked **suspicion**. Line numbers refer to 62594e7.

Severity: **structural** = will spread or block Phase 4; **debt**; **minor**.

---

## 1. Summary: the most important structural problems

1. **The same domain ideas are written many times over.** Each has five to ten copies across `filter`, `core`, `ui/logic`, `store.ts` and components:
   - which built-in fields exist, what they are called, and which inherit (R-01);
   - how a property value is read from typed text and shown as text (R-02);
   - how dates and "today" are worked out (R-04).

   ADR 035 (times and zones), the Phase 4 agent and the Phase 5 phone each have to change every copy. Each needs one catalogue or codec, in `filter` or `core`.

2. **Domain logic lives in the app and the UI, not in core.**
   - `store.ts` is 1835 lines and has no unit tests. It holds copies of core queries, the drop-target check, the new-task plan, sidebar counts and order, and placement (R-15, R-30).
   - `ui/logic` holds the [CMD-44] edit merge and `__own` decoding, although its own index says "no business rules" (R-16).
   - Commands take their target from the UI selection, so the Phase 4 agent would have to fake a selection or skip rules such as [VIEW-13] and [DROP-07] (R-20).

3. **The write queue is fragile** (R-21). Six code paths each chain onto one shared promise.
   - One rejection stops every later key press for the rest of the session. Rejections can happen today in `runKey`, outside `runNow`'s try.
   - A command that waits on the queue deadlocks. This has happened once.
   - An Evolu write that never reports completion would hang the queue for good (**suspicion**).

   Sync adds more writers, so this must be one serial executor before Phase 4.

4. **Refresh and change detection** (R-23, R-46).
   - There are four refresh mechanisms, and every command refreshes twice.
   - The refresh itself writes data (retiring built-ins, repairing cycles).
   - "Did anything change?" is `max(updatedAt)` plus a task count, compared as values. Evolu stamps a synced change with the original writer's time, so an offline edit that arrives late changes neither number and never refreshes the screen. `sidebar_group` isn't watched at all.

5. **Several writes break as soon as a second device exists:**
   - Built-in views are seeded on every start, so a freshly restored device overwrites the user's edits and deletions of them (R-45).
   - An older app version demotes a newer one's built-ins (R-45).
   - Restore and purge write different columns, so a concurrent pair leaves a task that is visible and purged at the same time (R-48).
   - Order keys collide when two devices append offline (R-49).
   - JSON maps and arrays are read and written back whole, so one of two concurrent changes is lost (R-50).
   - Undo writes old values back blindly (R-52).
   - Every install calls itself `mac-studio` (R-53).

6. **Rules are enforced only by the writer.**
   - Unique property keys, value types, tag syntax and cycle repair are checked when a command writes. Sync and import bypass all of them (R-51).
   - Cycle repair falls back to "top level" in the real app, because the Evolu adapter has no column history (R-47).

7. **Sync behaviour is tested against a stand-in, not Evolu** (R-40). Every core test runs on the SQLite adapter, whose merge rules differ from Evolu's. Phase 4 needs a shared adapter contract suite and a two-replica Evolu harness first.

8. **The test chooser has holes** (R-38).
   - A change inside a multi-line SQL template literal (all of `tasks_v`, most core queries) selects no E2E tests.
   - App code under `tests/perf/` is silently skipped.
   - A core change that alters story output doesn't trigger visual tests.
   - The coverage map is also written from failing runs.

9. **The "spec before code" rule isn't enforced where most behaviour now lives** (R-36). spec-check counts only `packages/**` as code, so `store.ts` and `App.vue` changes never trigger it. Its strict mode runs only on CI, and CI runs only when started by hand.

10. **Each everyday UI job has several ways of doing it.** There are:
    - six keyboard mechanisms (R-25);
    - three context-menu and three confirmation patterns (R-26);
    - four list cursors (R-27);
    - five error-handling patterns (R-24).

    Each new screen copies whichever is nearest.

---

## 2. Findings

### Category 1: duplicate sources of truth

#### R-01 The built-in field catalogue (names, labels, inheritable, flags, dates) is defined about ten times
- **Severity:** structural (ADR 035 adds a time, a zone and an instant for each date field).
- **Evidence: field lists**
  - `packages/filter/src/fields.ts:34`: `BUILTIN_FIELDS` (names, aliases, types, settable; no labels).
  - `packages/filter/src/fields.ts:120`: inheritable fields again, inside `tasksViewColumns`.
  - `packages/storage/src/adapter.ts:15`: `INHERITABLE_FIELDS`.
  - `packages/storage/src/tasks-view.ts:23`: `BOOLEAN_FIELDS`.
  - `packages/core/src/settings.ts:30`: `DEFAULT_INHERITED`.
  - `packages/core/src/tasks.ts:13`: `TASK_FIELDS`; `:264` hard-codes `f === 'inbox' || f === 'someday'`.
  - `packages/filter/src/evaluate.ts:35` and `packages/filter/src/format.ts:50`: inbox/someday special cases.
  - `packages/core/src/views.ts:339`, `:439`; `packages/core/src/query.ts:197`; `packages/core/src/display.ts:30`: `'do_date'|'due_date'|'deadline'` unions.
  - `packages/core/src/quick-entry.ts:21-28`: `BUILTINS` with labels, looked up by index at `:234`, `:239`.
  - `apps/app/src/store.ts:190-192`, `:925`, `:1757`, `:1810`: date-field literals and the inherited list.
- **Evidence: label maps that disagree** ("Do date" / "do date" / "Do", "Due date" / "Due")
  - `packages/ui/src/logic/editor.ts:47-52`. Custom properties are labelled by **key** at `:51`, while `ViewEditor.vue:133` and `:187` use the **name**, against [UI-21].
  - `packages/ui/src/logic/format.ts:124`, `:128` (`FIELD_LABEL`).
  - `packages/ui/src/logic/quick-entry.ts:25-27`, `:146`.
  - `packages/ui/src/components/PropertySettings.vue:29-34`: `BUILTIN`, which also repeats `DEFAULT_INHERITED`.
  - `packages/ui/src/components/ViewEditor.vue:132`, `:135-141`, `:177-180`, `:185-188`.
  - `packages/ui/src/components/DetailPane.vue:96-114`.
  - `apps/app/src/store.ts:991`, `:1784`.
  - `scripts/docs-gen/filter-grammar.ts:47`: a prose copy of the aliases.
- **Canonical:** extend `filter`'s `BUILTIN_FIELDS` with `kind` (date/flag/text/…), `inheritable`, `defaultInherited`, `label` and `shortLabel`.
  - `filter` is the lowest layer and already owns the field list.
  - Core adds `fieldsFor(schema)`, which merges in custom properties (labelled by name).
  - Storage keeps no field list. `tasksViewSql` gets descriptors for the built-in fields from its caller, as it already does for properties (see R-17).
- **Migration:**
  1. Add the attributes.
  2. Derive every list above from the catalogue.
  3. Delete `INHERITABLE_FIELDS`, `BOOLEAN_FIELDS`, `BUILTIN`, `FIELD_LABEL` and the other copies.
  4. Generate the docs-gen alias text from the catalogue.
- **Spec/ADR:** none. "Due" and "Due date" is an open question (Q12).
- **Tests:**
  - every inheritable field in the catalogue gets `__own`/`__from` columns in `tasks_v`;
  - `DEFAULT_INHERITED` keys equal the inheritable set;
  - a grep test: no string label maps in `packages/ui`;
  - [UI-21]: rule fields show property names.
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-11, in two parts (the owner split R-01). Part (b), ADR 068: the catalogue's `label`, `shortLabel` and `word`; `propertyField` (also replacing ui's `fieldInfo` and the generators' copy); every label map gone (`ViewEditor`, `editor.ts`, `PropertySettings`, `DetailPane`, `BulkPane` via `paneText`, the store's picker title and bulk labels, core's toast `FIELD_LABEL`, quick entry's `BUILTINS` names and its positional lookups, the summary and tints, command titles); the docs-gen aliases generated; signature `builtin-field-list` at zero; `TASK_FIELDS`'s unused array gone. Part (a): `BUILTIN_FIELDS` carries `inherit: { byDefault }`, and `DATE_FIELDS`/`DateField`, `FLAG_FIELDS`/`FlagField`, `INHERITABLE_FIELDS` and their predicates are derived from it; core's `INHERITABLE_FIELDS`, `BOOLEAN_FIELDS` and the literal `DEFAULT_INHERITED` are gone, as are the `inbox`/`someday` and do/due/deadline literals in filter (`evaluate.ts`, `format.ts`, `raw.ts`), core (`tasks.ts`, `views.ts`, `quick-entry.ts`, `display.ts`, `query.ts`, `registry.ts`, `defaults.ts`), the store and ui (`BulkPane`, `DetailPane`, `logic/quick-entry.ts`). Tests: [PROP-17] in `settings.test.ts`, [DATA-31] in `tasks-view.test.ts`. Left for (b): labels (`label`, `shortLabel`, `fieldsFor`), the lists that carry them (`ViewEditor`'s sortable fields, `DetailPane`'s flag rows, quick entry's `BUILTINS`), the docs-gen aliases, and a signature against literal field lists (added once those are gone, so it starts at zero). Unchanged on purpose: `validatePatch`'s `switch` over task columns (a type switch, not a list), the grammar's `inbox`/`someday` words (the text syntax itself), `TASK_FIELDS` (the patchable columns, another concept; R-20 revisits it). **Audited 2026-10-16:** left: four hand-written lists of built-in names the catalogue should give: quick entry's `BUILTINS` with its kinds (`packages/core/src/quick-entry.ts:23-26`), the editor's `NOT_FILTERED` and `SORTED` (`packages/ui/src/logic/editor.ts:24-25`), `ruleFields`' literal `parent_id` and `do_time` (`packages/core/src/drop-rules.ts:32`), and `TASK_FIELDS` (`packages/core/src/tasks.ts:16`), kept "for R-20", which closed without it; the signature `builtin-field-list` misses a list written as tuples. Carried by **R-119** (2026-10-16 report); ui quick entry's `'Tags'` by R-67. Done: the derived lists, `DEFAULT_INHERITED`, signature `builtin-field-list`; tests `settings.test.ts` [PROP-17], `tasks-view.test.ts` [DATA-31], `editor.test.ts` [UI-21].

#### R-02 A property value is turned into text, and read back from text, in six or more places that disagree
- **Severity:** structural.
- **Evidence: reading typed text**
  - `packages/core/src/properties.ts:156-181` `valueFromText`: booleans accept yes/no/true/false.
  - `packages/core/src/quick-entry.ts:97` (its own `YES` map), `:116-168` (`readValue`), `:148` (select labels with spaces collapsed), `:153` (numbers).
  - `packages/ui/src/logic/editor.ts:82-121` `ruleFromRow`:
    - booleans only true/false (`:114-115`);
    - a date regex that accepts `2026-02-31` (`:97`);
    - its own relative-date text (`:66`, `:93-95`);
    - status hard-coded `['open','done']` (`:100`);
    - tags only lower-cased, not normalised (`:117`).
  - `packages/ui/src/components/PropertyEditor.vue:41-52` `commit()`: `Number(draft)`, with no NaN check.
  - `apps/app/src/store.ts:1088-1103`: the property picker, `Number(arg)` with no finiteness check.
  - `packages/filter/src/parse.ts:113-156` `resolveLiteral`: options match exactly first, then ignoring case (`:145-146`).
- **Evidence: showing values as text**
  - `packages/core/src/properties.ts:141` `formatMinutes`, `:144-153` `valueToText` (boolean shows "true").
  - `packages/ui/src/logic/format.ts:30-35` `formatDuration` (the same output as `formatMinutes`), `:103-118` `propertyText` (boolean shows the property key).
  - `packages/ui/src/logic/quick-entry.ts:34`, `:159`: boolean shows "yes"/"no".
  - `packages/ui/src/logic/editor.ts:76`: duration shows `90m`, against [UI-13].
  - `packages/filter/src/format.ts:107-111`: produces `1h30m`.
  - Probe: `parseFilter('estimate < 1h 30m')` fails, so the filter can't read the duration the app shows. `parseDuration` (`packages/core/src/dates.ts:9-12`) accepts both forms. The grammar's own duration rule is at `packages/filter/src/grammar.peggy:77-79`.
  - The error text is duplicated: `PropertyEditor.vue:76` and `editor.ts:112`.
- **Canonical:**
  - **Values:** one codec in core, `parseValue(def, text, {today, allowRelative})` and `formatValue(def, value, {style: 'chip' | 'edit' | 'summary'})`, grown from `valueFromText`/`valueToText`.
  - **Durations:** `parseDuration`/`formatDuration` move to `filter`, which needs no dependencies, so the grammar, core and ui share them.
  - **Select options:** `findOption(options, label)` in `filter`, shared by the filter parser and core.
  - Core must own the codec, because the Phase 4 agent and Phase 5 phone need the same conversions.
- **Migration:**
  1. Generalise the core functions.
  2. Make quick entry's `readValue`, `ruleFromRow`, `PropertyEditor`, the store picker, `propertyText` and `formatDuration` call them.
  3. Delete `formatMinutes` and the `editor.ts:76` branch.
- **Spec/ADR:** widen [PROP-20] ("typed the same way everywhere") from durations to every type. How booleans read and whether filters accept `1h 30m` are open questions (Q1, Q2).
- **Tests:**
  - for each type, `parse(format(v)) === v`;
  - a table test that each entry point gives the same result for the same text;
  - [UI-13]: the rule editor shows `1h 30m`.
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-11 (ADR 071 units 1, 3 and 4). Unit 1, durations: `parseDuration`/`formatDuration` in `packages/filter/src/durations.ts`; the grammar recognises the short shapes and takes the minutes from it ([FILT-20]); filters accept `1h 30m` and write it; core's `formatMinutes`, ui's `formatDuration`, filter's own writer and the rule editor's `90m` are gone. Then (unit 3, Q1): yes/no read and written one way (`parseYesNo`/`formatYesNo`), shown yes/no, the chip by name, the picker Yes/No/Clear, `valueFromText` for the picker's free text. Then (unit 4): `parseValue`/`formatValue` in `packages/core/src/values.ts`, replacing `valueFromText`/`valueToText` and ui's `propertyText`; `findOption` in filter for the parser, core and quick entry; the pane's editor (no unchecked `Number()`), the rule editor (`isIsoDate`, so 2026-02-31 is refused; `STATUS_VALUES`) and quick entry read through it. Tests: `values.test.ts` (every type round-trips), `literals.test.ts` (`findOption`), and an entry-point table in `editor.test.ts`. **Done.** **Audited 2026-10-16:** left: the value errors are worded in four places (`PropertyEditor.vue`, `packages/ui/src/logic/fields.ts`, `editor.ts`'s `RULE_ERRORS`, `apps/app/src/state/pickers.ts`), carried by **R-63**. Done: `durations.ts`, `values.ts`; tests `values.test.ts` (round trip), `editor.test.ts` (entry points, [UI-13]).

#### R-03 Value validation and tag syntax are each implemented in both filter and core
- **Severity:** debt.
- **Evidence: validation**
  - `packages/core/src/tasks.ts:199-231` `encodePropertyValue` and `packages/filter/src/validate.ts:80-112` `elementProblem` do the same job.
  - `TIME_RE` appears at `packages/core/src/tasks.ts:33` and again at `packages/filter/src/validate.ts:94`.
  - The status check is at `packages/core/src/tasks.ts:46` and `validate.ts:98`.
  - The date check is at `packages/core/src/tasks.ts:52`.
- **Evidence: tags**
  - Two exported `normalizeTag`s behave differently:
    - `packages/core/src/tasks.ts:68-72` strips `^#+` and throws when empty;
    - `packages/filter/src/parse.ts:93` strips one `#` and never throws.
  - Tags are also normalised by hand at:
    - `packages/core/src/tags.ts:10-12`;
    - `packages/core/src/quick-entry.ts:135`, `:192`;
    - `packages/ui/src/logic/editor.ts:88`, `:117`.
  - The allowed characters are written four times:
    - `packages/core/src/tasks.ts:75` `NOT_IN_TAG` (its comment at `:74` says the rule *is* the filter syntax);
    - `packages/filter/src/grammar.peggy:112-113`;
    - `packages/filter/src/format.ts:43`;
    - `packages/filter/src/validate.ts:99-103`.
- **Canonical:** `filter` owns literal and tag syntax, because [DATA-38] defines tags by the filter language. It exports `literalProblem(type, value, options)`, `TAG_CHARS`, `tagProblem` and `normalizeTag`. Core wraps them to throw `CoreError` (rename its function to `normalizeTagOrThrow`).
- **Migration:**
  1. Export the functions from filter.
  2. Make core's validators, `splitTags` and quick entry call them.
  3. Keep the grammar's `TagChar`, with a test that it agrees.
- **Spec/ADR:** none.
- **Tests:** [DATA-38] property test: `tagProblem(t) === null` ⇔ `parseFilter('#'+t)` parses ⇔ formatting gives `#t`. A shared table of accepted and rejected values per type.
- **Status:** done, 2026-10-11 (ADR 071 unit 2): `packages/filter/src/literals.ts` holds `literalProblem` (one table of checks and of what each type needs), `tagProblem`, `normalizeTag` (strips every leading `#`), `isTagWord`, `isTimeOfDay`; core's `encodePropertyValue`, `normalizeTag` (now `normalizeTagOrThrow`), `tagProblem`, `TIME_RE` and filter's `elementProblem` and own `normalizeTag`/`TAG_RE` use them; the hand normalisations in `tags.ts`, quick entry and the rule editor too. Tests: `literals.test.ts` ([DATA-38] property test against the grammar, a [FILT-17] table). One wording for each type now ("Estimate needs a duration such as 45m or 1h 30m", "priority needs one of its options"). **Audited 2026-10-16:** done: `literals.ts` owns every literal and tag check; no `TIME_RE`/`TAG_RE` copy; tests `literals.test.ts` ([DATA-38] against the grammar, [FILT-17]).

#### R-04 "Today", local dates, weekdays and date formats are computed in many places, and one bypasses the clock
- **Severity:** structural (ADR 035's home timezone; the agent runs on a UTC server).
- **Evidence:**
  - **Local ISO date, four algorithms:**
    - `packages/core/src/context.ts:12-18` (`localIsoDate`, `systemClock`);
    - `packages/core/src/dates.ts:14-15`;
    - `packages/ui/src/logic/format.ts:151-158`;
    - `packages/ui/src/components/TaskList.vue:269` `localToday()`. This last one reads `Date.now()` and is used when `quick` is null (`:394`, `:418`), so `?today=` and the injected `Clock` don't apply. `TaskRow.vue:145` falls back to `''` instead.
  - **Weekday, four ways:**
    - `packages/filter/src/dates.ts:38` `weekday`;
    - `packages/ui/src/logic/format.ts:7-11`;
    - `packages/ui/src/logic/quick-entry.ts:105`, `:112` (Sunday first);
    - `packages/ui/src/components/DatePicker.vue:49`.

    `packages/ui/src/components/SettingsScreen.vue:18` has its own `DAYS`.
  - **Formatters:**
    - `apps/app/src/store.ts:424-427` formats the header with `toLocaleDateString('en-GB')`, next to ui's `formatDayDate`.
    - `DatePicker.vue:72` hard-codes `locale="en-GB"`.
    - `store.ts:1803` fakes a short date with `formatDayDate(...).replace(/^\w+ /,'')`, because `format.ts:21` doesn't export one.
    - "N ago" is inline at `store.ts:1798-1801`.
    - "Today" is shown in `DetailPane.vue:60` but not in the bulk pane (`store.ts:1777`).
  - **ISO-date regexes instead of `isIsoDate`:**
    - `packages/core/src/dates.ts:38` (accepts `2026-02-31`);
    - `packages/ui/src/logic/rows.ts:80`;
    - `packages/ui/src/logic/editor.ts:97`;
    - `packages/ui/src/logic/format.ts:145`;
    - `packages/ui/src/components/PickerDialog.vue:67`;
    - `apps/app/src/store.ts:1396`.
  - **Host timezone:** `packages/filter/src/dates.ts:84-88` `localDayStartInstant` uses the host's zone, while `today` comes from the caller's `Clock`. On a UTC server with a home zone, `created`/`completed` day boundaries and `today` disagree.
  - **Week start:**
    - Defaults to Monday in eight places: `packages/core/src/context.ts:30`, `:42`, `:50`; `packages/filter/src/dates.ts:10`, `:40`, `:41`, `:51`, `:66`; `store.ts:140`.
    - `CoreOptions.weekStart` is never passed.
    - "Next week" is hard-coded to `next monday` at `store.ts:954` and `packages/ui/src/logic/quick-entry.ts:119`, while the filter's `next_week` follows the setting ([FILT-02]).
  - **Snapshots:** `state.today` (`store.ts:281`) and `schema.compile.today` (`packages/core/src/query.ts:80`) are separate copies, both taken at refresh. Today never advances without a data change, which ADR 035 item 5 requires for Phase 4.
  - **Clocks:** `apps/app/src/dev.ts:6-10` `devClock` takes `today` from the URL but `now()` from the wall clock, so E2E `created_at` is later than "today". `packages/core/src/testing.ts:10-13` `testClock` aligns them.
- **Canonical:**
  - `Clock` (core) is the only source of now, today, timezone and the start of a day.
  - `filter`'s `TimeContext` gains `dayStart(date)`, supplied by the clock, so filter never reads the host zone.
  - There is one `localIsoDate(instant, clock)`, one `weekday`, one `DEFAULT_WEEK_START`, and one UI date-format module built only on filter helpers (no `toLocaleDateString`). `isIsoDate` is used everywhere.
  - A clock tick drives `today`.
  - One `fixedClock(today)` serves dev, unit, integration and perf.
- **Migration:**
  1. Add `dayStart` and `timeZone` to `Clock` and `TimeContext`, and thread them through `dateBounds`.
  2. Delete the helper copies.
  3. Pass today to `TaskList` from the store, always, and delete `localToday`.
  4. Drop `CoreOptions.weekStart`.
- **Spec/ADR:** this is the implementation of ADR 035 decisions 3, 5 and 9. "Next week" is an open question (Q3).
- **Tests:**
  - the filter compile/evaluate agreement tests under `TZ=Asia/Kolkata`, `UTC` and `America/Los_Angeles`, with a clock zone different from the host's;
  - `today` rolls over with a fake clock;
  - an E2E test with `?today=` that checks the entry-row summary date;
  - a lint rule against `Date.now`/`new Date()` in `packages/ui/src` and in core outside `context.ts`.
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-11 (ADR 072, ADR 073 units a–d): one `Clock` with a time zone and day start (`packages/core/src/clock.ts`), `?today=` moves now too, the date tests under three zones, one weekday, week-start default and `isIsoDate`, one module showing dates (`packages/ui/src/logic/format.ts`), today advancing on its own (`createTodayTick`). Status line added 2026-10-11 (it was missing). **Audited 2026-10-16:** left: one frozen clock for every test (`fixedClock` and `testClock`, and clocks made by hand in tests), carried by **R-103**; ui's own short weekday names (`packages/ui/src/logic/format.ts:5`), carried by **R-67**. Done: `clock.ts`, `DEFAULT_WEEK_START` read only by `weekStart(ctx)` (the `weekStart = 1` parameters of review F1 of `0c497b6` are gone); signatures `clock-now`, `clock-new-date`, `iso-date-regex`, `weekday-names`; tests in three zones (`vitest.config.ts`, `clock.test.ts`), `timing.test.ts`.

#### R-05 Raw-SQL detection is a string search over the filter's JSON, and it is wrong
- **Severity:** debt. **This is a confirmed bug.**
- **Evidence:**
  - `JSON.stringify(filter).includes('"sql"')` appears at:
    - `packages/core/src/views.ts:279`, `:314`, `:425`, `:604`;
    - `apps/app/src/store.ts:1273`, `:1402`.
  - A correct AST walk, `containsSql`, exists at `packages/filter/src/invert.ts:46-47` but isn't exported.
  - Probe: a filter `title contains "sql"` (or `#sql`) stringifies to `…"value":"sql"}` and counts as raw SQL. Such a view:
    - is not a drop target;
    - gets no inferred add rules;
    - skips its rule checks.
- **Canonical:** `filter` exports `hasRawSql(filter)` (the promoted `containsSql`).
- **Migration:**
  1. Export it.
  2. Replace the six call sites.
  3. The two in the store go away entirely with R-15.
- **Spec/ADR:** none.
- **Tests:** [DROP-07]: a view `#sql` is a drop target, and `title contains "sql"` infers its add rules.
- **Status:** done, 2026-10-10: `hasRawSql` in `packages/filter/src/ast.ts` (the promoted `containsSql`, used by the inverter too); all six call sites use it, the two in the store included (fixing the class now rather than waiting for R-15; each a one-for-one line). Signature `raw-sql-string-search` at zero. Tests: [INV-17] in `invert.test.ts`, [DROP-07] in `views.test.ts` (a `#sql` view is a drop target, takes drops and fills in new tasks; a real `sql:"1"` view isn't). The review's "`title contains "sql"` infers its add rules" doesn't hold: a title condition can't be inferred, so the test checks instead that such a view's explicit rules are now checked rather than skipped. Left for R-15: "matches unless the filter has raw SQL" is still written four times (`isDropTarget`, `createTaskInViewTx`, the store's `dropTargets` and `ruleCheck`); R-15's view-membership owner takes it (`views.ts` is over its size limit, so a helper there had to wait). **Audited 2026-10-16:** done, the "left for R-15" too: "raw SQL matches nothing" is core's (`drop-rules.ts`, `rowMatches`, `newTaskPlan`); signature `raw-sql-string-search`; tests `views.test.ts` [DROP-07], `operations/tasks.test.ts`.

#### R-06 The `tasks_v` column list exists three times, and a property key can silently shadow a column
- **Severity:** structural (keys are permanent, and ADR 035 adds columns).
- **Evidence:**
  - `packages/storage/src/tasks-view.ts:92-101` is the real list. It includes `deleted_at` and `purged_at`.
  - `packages/filter/src/fields.ts:65-69` `RESERVED_NAMES`:
    - leaves out `deleted_at`, `purged_at` and `open_descendant_count` (added in JS at `packages/core/src/query.ts:157`);
    - includes `is_deleted`, which isn't a column.
  - `packages/filter/src/fields.ts:115-123` `tasksViewColumns` (used for [FILT-18]) also leaves out `deleted_at` and `purged_at`.
  - Probe: `isValidPropertyKey('deleted_at')` is true. A text property `deleted_at` with the value "hello" is invisible, and `deleted_at = hello` matches nothing.
  - [DATA-26] promises "tasks_v columns never collide" and lists `__rank`/`__own`, but not the `__from` the code also reserves.
- **Canonical:** one catalogue of built-in `tasks_v` columns in `filter`, built on R-01's field catalogue. `RESERVED_NAMES` and `tasksViewColumns` are derived from it. Storage can't import filter, so an integration test checks that the projection's real column names equal the catalogue plus the property columns.
- **Migration:**
  1. Add the catalogue.
  2. Derive both sets from it.
  3. Add the test.
  4. Decide what happens to an existing property with such a key (Q4).
- **Spec/ADR:** [DATA-26] should say "any `tasks_v` column" and list `__from`.
- **Tests:** [DATA-26]: a property test that no valid key equals a projection column, plus the integration test.
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-11 (ADR 069, decisions 1–3): `TASKS_V_COLUMNS`, `ROW_FIELDS`, `RESERVED_NAMES` and `keyProblem` in `packages/filter/src/fields.ts` (no `__` anywhere, `now`, the `do_`/`due_`/`deadline_` prefixes); `tasksViewColumns` derived; a def that breaks the rule anyway is `Schema.flagged`, out of `tasks_v`, marked in Settings → Properties ([PROP-22]), its views needing repair with a message naming the key; `allProperties` for uniqueness, rename and Settings. Tests: [DATA-26] in `fields.test.ts`, the projection-vs-catalogue test in `tasks-view.test.ts` (both adapters), [PROP-22] in `properties.test.ts` and `settings.spec.ts`. `viewFields` moved to `packages/core/src/view-fields.ts`, also used by `viewProblems` (no more second list). The owner's data has no key that would be flagged (asked 2026-10-11). Known limit: a flagged key equal to a built-in field's name (`title`) can't be told apart from that field in a stored filter; the view reads the built-in. **Audited 2026-10-16:** left: the known limit above is in no spec rule, ADR or finding, and goes against [PROP-12] (a view naming a key the app reserves needs repair): carried by **R-125**, with a question to the owner (Q65). Done: the rest as written; tests `fields.test.ts` [DATA-26], `tasks-view.test.ts` (projection against the catalogue), `properties.test.ts` [PROP-22].

#### R-07 A property definition has five shapes, joined by hand-written mappings; ui repeats core types
- **Severity:** debt.
- **Evidence:**
  - **The five shapes:**
    - `packages/storage/src/adapter.ts:18-25` `PropertyColumn` (`type: string`);
    - `packages/filter/src/fields.ts:8-21` `FilterProperty`;
    - `packages/core/src/query.ts:10-27` `PropertyDef`;
    - `packages/ui/src/logic/format.ts:65-69` `ChipProperty`;
    - the mappings at `packages/core/src/query.ts:77` and `:116`.
  - **Re-implemented lookup:** `packages/ui/src/logic/editor.ts:59-64` `fieldInfo` re-implements `findField` (`packages/filter/src/fields.ts:86-91`).
  - **Types repeated in ui:**
    - `editor.ts:27-38` `RuleAction`/`StoredRule` repeat `packages/core/src/views.ts:16-21` `DropAction`/`DropRule`;
    - `packages/ui/src/logic/rows.ts:15` and `format.ts:121` write out `GroupBy` inline;
    - `packages/ui/src/logic/tags.ts:6-12` repeats `PickerDialog.vue:12-24` `PickerItem`;
    - `status: string` at `TaskList.vue:17`, `TaskRow.vue:19`, `Checkbox.vue:6` and `DetailPane.vue:16`, instead of `STATUS_VALUES`.
- **Canonical:** `PropertyDef` structurally satisfies `FilterProperty` and `PropertyColumn` and is passed straight through. ui uses `Pick<PropertyDef, …>` and imports core and filter types.
- **Migration:**
  1. Make `PropertyDef extends FilterProperty`.
  2. Delete the mappings, `ChipProperty`, `fieldInfo` and the copied unions.
  3. Move `PickerItem` into `ui/logic`.
- **Spec/ADR:** none.
- **Tests:** type checking.
- **Status:** done, 2026-10-11 (ADR 071 unit 5), except the `status: string` part: `PropertyDef extends FilterProperty` and goes straight to filters and the projection (both mappings gone); ui's `ChipProperty` is a `Pick` of `PropertyDef`; the rule editor's `RuleAction`/`StoredRule` are core's `DropAction`/`DropRule`; `GroupBy` is core's in `rows.ts` and `format.ts`; `PickerItem` lives in `packages/ui/src/logic/picker.ts` (`fieldInfo` went with R-01b). Left: typing the components' `status` as `open | done` ripples into the store's rows and every story, because a task row (`TaskRow` in filter) types `status` as a string; it belongs with typing rows (R-30 or R-20), not here. **That part done, 2026-10-15 (ADR 113, `e167ebd`):** a stored status can be anything after sync, so one reader decides it (`packages/core/src/status.ts`: anything but `done` reads as `open`, in SQL and code), `tasks_v` projects it, a repair writes it back, and `Status` (filter) types `TaskRow`, the store's rows, the components and their stories. **Audited 2026-10-16:** done: `PropertyDef extends FilterProperty`, `ChipProperty` a `Pick`, `PickerItem` in ui's logic; the typing of `status` closed by ADR 113 (`Status`).

#### R-08 The filter tree is walked by five hand-written walkers, and SQL is scanned by four tokenisers and quoted by five helpers
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-12: one leaf walk, `filterLeaves`, and one leaf map, `mapFilterLeaves` (`packages/filter/src/ast.ts`), under `hasRawSql`, `viewFields`, `sqlFragments`, `mapFilterFields`, the tag and branch lookups; the compiler, evaluator, inverter, formatter and the validator's group check walk the tree themselves, for what the groups mean (signature `filter-leaf-walk`). Every quoted SQL name through `quoteIdent` (`tasks-view.ts`, `query.ts`; signature `sql-ident-quote`). Since ADR 094, the validator finds names with the grammar's scopes, and `sqlNames` serves renames and usage only. The status below is the earlier part. **Audited 2026-10-16:** left: an identifier written into SQL unquoted (`packages/core/src/views.ts:235`) and three string-literal quoters (`propOwn` in `tasks.ts`, `literal` in `tasks-view.ts`, ui's `editor.ts`); the signature `sql-ident-quote` sees only the `replace(/"/g, '""')` idiom. Carried by **R-71** (and R-73 for `propOwn`). Done: `scanSql`, `filterLeaves`/`mapFilterLeaves`, `quoteIdent`; signatures `sql-tokeniser`, `filter-leaf-walk`, `sql-ident-quote`; tests `tests/integration/sql-scanners.test.ts`, `properties.test.ts` [PROP-11].
- **Severity:** debt.
- **Evidence: tree walkers**
  - `packages/core/src/properties.ts:19-32`;
  - `packages/core/src/tags.ts:33-39`;
  - `packages/core/src/views.ts:591-597`;
  - `packages/filter/src/invert.ts:46-47`;
  - `packages/ui/src/logic/builder.ts:111-123`.
- **Evidence: the "fields a view uses" list exists twice**
  - `viewFields` at `packages/core/src/properties.ts:35-43`;
  - `viewProblems` at `packages/core/src/views.ts:481-486`.
  - Both skip `sql` nodes, so a key rename ([PROP-06]) or usage check ([PROP-11]) misses views that use the key in `sql:"…"`.
- **Evidence: SQL tokenisers**
  - `packages/filter/src/validate.ts:148-213`;
  - `packages/filter/src/compile.ts:62-84`;
  - `packages/storage/src/evolu/sql-parts.ts:5-40`;
  - `packages/ui/src/logic/editor.ts:8-24`. It ignores backtick and `[` identifiers (**suspicion**: a `?` inside them would be replaced).
- **Evidence: SQL quoting**
  - `packages/filter/src/compile.ts:16`;
  - `packages/storage/src/tasks-view.ts:8-9`;
  - `packages/core/src/query.ts:206`;
  - `packages/core/src/views.ts:355` (unescaped; safe only because keys are validated);
  - `packages/core/src/tasks.ts:295`.
- **Canonical:**
  - `filter` exports `foldFilter`, `mapConditions`, a `scanSql` token iterator and `quoteIdent`.
  - Core has one `viewFields`.
  - Storage keeps `sql-parts`, since it can't import filter, but shares a test corpus.
- **Migration:**
  1. Add the helpers.
  2. Port the walkers, scanners and quoting to them.
- **Spec/ADR:** [PROP-06] and [PROP-11] should say what happens to raw SQL (Q5).
- **Tests:**
  - a [FILT-11]/[FILT-19] corpus (`'a?b'`, `"x""y"`, `[a?]`, `` `q` ``) gives the same tokens in every scanner;
  - [PROP-11]: a view with `sql:"estimate > 30"` is reported.
- **Status:** in part, 2026-10-11: one scanner, `scanSql` (`packages/filter/src/sql.ts`); the validator, `bindDateNames` and ui's `sqlText` walk its tokens; storage's splitter shares a corpus test (`tests/integration/sql-scanners.test.ts`); signature `sql-tokeniser`. The suspicion about `sqlText` was right: a `?` inside `[…]` or backticks was filled in (test in `editor.test.ts` fails on the old code). One `viewFields` (`packages/core/src/view-fields.ts`, with R-06). Then (ADR 069 decisions 4–5): `sqlNames` shared by the validator and renames, `viewUsesKey`, a rename rewrites raw SQL and the delete dialog lists raw-SQL uses. Then decisions 6–7: the [PROP-24] question before a rename takes a key views use (`confirmKeyTakeover`), new properties take a key no view uses (`newPropertyNames`), and the type-change preview lists raw-SQL views ([PROP-08]); the re-check's refusal removed (the owner). Still to do: `quoteIdent`, `foldFilter`/`mapConditions` for the tree walkers.

#### R-09 The task tree is walked eight ways, with different depth limits and cycle behaviour
- **Severity:** debt.
- **Evidence:**
  - **The walks:**
    - `packages/storage/src/tasks-view.ts:80-90`;
    - `packages/core/src/query.ts:93-112` (`ancestorMap`, which recomputes `ancestor_ids`), `:147-155`, `:231-239`;
    - `packages/core/src/tasks.ts:275-280` (a literal `256`, while `MAX_DEPTH` is at `tasks-view.ts:12`), `:363-367`, `:419-430`;
    - `packages/filter/src/compile.ts:41`;
    - `packages/core/src/cycles.ts:43-68`.
  - **Repeated scans:** `loadSchema` scans the task table three times (`query.ts:66`, `:83`, `:94`).
  - **Suspicion:** for a task inside a cycle that hasn't been repaired yet, SQL `under` (a `parent_id` walk) and `evaluateFilter` (null `ancestor_ids`, `packages/filter/src/evaluate.ts:19`) disagree, which would break [FILT-13].
- **Canonical:** `tasks_v` is the one tree projection. Descendants come from `ancestor_ids`, or from one shared CTE helper that uses `MAX_DEPTH`.
- **Migration:**
  1. Add the helper.
  2. Replace the walks.
  3. Merge the `loadSchema` queries.
- **Spec/ADR:** none.
- **Tests:** [TREE-08]: compiled and evaluated `under:` agree on a fixture that contains a cycle.
- **Status:** done, 2026-10-13. **Measured:** the walks today are `descendantIds`, the orphan repair's copy of it (`liveSubtasks`), the open-subtask counts in `queryTasks`, `trashedBranch` and `listTrash`, `movingBlock`'s walk up, `inheritedValue`'s (a literal `256`, and a second reading of inheritance beside `tasks_v`), `ancestorMap` in JS, filter's `under:` and `tasks_v` itself; `loadSchema` scans the task table three times. The suspicion held: with a synced cycle not yet repaired, compiled `under:` walked `parent_id` into the loop (eight tasks) while the evaluator, reading `ancestor_ids`, found none. **R-09a done:** `under:` compiles to a test of `ancestor_ids` ([FILT-10] rewritten), with the [FILT-13] property on a fixture holding a cycle (`tests/integration/fixture.test.ts`); 10,000 tasks: 126–138 ms against 128–143 ms. **R-09b done:** `walkDown`/`walkUp` in `packages/core/src/tree.ts` with the one `MAX_DEPTH`, under every other walk (the orphan repair's copy is gone, `inheritedValue`'s literal `256` too); the signature `tree-walk`; bench unchanged (open a view 82.0 ms both). **R-09c done:** `loadSchema` reads `task` once (titles, states and ancestors from the same rows), and the schema's ancestors are `ancestorsOf` in `tree.ts`, `tasks_v`'s rule in code: measured first, the old `ancestorMap` gave ancestors to the 8 tasks in or below a synced loop where `tasks_v` gives none, and had no depth limit (now 0; `tree.test.ts` holds the two equal on a cycle, an orphan and a chain past `MAX_DEPTH`). 10,000 tasks, median of 15 with a write before each run: `loadSchema` on Evolu (Node) 57.9 → 38.2 ms, on the stand-in 14.0 → 11.3 ms. **Left:** `inheritedValue`'s walk (a move to the top level). Reading the task's `tasks_v` row costs 18.5 ms against under 0.1 ms for the walk, but on an unrepaired cycle the walk takes a value from inside the loop where `tasks_v` shows the task's own: the owner's choice between making the walk follow `tasks_v`'s rule and a reasoned close. **R-09d done** (the owner chose to follow `tasks_v`, 2026-10-13, in conversation): `topLevel(alias)` in `tree.ts` is where `tasks_v`'s tree starts, and `inheritedValue` takes an ancestor's value only when its walk reaches such a task, so a task in or below an unrepaired cycle, or past `MAX_DEPTH`, keeps only its own value when moved to the top level ([TREE-15]; `tree.test.ts`, each case seen to fail on the old walk). The same search, in code, found `movingBlock` building its own chains up `parent_id`: on a cycle its "an ancestor is selected" test dropped every selected task of the loop, so indenting, outdenting or dragging them did nothing; its chains are now `chainUp` (`tree.ts`, also under `ancestorsOf`), `tasks_v`'s rule, so each moves on its own ([TREE-08]; the new test fails on the old code; its query costs the same within noise). Measured (a chain 30 deep, median of 15, a write before each run): the stand-in 0.03 → 0.04 ms, Evolu (Node) 5.1 → 5.8 ms, only on a move to the top level. **Audited 2026-10-16:** done, the "left" `inheritedValue` closed by R-09d; signature `tree-walk`; tests `tree.test.ts`, `tests/integration/fixture.test.ts` [FILT-13] [TREE-08]. "Open subtasks below a task" is asked twice on `walkDown` (`query.ts`, `tasks.ts`): R-61's.

#### R-10 `tasks_v` JSON and boolean columns are decoded by hand in several places
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done. The JSON part on 2026-10-02 (one `decodeJson`; `decodeTaskRow` decodes multi-select `__own`; the hand parsers and `tasksViewJsonColumns` are gone); the yes/no part on 2026-10-11 with ADR 071 (every yes/no decoded to true or false in `decodeTaskRow`, its own value true, false or not set; `packages/core/src/query.ts`). **Audited 2026-10-16:** left: the JSON columns are listed twice again: `decodeTaskRow` (`packages/core/src/query.ts:127-133`) and filter's `tasksViewColumns(…).json` (`packages/filter/src/fields.ts:193`, ADR 094, since); carried by a line under **R-67**. Done: `decodeJson`, `decodeTaskRow`; tests `tasks-view.test.ts`, `tasks.test.ts`, `inbox.test.ts`.
- **Severity:** minor.
- **Evidence:**
  - Two copies of `json`: `packages/core/src/query.ts:29` and `packages/core/src/views.ts:136`.
  - `decodeTaskRow` (`packages/core/src/query.ts:118-124`) doesn't decode `<key>__own`. So it is parsed by hand at:
    - `packages/core/src/quick-entry.ts:379-380`, `:385`;
    - `packages/ui/src/logic/quick-entry.ts:148`, `:151`, `:155-158`.

    The ui copies also turn 0/1 into booleans.
  - `packages/storage/src/tasks-view.ts:110-114` `tasksViewJsonColumns` lists exactly these columns and has no callers.
- **Canonical:** `decodeTaskRow` decodes every JSON column and every boolean column, including `__own`, driven by one list in core.
- **Migration:**
  1. Move the list into core.
  2. Extend `decodeTaskRow`.
  3. Delete the hand parsers.
- **Spec/ADR:** none.
- **Tests:** a decoded row has arrays for tags, multi-selects and `__own`, and booleans for flags.

#### R-11 The store keeps second copies of state that drift
- **Severity:** debt.
- **Evidence:**
  - **Week start:** `state.settings.weekStart` is reread only at `apps/app/src/store.ts:926`, `:1539` and `:1736`. `schema.compile.weekStart` is reloaded on every refresh. A synced change leaves the calendar and Settings stale.
  - **Tag names:**
    - `state.tags` is loaded by the same expression at `store.ts:502`, `:694` and `:924`;
    - `state.settings.tags` (`:1551`) is a fourth copy;
    - `refresh()` updates neither.
  - **Theme:** `state.settings.theme` (`store.ts:140`, `:1740`) duplicates the theme host's preference.
  - **View editor:**
    - `state.editor.tab` (`store.ts:133`, `:1382`) is never updated when the component's local `tab` changes (`ViewEditor.vue:76`);
    - `dirty` is mirrored through an emit (`store.ts:880-882`);
    - `quick.save` patches `editor.initial` and bumps a key to force a remount (`:1646-1649`).
  - **Default chips:** decided four times: `store.ts:334`, `:1366`, `:1371` and `packages/core/src/views.ts:525`. The store versions fall back to `show_as_chip` whenever `chip_props` is `[]`, so a view can't be saved with no chips, against [PROP-13]/[PROP-14] (`docs/spec/properties.md:53-54`). Under sync, toggling `show_as_chip` would change every such view.
- **Canonical:**
  - Each piece of state is either derived from the schema/refresh or owned by exactly one module.
  - `weekStart` comes from the schema.
  - Tags come from one load in refresh.
  - The theme comes from its host.
  - The editor owns `tab` and `dirty`, and `openViewEditor(initialDraft)` takes the draft as a parameter.
  - `chip_props` is the only source of truth, with `show_as_chip` applied only at creation.
- **Migration:** one piece of state at a time, deleting the copies.
- **Spec/ADR:** none; this brings the code in line with [PROP-14].
- **Tests:**
  - a synced `week_start` change updates the calendar without reopening Settings;
  - an empty `chip_props` shows no chips.
- **Status:** done, 2026-10-13. **(a) done** (`6f2a696`, `91fe802`): the week start is read from the schema each refresh loads (`schema.compile.weekStart`), the store's copy and its three reloads gone, no second default; `tests/e2e/date-picker.spec.ts` (a synced change moves an open calendar's first day; fails on the old store). **(b) done** (this unit): one tag list (`state.tags`, `TagUsage[]`; `state.settings.tags` gone, Settings → Tags settles its selection on it), loaded by `loadTags` when the entry row, the row editor, a tag picker or Settings → Tags opens, and reloaded by the refresh's `reloadScreen()` only while one is open (`showsTags`); the tag picker no longer merges in the selected tasks' tags; `tests/e2e/tags.spec.ts` ("tags changed on another device": each place follows a synced change, each condition of `showsTags` checked to fail when removed). **(b2) done** (this unit): the same class, searched at once: an open picker's tasks and views (`loadPickerLists`: the palette, Move to…) and Settings → Properties' usage and type-change question (`propertySettings(…).reload`, `apps/app/src/property-settings.ts`), each reloaded by `reloadScreen()` while open; the selected property held by its id (`selectedProperty`), so a rename keeps it and a deletion selects the first; the property commands' reloading `after`s gone (only create's, which selects the new one, stays); `tests/e2e/palette.spec.ts`, `tests/e2e/settings.spec.ts` (each fails with its reload removed). The view editor's live preview, recomputed only when the draft changes, goes with (d), which gives the store the draft. **(c) done** (this unit): the theme's preference is held by `startTheme` only (`packages/ui/src/logic/theme.ts`, now reactive), and Settings reads it through the store's `themePreference`; `state.settings.theme` gone; `packages/ui/src/logic/design.test.ts` (what reads the preference follows a change). (b)'s why only while shown, measured first (Evolu, Node, 10,000 tasks, 15,000 tag rows, median of 15 with a write before each): `tagUsage` 16.8 ms against `loadSchema`'s 33.1 ms, so one load in *every* refresh would make each refresh about half again as long. **(d) done** (this unit, ADR 099): the view editor's draft is one session per opening (`createViewEditor`, `packages/ui/src/logic/view-editor.ts`): `state.editor.tab`, `dirty` (and `editorLeave.dirty`), `initial` and the key bump of "Save as view" gone; `openFromSidebar` asks the session's `hasChanges` in its job; the preview and rule check follow `validDraft` and are rerun by `reloadScreen()` while the editor is open; the session's draft has no `drop_rules` of its own (the rule rows are the one copy); `packages/ui/src/logic/view-editor.test.ts`, `tests/e2e/view-editor.spec.ts` (a synced change updates the open editor's preview; fails on the old code and with the refresh step removed). **(e) done** (this unit, ADR 100): which chips a view shows is core's `viewChips` (`packages/core/src/view-chips.ts`): the default chips, live from the properties' flag, or the view's own list (a new `view` column `chips`); the store's three fallbacks and `createView`'s copy of the defaults gone; the editor's "Show on each row" (`ChipChooser.vue`, with the shared combobox); Settings' note (`chipDefaultNote`); signature `default-chips`; `view-chips.test.ts`, `properties.test.ts`, `tests/sync/chips.test.ts`, `tests/e2e/chips.spec.ts` (fails on the old code). **R-11 is done.** **Audited 2026-10-16:** done: no copies left in the state; one tag list (`tag-list.ts`), the week start from `schema.compile`, the theme from `startTheme`, the editor's draft in `view-editor.ts`, chips by `viewChips` (signature `default-chips`); tests `date-picker.spec.ts` [UI-47], `tags.spec.ts`, `palette.spec.ts`, `view-editor.spec.ts`, `chips.spec.ts`. Related and open: R-68 (a third copy of a new view's defaults), R-110 (an editor saves its opening snapshot).

#### R-12 Sidebar order and built-in view presentation are defined several times
- **Severity:** debt.
- **Evidence: order**
  - The sidebar order is: built-ins, then views by group, then ungrouped (`apps/app/src/store.ts:390-410`).
  - ⌘1-9 numbers pinned views by `order_key` instead (`store.ts:366-370`, `:507-510`; `packages/core/src/views.ts:160`). `createViewTx` always appends (`views.ts:526`), so a view pinned into the first group appears above later groups but gets a later number.
  - `destinationsOf` uses sidebar order (`store.ts:1146`).
  - `settingsViews` repeats the grouping and the "Saved views" literal (`store.ts:409` and `:1654-1671`).
- **Evidence: built-ins**
  - `BUILTIN_STYLE.icon` (`store.ts:55-63`) repeats each seed's `icon` (`views.ts:65-88`). That icon is stored in the row, but the sidebar ignores it.
  - `countText` (`store.ts:413-417`) has no count for uncounted built-ins (Upcoming, Anytime, Someday, Logbook, All tasks). With the quick filter on, the header there shows "3 tasks", not "3 of 11 tasks" ([UI-04], [UI-59]).
  - **Suspicion:** the header and sidebar counts are computed separately (`store.ts:206` and `:163-181`), although [UI-04] says they are the same count.
- **Canonical:**
  - `sidebarOrder(views, groups)` in core feeds the sidebar, ⌘ numbers, destinations and Settings.
  - Icons are read from `view.icon`; only tone stays in a UI table.
  - One `viewCounts` serves every view (R-15).
- **Migration:**
  1. Add the functions.
  2. Replace the four ordering sites.
  3. Compute counts for all views.
- **Spec/ADR:** say in commands.md which order ⌘N follows (Q8).
- **Tests:**
  - a view pinned into an earlier group gets the matching ⌘ number;
  - an E2E test: quick filter in Upcoming shows "N of M tasks".
- **Status:** done, 2026-10-13 (ADR 068 decisions 1 and 2, [CMD-45] added, [UI-58] worded). Checked first for anything visible beyond the spec: icons from `view.icon` change nothing for any view the app makes (the seeds hold the same icons as `BUILTIN_STYLE` did; the app's own views hold none or `project`); counting every view changes no sidebar (it still shows the counted built-ins' and your views' counts, [VIEW-15]) and gives the header its "N of M" in the other built-ins, as [UI-04]/[UI-59] already say; so no new ADR. `sidebarOrder`/`viewSections`/`jumpNumber`/`viewPlaceText` in `packages/core/src/sidebar-order.ts` replace the store's four orderings and its three "Saved views" literals; `viewIcon` and the built-in tones moved to `apps/app/src/view-style.ts`; `viewCounts` counts every view, and the header's count is the sidebar's. Tests: `sidebar-order.test.ts`, `view-style.test.ts`, `tests/e2e/sidebar-order.spec.ts` (⌘8, ⌘9 and their tooltips), `quick-filter.spec.ts` ("0 of M tasks" in Upcoming), `settings-views.spec.ts` ("in the “Admin” group · ⌘8"). **Audited 2026-10-16:** done: `sidebar-order.ts` feeds the sidebar, Settings and destinations; `BUILTIN_STYLE` holds only tone and count; tests `sidebar-order.test.ts`, `view-style.test.ts`, `sidebar-order.spec.ts`. The tone typed as any string is R-66.

#### R-13 User-visible strings, plurals and toast text are built in 15+ places across three layers
- **Severity:** debt.
- **Evidence:**
  - **Plurals:**
    - core: `packages/core/src/export.ts:49`, `packages/core/src/commands/defaults.ts:232`, `:366`, `:503`, `packages/core/src/properties.ts:111`;
    - ui: `TagSettings.vue:31`, `TrashScreen.vue:35-36`, `Sidebar.vue:127`, `PropertySettings.vue:167`, `:188`, `:214`, `:233`, `packages/ui/src/logic/format.ts:82`;
    - app: `App.vue:109`, `store.ts:414`.
  - **Toast text:**
    - core undo labels (`defaults.ts:232`, `:368`, `:517`, `:526`, `:635`, `:655`);
    - core import text (`export.ts`, `importToastText`);
    - ui drop text (`format.ts:134-149`), which appends " · Undo" that both store callers then strip (`store.ts:458`, `:1260`);
    - store literals (`store.ts:459-460`, `:464`, `:1219`, `:1748`).
  - **The [TREE-11] question text** is built in `App.vue:108-111` and `:405-410`, not next to its command.
- **Canonical:**
  - One `plural()` in core.
  - Wording that a spec ID defines (toasts, ask text, counts) is built in core next to its command, so the agent and phone reuse it.
  - A ui `toastFor(event)` turns structured events into text.
  - Components keep only fixed labels.
- **Migration:**
  1. Export `plural`.
  2. Replace the sites.
  3. Move the ask and count text to core.
  4. Drop the " · Undo" suffix.
- **Spec/ADR:** none.
- **Tests:** a grep test for `=== 1 ? '' : 's'` outside the helper.
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-12 (R-13a, R-13b below); in part, 2026-10-11 (with ADR 069 decisions 6–7): `plural` in `packages/core/src/plural.ts`, used by every count that had a private copy or a hand-written ternary (core's export and commands, `properties.ts`, ui's `format.ts`, `PropertySettings`, `TagSettings`, `App.vue`); the signature `hand-written-plural` is at zero. Still to do: wording that lives in components (the [TREE-11] question in `App.vue`, the panes' texts). **Measured, 2026-10-12** (every composed sentence in `apps/app/src` and `packages/ui/src/components` that a spec ID words; fixed labels such as "Delete forever" stay in components, as this finding's canonical says, and ui/logic's display wording stays by ADR 075): in the app, [TREE-11]'s question (`App.vue`), [UI-42]'s "→ …" and "Added to …" ("no view" written three times), [VIEW-17]'s notice (its gone sentence also in core's `viewProblems`) and the sidebar's tooltip (`SidebarLink.vue`), the drag's callout ([DROP-05], [DROP-09]), [UI-59]'s note, [UI-04]'s count, [UI-50]'s "Delete N tasks"; in components, [UI-51]'s "N tasks selected" and the bulk pane's buttons, [UI-63]'s Trash counts (also the sidebar's Trash label), [UI-65]'s tag counts, [UI-67]'s question. Also found: the `hand-written-plural` signature caught only `=== 1 ? '' : 's'`, not a whole word (`n === 1 ? 'task' : 'tasks'`, four places) nor a count written into text (`{{ n }} tasks`), and the editor's live preview says "1 tasks". **Done, 2026-10-12, R-13a:** the app's sentences, in core (`docs/architecture.md` §1's row). **R-13b:** the components' counts and question in core, the preview's "1 tasks" fixed, and `hand-written-plural` widened (whole words, either order, and counts written into text), with every remaining hit moved onto `plural()` except two reasoned exceptions in filter and storage, which can't import core. **R-13 is done.** **Audited 2026-10-16:** left: [TREE-11]'s title and "Complete all" are still written in `App.vue`, carried by **R-75**. Done: `plural` with the widened signature `hand-written-plural`, `toastFor` (`apps/app/src/state/commands.ts`), no " · Undo" suffix.

#### R-14 Timings, thresholds and layout numbers are scattered, and some copy token values
- **Status:** done, 2026-10-14. **Unit 1 (product code):** the preview's debounce, the download's wait and the drag threshold are named in `timing.ts` (`PREVIEW_DEBOUNCE_MS`, `DOWNLOAD_URL_MS`, `DRAG_START_PX`); every timer's delay is a constant or 0 (the existing signature `timer-literal`, now reading a callback that closes on its own line with `})`, letting a 0 through, and tested both ways); TaskList reads `--row-h`, `--heading-h` and `--indent` (the wrong fallback of 24 gone); the row gutters are tokens (`--row-pad`, `--row-check`); the narrow list's 560px is held to [UI-56] by a test; the ghost's and callout's offsets are named (`GHOST_OFFSET`, `CALLOUT_OFFSET`); core's `UNDO_DEPTH`, `RULE_SAMPLES` and quick entry's `DURATION_WORDS`, the preview's `PREVIEW_ROWS`. Read against the code: the 5px is the drag threshold, not [CMD-33]'s 6px same spot (two concepts); the [CMD-33] guard's place moved with ADR 101 (`CommandButton` records the press, `controls.ts` judges it), so "it lives in TaskList" no longer applies; the toast lifetime was done with R-28 (`TOAST_MS`). **Unit 2 (the end-to-end waits):** `tests/e2e/support/timing.ts` has `pastDoubleClick()`, `pastClickGuard()` (from the product's constants) and `scaledMs` beside `lingerMs`; the product waits restated as numbers use them; two waits for queued work are `queueIdle()`; entry-placement waits for its own recording to end; the countdowns in `broken-view`, `linger-repeat:45` and `quick-filter:95` are scaled; signature `e2e-wait-literal` (it existed, untested, from the 2026-10-01 guard rails: migration step 4's end-to-end half) at zero and tested both ways, `timer-literal` its product half. **Then, the owner's answers (2026-10-14):** the palette's `LIMIT 5000` gone (A: [CMD-31] promises every matching task; measured 13.9 ms at 20,000 tasks on Evolu); the three limits the spec didn't state written into it ([DROP-08]'s 20 samples, [CMD-15]'s 200 steps, [UI-21]'s 12 preview rows; `previewItems` for the last, so its test is a unit test); the double-click wait shortened for the row editor's opening tests by a dev hook (`?dblclick=`, `devTimings`; `doubleClickMs`, `pastDoubleClick(ms)` in `timing.ts`). **Audited 2026-10-16:** done: the named timings (`timing.ts`), `drag.ts`'s offsets, lengths read from tokens, [UI-56]'s width in `design.test.ts`, the E2E waits (`tests/e2e/support/timing.ts`); signatures `timer-literal`, `e2e-wait-literal`. A copy since: `ViewEditor.vue`'s `depth * 32px`, R-76's.
- **Severity:** debt.
- **Evidence:**
  - `packages/ui/src/logic/timing.ts:6` claims to be "the one definition", but other timings live elsewhere:
    - the toast lifetime is `6000` inline at `apps/app/src/store.ts:436`, in no spec;
    - the preview debounce is `120` (`store.ts:1443`);
    - `revokeObjectURL` waits `1000` (`App.vue:90`).
  - **"The pointer didn't move" thresholds:** 6 px at `App.vue:100` and 5 px at `TaskList.vue:177`, `:228`. Both serve [CMD-33]. The guard itself is split across `App.vue:95-105` (with a global `pointerdown` listener that is never removed), `store.ts:155-158`, `:205` and `timing.ts`.
  - **Repeated values:**
    - the switch animation `0.12s` at `ViewEditor.vue:602` and `ViewSettings.vue:288`;
    - the 560 px breakpoint at `TaskList.vue:578` and `TaskRow.vue:324`.
  - **Token values copied into JS:**
    - `TaskList.vue:98` estimates rows at 38/52 px, the same as `--row-h` (`packages/ui/tokens.css:30`);
    - `TaskList.vue:252` falls back to an indent of 24 while `--indent` is 28 px;
    - `TaskList.vue:384`, `:436` and `TaskRow.vue:124` hard-code gutters.
  - **Store limits:**
    - 12 preview rows (`store.ts:1426`);
    - 20 samples (`:1378`);
    - palette `LIMIT 5000` (`:918`), while [CMD-31] says 50 per section.
  - **Core:** `packages/core/src/export.ts:84` (500), `packages/core/src/commands/undo.ts:15` (200), `packages/core/src/quick-entry.ts:157`, `:229`.
  - **E2E tests restate product timings as unrelated literals:**
    - `tests/e2e/complete.spec.ts:29`, `:73`, `:77`;
    - `tests/e2e/edit-in-row.spec.ts:8` (`PAST_WAIT = 700`, used 14 times);
    - `tests/e2e/selection-look.spec.ts:67`;
    - `tests/e2e/duration.spec.ts:33`;
    - `tests/e2e/entry-placement.spec.ts:35-40`.

    Linger values aren't scaled for the slow machine at `tests/e2e/broken-view.spec.ts:8`, `linger-repeat.spec.ts:43`, `counts.spec.ts:45` and `quick-filter.spec.ts:85`.
- **Canonical:**
  - `timing.ts` holds every duration and pointer threshold.
  - JS reads layout numbers from tokens (as `indentPx` already does for `--indent`).
  - `tests/e2e/support.ts` imports the timing constants and exports intent-named waits (`pastDoubleClick`, `pastClickGuard`), scaled like `lingerMs`. A condition is polled wherever one exists.
  - The [CMD-33] guard lives in one place: TaskList, which owns the pointer.
- **Migration:**
  1. Move the constants.
  2. Read `--row-h`.
  3. Add the test helpers and replace the literals.
  4. Extend `packages/ui/src/logic/design.test.ts:27` to scan `setTimeout(…, digits)` in product code and `waitForTimeout(digits)` in tests.
- **Spec/ADR:** spec the toast lifetime (Q9).
- **Tests:** the extended "defined once" scan.

### Category 2: layering and boundaries

#### R-15 The store holds domain queries and rules, two of them copied from core
- **Severity:** structural.
- **Evidence: copies of core**
  - `apps/app/src/store.ts:1116-1125` `matchingOf` is the same SQL as `packages/core/src/views.ts:322-330` `matchingIds`, which is private.
  - `store.ts:1594-1597` repeats `packages/core/src/properties.ts:52-55` `propertyUsage` with a different SELECT.
  - `store.ts:1263-1280` `dropTargets` calls `isDropTarget`, then reruns the raw check, `evaluateFilter` and `planViewRules` itself (`views.ts:310-320`).
  - `store.ts:1400-1409` `ruleCheck` re-plans what a new task gets, with a fallback (`planViewRules({...view, drop_rules: []})`, `:1406`) that `createTaskInViewTx` (`views.ts:425-427`) doesn't have. So the editor's "a new task gets…" can differ from what creating a task does (Q10).
- **Evidence: domain SQL with no core equivalent**
  - sidebar counts, which compile filters and swallow the error (`store.ts:163-181`, `catch {}` at `:170`);
  - palette tasks (`:918`);
  - drop-rule samples (`:1378`).
- **Evidence: domain rules in the app**
  - `placeFor`/`levelSorted` (`store.ts:675-689`, where a new task goes);
  - grouping only by date fields (`:190-192`). Core's `GroupBy` and `viewProblems` accept any field, so grouping by a property is silently ignored (Q11);
  - `destinationsOf` (`:1142-1166`, [UI-42]);
  - `followList` (`:215-240`, [UI-48]);
  - the linger state machine (`:1174`, `:1202`, `:1237`).
- **Evidence: no unit tests**
  - These run only through Playwright. `vitest.config.ts:5` doesn't include `apps/*/src/**`, although `scripts/spec-check.ts:15` counts app tests as coverage.
  - 42 spec IDs are cited only by E2E tests. They include CMD-27/28/29, PROP-04/18/19 and UI-46/48/53/55/69.
- **Canonical:** core exports what the store needs, and the store only calls it:
  - `matchingIds`;
  - `viewCounts` (reporting views that need repair rather than swallowing errors);
  - `paletteTasks`;
  - `dropRuleSamples`;
  - `propertyUsage` returning option counts;
  - one `dropPreview(schema, view, row)`, used by `isDropTarget`, `dropTargets` and creation;
  - `newTaskPlan`, shared by `createTaskInViewTx` and the editor;
  - `entryPlacement`;
  - `groupFieldOf`;
  - `destinationOf(task, views)`;
  - `nextSelection(before, after)`.
- **Migration:**
  1. Add `apps/*/src/**/*.test.ts` to vitest now.
  2. Add the core functions, with tests.
  3. Swap the call sites.
  4. Add a cruiser or lint rule: `apps/*` calls `storage.query` only through core (dev seeding excepted).
- **Spec/ADR:** none for the moves. Q10 and Q11 need answers.
- **Tests:**
  - core unit tests citing [UI-42], [UI-48], [PROP-18] and [CMD-27];
  - `newTaskPlan` equals what `createTaskInViewTx` stores.
- **Status:** done, 2026-10-11, in five units: (1) ADR 074, grouping only by top-level task or a built-in date (`packages/core/src/grouping.ts`, [VIEW-18]); (2) ADR 068 decision 3 / Q10, one `newTaskPlan` for creating a task, `isDropTarget` and the editor (`packages/core/src/drop-rules.ts`, [DROP-08]), `matchingIds` exported, `dropRuleSamples`; (3) `viewCounts` (`packages/core/src/view-counts.ts`) and `paletteTasks`, `propertyUsage` already core's; (4) `entryPlacement` (`packages/core/src/placement.ts`), `destinationsOf` (`packages/core/src/destinations.ts`), `followRows` in `packages/ui/src/logic/rows.ts` (the selection after removal is presentation, Q16; R-27's `ListCursor` absorbs it); (5) the `storage-outside-core` signature catches typed and optional-chained calls, the dev seed asks `hasTasks`. The store calls no `storage.query`. Not done here: the linger state machine (already in `apps/app/src/linger.ts`, R-42) and `apps/*/src/**/*.test.ts` in vitest (R-30). **Audited 2026-10-16:** done: every query and rule it named is core's; signature `storage-outside-core`; tests `drop-rules.test.ts`, `destinations.test.ts`, `placement.test.ts`, `view-counts.test.ts`. A new instance since: the editor's rule check decides when [DROP-08]'s problems are skipped (`apps/app/src/state/editor.ts:65`), carried by a line under **R-76**.

#### R-16 ui/logic holds domain rules, against `packages/ui/src/index.ts:1-2` ("No business rules")
- **Severity:** structural.
- **Status:** done, 2026-10-11 (ADR 075, six moves): `previewRowEdit` (`packages/core/src/row-edit.ts`), `ownValues`/`holdsOwn` (`own-values.ts`), `completionItems` (`completion.ts`), `rankTags`/`tagsToAdd`/`tagChoices` (`tags.ts`), `isOverdue`/`dueState` (`overdue.ts`), and one `QuickEntryText.vue`/`QuickEntrySummary.vue` for the entry row and Help; §2's test for what may live in `ui/logic`; signatures `core-write-in-ui` and `own-column-in-ui`. **Audited 2026-10-16:** done: `row-edit.ts`, `own-values.ts`, `completion.ts`, `tags.ts`, `overdue.ts` in core; the shared quick-entry components; signatures `own-column-in-ui`, `core-write-in-ui`; tests `row-edit.test.ts` (the preview is what Enter saves), `creating-help.test.ts` [UI-71]. Related and open: R-70.
- **Evidence:**
  - **The [CMD-44] edit merge is written twice:**
    - `packages/ui/src/logic/quick-entry.ts:166` `supersedes` and `:176` `mergedValues` decide what Enter will save;
    - `packages/core/src/quick-entry.ts:357-391` `editTaskInRowTx` decides what is actually saved, with the same union logic at `:382-387`.
  - **`__own` decoding** in ui (`ui/logic/quick-entry.ts:148-158`) exposes SQLite details (0/1, JSON text). See R-10.
  - **Rules that belong in core:**
    - [CMD-43] completion rules (which fields take values, the date list, the limit of 12): `packages/ui/src/logic/quick-entry.ts:59-123`;
    - [CMD-34] tag ranking: `packages/ui/src/logic/tags.ts:15-50`.

    The Phase 5 quick-add sheet ([UI-25]) needs both.
  - **[UI-08]–[UI-12] chip rules** read raw columns: `packages/ui/src/logic/format.ts:72-100`.
  - **Help re-implements the entry row:** `packages/ui/src/components/CreatingTasksHelp.vue:14-27` rebuilds the entry row's tinting (`EntryField.vue:129-140`) and summary (`:345-349`), although [UI-71] promises "exactly as the entry row would".
- **Canonical:**
  - Core owns every rule that decides a value: `previewRowEdit(own, typed)` (used by both the summary and `editTaskInRowTx`), `__own` decoding, completion item rules and tag ranking.
  - `ui/logic` keeps only presentation: positions, tints and DOM.
  - One `QuickEntryPreview.vue` serves both EntryField and Help.
- **Migration:**
  1. Extend `decodeTaskRow` (R-10).
  2. Move `mergedValues`/`supersedes` into core and use them in `editTaskInRowTx`.
  3. Move completion and tag ranking.
  4. Extract `QuickEntryPreview`.
- **Spec/ADR:** a short ADR, "What may live in ui/logic", would stop this recurring.
- **Tests:**
  - `previewRowEdit` equals what `editTaskInRowTx` stores (property test);
  - the Help example and an entry row with the same text produce the same pieces.

#### R-17 The StorageAdapter interface carries members that aren't adapter concerns, and Evolu details leak through it
- **Status:** done, 2026-10-02. ADR 057: change notification is an adapter method; the adapter declares its columns (`columns`) and core names none of them (signature `evolu-system-column`). ADR 059: the `tasks_v` projection moved into core (`packages/core/src/tasks-view.ts`, with `INHERITABLE_FIELDS`) and off the interface; the `LocalState` re-export is gone (ui's `theme.ts` declares `ThemeStore`). **Audited 2026-10-16:** done: `tasks-view.ts` is core's; the adapter declares `columns`, no domain lists; signature `evolu-system-column`.
- **Severity:** debt.
- **Evidence:**
  - **`tasksViewSql` on the interface:** it sits at `packages/storage/src/adapter.ts:66-71`, but both adapters return the same function (`packages/storage/src/sqlite-adapter.ts:155`, `packages/storage/src/evolu/adapter.ts:45`). It is there only because the cruiser rule lets core import `adapter.ts` alone.
  - **`INHERITABLE_FIELDS` in the interface file:** `adapter.ts:15` holds it, but only `tasks-view.ts` uses it.
  - **Core knows Evolu's `ownerId`:** `packages/core/src/export.ts:15`, `:101`.
  - **Re-export:** `packages/core/src/index.ts:4` re-exports storage's `LocalState`.
  - **Raw Evolu columns in the app:** the store queries Evolu system columns directly (`apps/app/src/store.ts:313-318`; see R-46).
- **Canonical:**
  - The `tasks_v` projection is a pure module that encodes [DATA-14]–[DATA-16]. Move it into core, or allow core to import `storage/src/tasks-view.ts` in `.dependency-cruiser.js`, and take `tasksViewSql` off the interface.
  - The adapter declares its system and local-only columns, so core never names `ownerId`.
  - Change notification is an adapter method (R-46).
- **Migration:**
  1. Move the projection.
  2. Update the cruiser rule.
  3. Add column metadata.
  4. Remove the re-export.
- **Spec/ADR:** a short ADR on the adapter contract, which R-46 and R-47 change anyway.
- **Tests:** a cruiser rule that `apps/*` and `core` don't name Evolu system columns (grep test).

#### R-18 Drop-rule validation lives only in the UI; core accepts any rule, and `view.setFilter` skips the view checks
- **Severity:** debt.
- **Status:** done, 2026-10-11 (ADR 076): `ruleActions`/`ruleFields`/`ruleProblem` in `packages/core/src/drop-rules.ts`, applied by `viewProblems`, so saving and "needs repair" both apply them; `view.setFilter` deleted; a stored view whose rule doesn't fit needs repair (decision 4, the owner's choice), and the sidebar's tooltip gives its first problem. **Audited 2026-10-16:** done: `ruleActions`, `ruleFields`, `ruleProblem` in `drop-rules.ts`, applied by `viewProblems`; `view.setFilter` gone; tests `drop-rules.test.ts` [DROP-06].
- **Evidence:**
  - `packages/ui/src/logic/editor.ts:54-56` `ruleActionsFor` is the only place an action is checked against the field's type.
  - `packages/core/src/views.ts:478-490` `checkView` checks only the rule's field name. A rule `do_date set 2026-02-31` (let through by `editor.ts:97`) is saved, then fails on every drop with a `CoreError` (`packages/core/src/tasks.ts:52`).
  - `packages/core/src/commands/defaults.ts:398-406` `view.setFilter` writes the filter directly, with no `checkView` (no [FILT-01], [FILT-18] or [PROP-12] checks). Its only caller is `commands.test.ts:143`.
- **Canonical:**
  - Core owns `DropRule`, a table of allowed actions per type, and `ruleProblem` (built on R-03's `literalProblem`), applied in `checkView`.
  - There is one write path for views: delete `view.setFilter`, or route it through `updateViewTx`.
- **Migration:**
  1. Move the types and the table into core.
  2. Add rule validation to `checkView`.
  3. Delete `view.setFilter`.
- **Spec/ADR:** [DROP-06] should say that invalid rules are rejected when the view is saved.
- **Tests:** [DROP-06]: `createViewTx` rejects `tags set x` and `do_date set 2026-02-31`.

#### R-19 App.vue writes store state directly, and some buttons don't run the command their hint names
- **Severity:** debt.
- **Status:** done, 2026-10-13 (ADR 101): every control that shows a command's key is a `CommandButton` (its tooltip and click from one id; `useKeyHint` takes only `keys:…`; signature `hint-with-command`), View options and Help fixed (Q13), `settings.setTheme` ([CMD-49]) and `pane.close` ([CMD-50]), the toast's Undo is `edit.undo` with its version. Then `state` is exposed `readonly`, and App.vue's last direct writes are store actions (`cursorShown`, `endRename`, `closePicker`, `openHelp`) or a command (`detail.open` for a double-click inside the selection). **Audited 2026-10-16:** done: `readonly(state)`, `CommandButton` with signature `hint-with-command`; tests `controls.test.ts`, `menus.test.ts`, `pickers.test.ts` [UI-61]. R-81 widens ADR 101.
- **Evidence:**
  - App.vue assigns into `store.state` at these lines:
    - `:51`, `:339` (`showCursor`);
    - `:165`, `:331` (`editingId`);
    - `:236` (`settings.selectedViewId`);
    - `:266` (`helpPage`);
    - `:294`, `:333`, `:340` (`detailOpen = true`). A `detail.open` command exists (`defaults.ts:164`), and ViewHeader's hint names it (`ViewHeader.vue:26`).
    - `:368`, `:383` (`detailOpen = false`);
    - `:388` (`helpPane`);
    - `:400` (`picker`);
    - `:419` (`toast`).
  - `ViewHeader.vue:38` shows the hint for `view.editFilter` (`/`), but the click runs `view.edit` (`App.vue:293`). See Q13.
  - Theme has no command: the store calls `o.theme.set` (`store.ts:1738-1741`), against [CMD-01] (`docs/spec/commands.md:14`).
- **Canonical:**
  - `state` is exposed as `readonly`.
  - App.vue calls store actions.
  - Every user action runs a command (`detail.open`, `detail.close`, `help.page`, `settings.setTheme`).
  - A control's tooltip and its click use the same command id.
- **Migration:**
  1. Wrap `state` in `readonly`.
  2. Fix the type errors that result.
  3. Add the missing commands.
- **Spec/ADR:** none; this follows CLAUDE.md and [CMD-01].
- **Tests:**
  - the type checker;
  - a [UI-61] test that every tooltip's command is the one its control runs.

#### R-20 Domain rules sit in commands keyed to the UI selection, so the Phase 4 agent would bypass them
- **Severity:** structural. **Before Phase 4:** yes, before `apps/agent` is started.
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-11 (ADR 077, units a–f): every write a command makes is a core operation in `packages/core/src/operations/`, addressed by id; a choice the person makes comes back as a result (`needsChoice`, `needsConfirmation`: R4, R9, R10); `tx-call-in-command` is a plain rule; `docs/spec/agent-api.md` says tools call operations ([AGENT-04], [AGENT-14]). Found on the way: OQ-20 (several tasks indented, outdented or dragged at once), fixed with R-49. **Audited 2026-10-16:** left: review F2 of `b5c785c` deferred "`Tx.update` refuses a missing row" to this finding, and it closed without it: `Tx.update` (`packages/core/src/tx.ts:79-82`) writes whatever it is given, and on both adapters an update of a missing row creates a partial row. Carried by **R-120**, with a question to the owner (Q66). Done: `packages/core/src/operations/` by id, signature `tx-call-in-command`; tests `operations/tasks.test.ts` [VIEW-13], [DROP-07]; [AGENT-04].
- **Evidence:**
  - Commands act on `ctx.selection` (`packages/core/src/commands/registry.ts:70`).
  - [VIEW-13]/[AGENT-10] ("a top-level task outside a view goes to the Inbox") is enforced only in the command helper `newTopLevel` (`defaults.ts:90`), not in `createTaskTx` (`packages/core/src/tasks.ts:136-155`).
  - [DROP-07]/[PROP-18] are checked in `task.moveTo` (`defaults.ts:258`), not in `applyViewToTasksTx` (`views.ts:383`).
  - `docs/spec/agent-api.md:34` says agent tools are "thin wrappers over core commands". Either route skips rules today.
- **Canonical:**
  - Core has one layer of validated operations addressed by id (`createTask`, `completeTasks`, `moveToView`, …) that holds every domain rule.
  - UI commands are thin adapters from selection to operations.
  - Agent tools call the same operations.
- **Migration:**
  1. Extract the operations from `defaults.ts`.
  2. Make the commands call them.
  3. Then build the agent on them.
- **Spec/ADR:** an ADR before `apps/agent`, plus agent-api.md wording.
- **Tests:** core tests that call the operations with no UI, e.g. a top-level create lands in the Inbox.

### Category 3: one canonical way per job

#### R-21 Six ways to queue work on one shared promise; one rejection stops the queue
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-02 (ADR 053, [CMD-47]): `apps/app/src/runner.ts` (`enqueue`, `post`, a 10 s watchdog that raises the [UI-73] banner); every entry point on it, view switches and the quick filter included; the signature `hand-made-queue` at zero. Nested work isn't refused (it can't be detected) but called directly; see ADR 053's correction. **Audited 2026-10-16:** left: migration step 3: `openSettings`, `closeScreen` and `openHelp` are returned unqueued (`apps/app/src/store.ts`), `quick.type` writes state before it queues (`state/quick-filter.ts`), `quick.save` opens the editor directly, and Settings → Properties' `previewType` and `create` read outside the queue; carried by **R-78**. Done: `runner.ts`, signature `hand-made-queue`; tests `runner.test.ts` (a throw, the watchdog, a nested enqueue).
- **Severity:** structural. **Before Phase 4:** yes.
- **Evidence:**
  - **Six ways to enqueue:** `run` (`apps/app/src/store.ts:546-550`), `saveRowEdit` (`:553-556`), `runKey` (`:562-571`), `runOrThrow` (`:617-621`), the entry functions (`:744-752`, `:758-777`, `:781-787`, `:793-799`), `quick.type` (`:1631-1632`) and `runOnView` (`:1677`).
  - **Queue poisoning:** every path except `runOrThrow` assigns `queue = queue.then(fn)`. One rejection skips every later job for the rest of the session. `runKey` calls `registry.commandForKeys(…, context())` outside `runNow`'s try, so a throwing `when` predicate (or `viewBranch`, `:527`) would poison the queue.
  - **Re-entrancy deadlock:** a job that waits on the queue waits for itself. The workaround comment is at `store.ts:906`, and `docs/progress.md:62` records that it happened once.
  - **A write that never settles (suspicion):** the Evolu `mutate` resolves only through `onComplete` (`packages/storage/src/evolu/adapter.ts:55-71`), and Evolu reports failures to `onError` (`packages/storage/src/evolu/web.ts:16-17`). The store already notes that Evolu "doesn't always report completion" (`store.ts:542-543`). A failed write may hang the queue for good.
  - **State changed outside the queue:** `selectView` (`:885`) is called from `openFromSidebar`, `editorLeave.discard`, the palette `onPick` (`:1060`) and `viewActions.edit` (`:1683`); `quick.close` (`:1635-1640`) changes state too.
- **Canonical:** one `enqueue<T>(job): Promise<T>` that:
  - chains on a settled promise (`queue = p.then(noop, report)`);
  - runs a job inline when it is enqueued from inside another job;
  - has a watchdog that reports and releases.

  Everything that reads or changes list state goes through it: commands, keys, entry, view switches and the quick filter. The Evolu `mutate` validates every op before queuing any (`evolu/adapter.ts:58-72`; **suspicion** that a failing op *k* leaves ops 1…*k*-1 committed, against [SYNC-02]).
- **Migration:**
  1. Add `enqueue`.
  2. Rewrite each entry point on it.
  3. Route `selectView` and `quick.close` through it.
  4. Delete the `:906` workaround.
- **Spec/ADR:** an ADR, "Input and commands run through one serial queue". It turns Bug pattern D (`docs/progress.md:149`) into a rule.
- **Tests:** unit tests:
  - a throwing job doesn't block the next one;
  - a nested enqueue doesn't deadlock;
  - a `mutate` that never settles is released after the timeout.

#### R-22 Two ways to say which task a command acts on, so a pane edit can land on the wrong task
- **Status:** done, 2026-10-02 (ADR 055, [CMD-44]): every job acts on a `Target` pinned when it is queued (`apps/app/src/target.ts`); `runNow` and `context` require one and the command's UI actions are built from it; keys and the entry row resolve theirs at their turn; selecting clicks join the queue; the detail pane saves text to the task it was typed for. The suspected bug was real: the E2E tests in `queue.spec.ts` fail on the old code (notes, a key before a click, a checkbox). Pickers and the [TREE-11] question keep their target too, which the review didn't list. **Audited 2026-10-16:** done: `target.ts`; every pane emit pinned with `store.on` in `App.vue`; tests `tests/e2e/queue.spec.ts` [CMD-44]. A copy since (the property field) was fixed by R-79 step 1; the bulk pane's and `set-flag`'s pins have no test, as R-79's Status says.
- **Severity:** debt. **Suspicion of a live bug.**
- **Evidence:**
  - **Pinned target (the [CMD-44] way):** `saveRowEdit` (`store.ts:553-556`), `entry.submit` (`:748-750`) and `runOnView` (`:1677`) pin their target when the job is queued.
  - **Live selection read later:**
    - `App.vue:103-104` (toggle);
    - `App.vue:329` (expand);
    - `store.ts:1318-1319` (drag end);
    - `store.ts:1515-1521` (Trash restore/purge);
    - `App.vue:376`: DetailPane `@update` runs `task.rename`/`task.setNotes` against whatever is selected when the job finally runs.
  - **Suspicion:** editing notes, then clicking another row while a job is queued, writes the notes to the newly selected task.
- **Canonical:** pin the target everywhere: `run(id, args, { selection, view, trash })`. `context()` never reads live state for a queued job.
- **Migration:**
  1. Replace `runNow`'s positional parameters (`:573`) with an options object.
  2. Convert each call site.
  3. DetailPane emits the task id with `update`.
- **Spec/ADR:** extend [CMD-44] in commands.md to "every edit applies to the task it was made on".
- **Tests:** an E2E test: type notes, click another row while a slow command is queued, and check which task got the notes.

#### R-23 Four refresh mechanisms, two full refreshes per command, and the refresh writes data
- **Status:** done, 2026-10-02 (ADR 057): the change signal is the one trigger (`apps/app/src/changes.ts`, unit tests: one command → one refresh, a burst → one); repairs moved to core `maintenance()`, its own job, at start and after each change; `view.save`'s and `tag.delete`'s reloads gone, the week start reloaded by `reloadScreen()`. `runNow` doesn't await a `refreshed()` promise as proposed: that would wait for a job queued behind it (ADR 053 decision 3); it catches up at its end instead, which works because the signal fires before `mutate` resolves (contract test). **Audited 2026-10-16:** done: `changes.ts` the one trigger; repairs off the read path; tests `changes.test.ts`, `maintenance.test.ts` [TREE-09] [VIEW-02].
- **Severity:** structural. **Before Phase 4:** yes.
- **Evidence:**
  - **The four mechanisms:**
    - the subscription on `changeSignal` (`store.ts:312-325`);
    - an explicit `await refresh()` after every data change (`:582-591`; the comment admits the live query "would catch them too");
    - ad-hoc `loadOutline()` calls (`:894`, `:910`, `:1175`, `:1220`, `:1458`, `:1631`, `:1639`);
    - per-screen reloads after commands that refresh anyway (`:1573`, `:1577`, `:1608-1613`, `:1736`).
  - **Double refresh:** the subscription then fires again and `again = true` (`:274-276`) runs a second full loop.
  - **The refresh writes data:** `retireOldBuiltinViews` and `repairCycles` run inside every refresh (`:301-302`). When they write, the subscription fires again.
- **Canonical:**
  - The storage change notification (R-46) is the one trigger.
  - `runNow` awaits the next completed refresh (a refresh-generation promise) instead of starting its own.
  - Partial reloads are named steps the refresh calls by screen.
  - Repairs run in a `maintenance()` step at start and after a sync batch or import, never on the read path.
- **Migration:**
  1. Add `refreshed()`.
  2. Replace `:591` with it.
  3. Delete the redundant reloads.
  4. Move `:301-302` to maintenance.
- **Spec/ADR:** an ADR on refresh ownership; [SYNC-03] and [UI-53] already describe the behaviour.
- **Tests:** with an instrumented adapter:
  - one command produces exactly one refresh;
  - a refresh with nothing to repair calls no `mutate`.

#### R-24 Five error-handling patterns, and several errors swallowed
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-12: the preview's `console.warn` goes through `problemOf` as a toast; measuring why the preview failed found that SQL SQLite refuses stopped Evolu's writes, fixed by ADR 094 (a parser of SQLite's expression grammar in `packages/filter`, [FILT-18]; evoluhq/evolu#734). Before: mostly done, 2026-10-02 (ADR 052, [UI-73]): storage faults classified in storage and forwarded with their clearing (bug 5); the "no database" screen and the runtime banner; command errors through `problemText` (toast or field); [PROP-18]'s catches replaced by `viewNeedsRepair` (store and `isDropTarget`). Left: the view editor's preview logs with `console.warn` (`apps/app/src/store.ts`, `preview failed`). Since done: the refresh's unhandled rejection went with R-23 (ADR 057), and the owner decided that `no-floating-promises` counts `void` (2026-10-02). Scripts: done with R-38/R-41. **Audited 2026-10-16:** left: (a) `readRuns` (`scripts/test-impact/runlog.ts`) still drops a corrupt line silently, carried by **R-92**; (b) 11 floating promises left as baseline debt (`App.vue` 3, one of them `void s.endDrag().then(focusList)`, whose rejection nothing handles; `EntryField.vue` 4; `QuickFilterBar.vue`, `DatePicker.vue` 1 each; `packages/storage/src/evolu/node.ts` 2), and the proposed test "a spec-check git failure is reported, not read as no change" is missing (`scripts/lib/git.test.ts` tests renames only): carried by **R-121**, with a question to the owner (Q67). Done: `errors.ts`, `problemText`; tests `errors.test.ts`, `state/editor.test.ts` (the preview's error); `git()` throws unless `allowFail`; `no-floating-promises` with `ignoreVoid: false`.
- **Severity:** debt.
- **Evidence:**
  1. **Every error becomes a toast** (`store.ts:610-613`). `CoreError` isn't told apart from programmer or SQL errors, which reach the user raw.
  2. **Rethrown to a form** through three hand-written catches: `:1459-1461`, `:1570-1572`, `:1709-1711`.
  3. **Silent fallbacks:**
     - `store.ts:199`, `:170-171`, `:1132`, `:1151`, `:1158`, `:1194`;
     - `packages/core/src/views.ts:318`.

     [PROP-18] "needs repair" is implemented as `.catch(() => new Set())`, which also hides real query errors.
  4. **`console.warn` only** (`store.ts:1440`).
  5. **The whole app is replaced:** any Evolu `onError` replaces the app shell (`App.vue:59`, `:173-174`).
  - **Floating promises:**
    - `store.ts:324`, `:502`, `:694`, `:1220`;
    - `void o.localState.set(...)` at `:601`, `:671`, `:848`, `:893`.
  - **Scripts too:**
    - `scripts/spec-check.ts:24-30` returns `''` on any git error, so the diff rule passes silently;
    - `scripts/test-impact/runlog.ts:44-53` drops corrupt lines;
    - `scripts/test-impact/gather.ts:13-19` reports a corrupt map as "no coverage map yet";
    - `scripts/test-impact/coverage.ts:80-84` and `record.ts:39-44` drop files whose source map fails to load.
- **Canonical:**
  - One `report(error, {where})` in the app. A `CoreError` becomes a toast or a field error; anything else is logged and shown as a generic toast. Only a failure to open storage replaces the app.
  - "Needs repair" is an explicit check, not a catch.
  - Every promise ends in `.catch(report)`. The `no-floating-promises` lint rule is turned on, without `void`.
  - Scripts get one `git(args, {allowFail})` that throws by default.
- **Migration:**
  1. Add `report`.
  2. Route the five patterns through it.
  3. Split App.vue's `error` into fatal and runtime.
  4. Add the lint rule.
  5. Add `scripts/lib/git.ts`.
- **Spec/ADR:** a short ADR on error surfaces (Q14).
- **Tests:**
  - a non-`CoreError` gives the generic toast and keeps the queue alive;
  - a forced storage error leaves the list usable;
  - a spec-check git failure is reported, not treated as an empty diff.

#### R-25 Six keyboard-handling mechanisms, and key text that bypasses the registry
- **Status:** done, 2026-10-13. ADR 102 accepted 2026-10-13 (owner: 3A, 6A, 7, and decisions 1, 2, 4, 5 as written; P1 A and P2 A when unit 1 was built). Unit 1 built 2026-10-13 (the scope stack, App.vue's one listener, keys on each screen, [CMD-51]); unit 2 built 2026-10-13 (every component's keys as scopes, signature `key-handler`); unit 3 built 2026-10-13 (`9f1a528`: one `isTextField` injected as `textFocused`; every key shown through `formatKeys`, ⏎ on macOS, P3 B; `key-glyphs.test.ts`); unit 4 built 2026-10-13 (`acd645f`, `9ab0b5b`: every scope's keys declared in `packages/core/src/commands/keymaps.ts` and bound with `bindKeys`, the shortcut sheet from them, P4 A after a render). **Done.** **Audited 2026-10-16:** done: `keymap.ts`, `keymaps.ts`, signature `key-handler`; tests `key-glyphs.test.ts`, `keymap.test.ts` [CMD-28], `shortcut-sheet.test.ts` [UI-60]; the key tables moved into core (review F5 of `5c6d70c`).
- **Severity:** debt. The hint part breaks [UI-61].
- **Evidence: handlers**
  1. **Registry dispatch** in `App.vue:29-54`, behind a chain of ownership guards (`:31-48`).
  2. **Escape outside the registry:** `App.vue:43-46`.
  3. **ConfirmDialog's own capture listener:** `ConfirmDialog.vue:23`, `:29-48`.
  4. **Component `@keydown` handlers**, each with its own stopPropagation contract:
     - `TaskList.vue:296-318`;
     - `TaskRow.vue:100-111`;
     - `EntryField.vue:211-266`;
     - `QuickFilterBar.vue:27-33`;
     - `ViewEditor.vue:255-264`. It uses `metaKey || ctrlKey`, not the platform's Mod.
     - `PickerDialog.vue:126-127`;
     - `DatePicker.vue:46-61`.
  5. **Copied ↑↓ navigation:** `ViewSettings.vue:49-58` and `TagSettings.vue:50-59`. Properties has none (Q15).
  6. **Inline `@keydown.enter`:** `DetailPane.vue:80`, `PropertyEditor.vue:72`, `PropertySettings.vue:171`, `:174`.
- **Evidence: "is a text field focused" is defined twice, plus a copy**
  - `apps/app/src/keyboard.ts:18-19` (includes contentEditable);
  - `store.ts:469-472` (doesn't);
  - a third copy in `state.textFocused` (`:125`, `:1247-1251`).
- **Evidence: literal keys**
  - `Sidebar.vue:68`, `:133`;
  - `App.vue:351`;
  - `TaskList.vue:399`;
  - `ConfirmDialog.vue:27`, `:60`;
  - Mac glyphs in Help braces (`packages/core/src/creating-help.ts:75-82`).
  - The entry row's keys are described in `packages/core/src/shortcut-sheet.ts:25-32` but bound in `TaskList.vue:296-318`.
- **Canonical:**
  - The registry and `keyString`/`formatKeys` handle every global key.
  - A `useKeymap(scope, map)` composable uses the same notation, over a stack of focus scopes (list, entry, row editor, picker, dialog, screen). The stack replaces the guard chain and the ad-hoc stopPropagation calls.
  - Scoped keymaps feed the shortcut sheet.
  - All key text goes through `formatKeys`.
  - There is one `isTextField`, injected into the store.
- **Migration:**
  1. Build `useKeymap`.
  2. Move each handler onto it.
  3. Remove the literal keys.
  4. Generate `ENTRY_ROWS` from the keymap.
- **Spec/ADR:** an ADR "Keyboard scopes", extending ADR 013 (it changes how [CMD-28] precedence is implemented).
- **Tests:**
  - a grep test for literal key glyphs in components;
  - a [UI-61] test after rebinding a key;
  - [CMD-28] precedence per scope.

#### R-26 Context menus, comboboxes and confirmations each have two or three implementations
- **Severity:** debt.
- **Evidence:**
  - **Context menus:**
    - from the registry with keys (`TaskList.vue:440-450`);
    - from the registry without keys (`Sidebar.vue:108-116`, against [UI-61]);
    - hard-coded items emitting events (`TrashScreen.vue:75-80`, against [CMD-01] "built from the registry").

    Their CSS lives in TaskList's unscoped block (`TaskList.vue:604-645`), which Sidebar and Trash depend on without importing it.
  - **Comboboxes:** Reka in `PickerDialog.vue:111-155`; a hand-rolled listbox in `EntryField.vue:153-194`, `:350-376`, with its own positioning constants (`:167-180`).
  - **Confirmations:**
    - the modal ConfirmDialog;
    - the two-step button copied three times (`ViewSettings.vue:44-45`, `:110-119`; `TagSettings.vue:35-39`, `:112-115`; `PropertySettings.vue:67`, `:235-236`), each with its own CSS;
    - ViewEditor's inline `alertdialog` (`ViewEditor.vue:484`).
  - **Copied CSS:**
    - `.switch` in `ViewEditor.vue:582-606` and `ViewSettings.vue:268-292`;
    - the settings list and panel CSS in three screens.
- **Canonical:**
  - one `ContextMenu.vue` fed `{id,label,keys}` from the registry by the store;
  - one combobox: Reka, or a shared listbox composable if Reka can't anchor to a caret;
  - one `ConfirmButton.vue`;
  - ConfirmDialog kept for modal questions;
  - extracted `Switch.vue` and settings-list components.
- **Migration:**
  1. Extract the components.
  2. Add the Trash items to the store's menu builder.
  3. Show keys in the Sidebar menu.
- **Spec/ADR:** none.
- **Tests:**
  - an E2E test that every context menu shows registry keys;
  - stories for the open menus.
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-14. **The combobox, first piece** (ADR 100, which needs it for the view editor's "+ Add"): `Combobox.vue` is the one combobox (Reka), what it lists in `pickerList`/`pickerGroups` (`packages/ui/src/logic/picker.ts`, `picker.test.ts`); `PickerDialog.vue` is the combobox in a modal; its story `Combobox.story.vue`. **Context menus** (2026-10-13): `ContextMenu.vue` is the one menu (the task list, the sidebar, the Trash), its items from the store's one `menuItem` (each command's title and key, the Trash's too, [CMD-01]), `useMenuKeys` inside it; its CSS out of TaskList's unscoped block, sizes and shadow as role tokens with today's values; signature `menu-parts`; story `ContextMenu.story.vue`; the menus' E2E tests (`context-menu.spec.ts`, `sidebar-menu.spec.ts`, `trash.spec.ts`) seen to fail with the keys dropped. **ConfirmButton** (2026-10-14, ADR 104): `ConfirmButton.vue` is the one two-step button (Settings → Views, Tags, Properties), running its command like `CommandButton`; a command's `danger` gives the destructive look (the Trash's id comparison and the bulk pane's hand-written class gone); signature `danger-by-hand`; story `ConfirmButton.story.vue`. **The view editor's question** (2026-10-14, ADR 105, the owner chose B after renders): a `ConfirmDialog` over the editor (`cancelLabel`, a `danger` answer, the focus on "Keep editing" with no default), holding every key while it asks; the inline `alertdialog` gone; [UI-67] amended. **Switch** (2026-10-14): `Switch.vue`, the view editor's and Settings → Views' pin switch (the two identical copies of its CSS gone); story `Switch.story.vue`. **Settings lists and boxes** (2026-10-14): the list's CSS in `SettingsList.vue`, the boxes in `SettingsBox.vue` (three copies each gone; their sizes as role tokens with today's values); the panels, spaced alike since the owner's choice after renders (ADR 106), are `SettingsPanel.vue`. **The entry row's completion list** (2026-10-14, ADR 107, the owner chose C): closed as a different widget, an inline completion in free text whose keys stay in the one dispatcher (Reka's combobox input takes Home, End and Enter itself); what each list offers is already shared (`completionItems` in core, `pickerList` in ui); its placement is `listPlacement` (`packages/ui/src/logic/list-placement.ts`, `list-placement.test.ts`), the end-to-end wiring in `tests/e2e/quick-entry.spec.ts` ([UI-68]). **Audited 2026-10-16:** left: "visually hidden" three ways (`Chip.vue`'s `.sr-only`, `EntryField.vue`'s `.qe-live`, Reka's `VisuallyHidden`), carried by **R-65** (Q54: Reka's); the Settings items' markup four times and the highlighted list item's look three times, carried by **R-64**. Done: `ContextMenu`, `Combobox`, `ConfirmButton` (the danger flag of review F1 of `9efd39a`), `Switch`, `SettingsList`/`SettingsBox`/`SettingsPanel`, with signatures `menu-parts`, `switch-by-hand`, `danger-by-hand`.

#### R-27 Four list cursors with duplicated movement and four different "selected item went away" rules
- **Status:** done, 2026-10-13 (ADR 068 decisions 6–7, with two readings the owner settled; `76150c7`, `9bcada4`): `packages/ui/src/logic/list-cursor.ts` (`moveCursor`, `successor`, `reconcile`, `reconcileOrFirst`, `listCursor`, `extendRange`, `followRows` moved in) used by the task list, the Trash and Settings → Views, Tags and Properties; `SettingsList.vue` the one Settings list (↑ ↓ run `selection.up`/`selection.down` while it has focus; `J`/`K` and keys anywhere on the tab come with R-25); [UI-74]; Esc clears the anchor; N4 (no Priority pill); the stale `selectedViewId` fixed. Tests: `list-cursor.test.ts`, `escape.test.ts`, `tests/e2e/list-cursor.spec.ts`. **Audited 2026-10-16:** done: `list-cursor.ts` used by the list, the Trash and the Settings lists; tests `list-cursor.test.ts`, `tests/e2e/list-cursor.spec.ts` [UI-74].
- **Severity:** debt.
- **Evidence:**
  - **The four cursors:**
    - the task list (`store.ts:98-100`);
    - the Trash (`:131`);
    - Settings (`:139`, `:142`);
    - plus component-local selection.
  - **↑↓ movement:** written in `store.ts:834-840`, `:1501-1506`, `TagSettings.vue:50-58` and `ViewSettings.vue:49-57`.
  - **After a removal:** the task list moves to the next item, else the previous (`:234-240`). The Trash moves to the next, else the last (`:267-268`). Tags and Properties go to the first (`:1552`, `:1610`).
  - **ViewSettings:** only the component falls back (`ViewSettings.vue:41`), so `selectedViewId` can point at a deleted view.
  - **Writes that bypass `select()`:** `:487` (Esc clears the selection but not the anchor), `:490`, `:1318`, `:297`.
- **Canonical:** one `ListCursor` (items, selected, anchor; `move`, `select`, `reconcile`), used by each list. Settings ↑↓ become commands.
- **Migration:**
  1. Extract it from `moveSelection`/`followList`.
  2. Use it in the Trash, then in Settings.
- **Spec/ADR:** one rule for "selected after removal" (Q16).
- **Tests:** `ListCursor` unit tests (clamping, extending, reconcile after removal, a stale id).

#### R-28 Undo bookkeeping: a stale Undo button, and "did data change?" decided by command id
- **Status:** done, 2026-10-10 (ADRs 060, 061, 063, 064). Unit 4 (ADR 064): commands declare `screen` and `lingers`, pickers run the command that opened them, no id lists in the store. Earlier: Unit 1 done, 2026-10-10: the toast records `undo.version` and goes once the history moves on; its Undo checks at its turn; [UI-72]'s lifetime and hold; the region always present (bug 7). The write counter is dropped (ADR 057's `onChange` answers "did data change?"). Unit 2 done, 2026-10-10 (ADR 061): `registry.run` returns the events; `toastFor` in core words the toast by kind; `createdId`, `createdNote` and `submittedEntry` are gone. Unit 3 done, 2026-10-10 (ADR 063, Q17, [EXP-07]): import is one undo step through `undoable`, with `Tx.upsertKnown`; the empty check counts live tasks only; Q17's merge rule for undone creations waits for R-52. **Audited 2026-10-16:** done, the Q17 merge rule too (ADR 080 decision 7); tests `commands.test.ts` [UI-46], [CMD-32], [CMD-15]; `toast.spec.ts`; `export.test.ts` [EXP-07].
- **Severity:** debt. **The stale button is a confirmed bug.**
- **Evidence:**
  - **Stale Undo button:** the toast's action always runs `edit.undo` (`App.vue:419`). `edit.undo` and `edit.redo` (`packages/core/src/commands/defaults.ts:608-620`) emit no event and don't clear the toast. Within 6 s, press ⌘Z and then click the old toast's "Undo": that click undoes the action *before* the one the toast names.
  - **Layered events:** `undoable()` always emits, then `created` and `drop` overwrite that toast (`store.ts:447-461`), so the order of events decides the text.
  - **Dead id checks:** `changedData` at `store.ts:583` checks `'edit.undo' || 'edit.redo'`. Those checks are dead, because `undo.version` already changes (`packages/core/src/commands/undo.ts:52`, `:61`).
  - **Import:** `data.import` writes through `storage.mutate` outside a `Tx` (`packages/core/src/export.ts:107`). So it doesn't refresh at once and doesn't clear the undo stack; inverses recorded earlier can then overwrite imported rows (Q17).
  - **Shared flags:** `createdId`, `createdNote`, `submittedEntry`, `rowLeftAt` and `justShifted` (`store.ts:155-158`, `:441-442`, `:733`) are module variables shared between `notify` and `runNow`.
  - **Behaviour hard-coded as lists of ids:**
    - `STAYS_ON_SCREEN`/`TRASH_KEYS` (`:66-69`);
    - `lingersAfterEdit` (`:1182-1185`), where six ids are hard-coded and a new command lingers by default;
    - picker-kind maps (`:991`, `:1071`, `:1104`).
- **Canonical:**
  - A toast records the `undo.version` it was made for. Undo is offered only while that version is unchanged, and any undo or redo clears it.
  - `registry.run` returns the command's events and a `changed` flag, counted by a write counter in `inTx` and in every adapter write.
  - Commands carry metadata (`scope`, `effect`) that the store reads instead of id lists.
- **Migration:**
  1. Add the write counter and the returned events.
  2. Delete the shared variables and the id checks.
  3. Add the metadata to `defaults.ts` and amend ADR 013.
  4. Route import through a `Tx`.
- **Spec/ADR:** add to commands.md: "the toast's Undo undoes the action it names and disappears once that action is undone". Amend ADR 013.
- **Tests:**
  - E2E: complete, press ⌘Z, and the toast's Undo is gone;
  - unit: import refreshes at once;
  - core: every `task.*` command declares an `effect`.

### Category 4: accretion

#### R-30 `store.ts` is 1835 lines in one closure with 63 public members and no unit tests
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-15 (ADR 112, units 1–15 over two sessions; the last three by the owner's amendment): `store.ts` 1,835 → 295 lines, a composer of `apps/app/src/state/` modules (loading, selection, the entry row, pickers, lingering, the view editor, the screens, the quick filter, the panes, the command runner, the sidebar/header/notice, the menus, Settings) and `drag.ts`' drop targets, each with Vitest tests through `createTestStore` and each branch broken once; the review's unused members all gone (`selectView`, `isEditing`, `openTrash`, `undo`, `platform`, `export { CoreError }`); the three findings that waited for it closed (units 2, 3 and ADR 113). **Audited 2026-10-16:** left: the store's surface (`registry` and `editorChange` with no caller, `startRename` still in `store.ts`, Settings under eight names), carried by **R-86**; the dev hook's shape, by **R-107**; `apps/app/src/state/property-settings.ts` has no unit tests (review F2 of `0ec9ba0` deferred its two branches to this finding), carried by **R-122**. Done: `store.ts` composes `apps/app/src/state/*`, tested with `createTestStore`; ESLint `no-restricted-globals` on the state; the deferred tests of `trashCommands` (`menus.test.ts`), the runner (`runner.test.ts`), the pickers' `onPick` (`pickers.test.ts`), lingering's prune (`linger.test.ts`) and Settings' awaited move (`settings.test.ts`) exist.
- **Severity:** structural.
- **Evidence:**
  - **Fifteen sections in one closure:**
    - loading (`store.ts:161-325`);
    - derived state (`:327-429`);
    - the command runner (`:431-621`);
    - selection (`:623-654`);
    - entry (`:656-800`);
    - menus (`:802-832`);
    - pickers (`:913-1108`);
    - linger (`:1110-1251`);
    - drag (`:1253-1354`);
    - the view editor (`:1356-1474`);
    - Trash and Help (`:1476-1524`);
    - settings (`:1526-1758`);
    - the quick filter (`:1615-1651`);
    - panes (`:1764-1823`).
  - **DOM access:** `document.activeElement` at `:469-472`, and `document.addEventListener` at `:1250-1251`, never removed, with no dispose. So the store can't run in Vitest.
  - **Unused members:** `view`, `selectView`, `isEditing`, `openViewEditor`, `openTrash`, `openHelp`, `undo`, `toast` and `platform` are used by neither App.vue nor the tests (`:1826-1831`). `export { CoreError }` (`:1835`) has no importer.
  - **E2E back doors:** `context` and `refresh` exist only for E2E (`tests/e2e/support.ts:83`, `tests/e2e/refresh.spec.ts:13`).
- **Canonical:** an `apps/app/src/state/` folder of small modules. Each takes `{ core, clock, registry, isTextFocused }` and a shared reactive state, has no DOM access, and has Vitest tests against the SQLite adapter:
  - `commandRunner` (R-21);
  - `refresh` (R-23);
  - `selection` (R-27);
  - `entry`;
  - `linger`;
  - `pickers`;
  - `drag`;
  - `editor`;
  - `settings`;
  - `panes`.

  Domain logic leaves the store entirely (R-15). A dev-only test hook replaces the `__todos` back doors.
- **Migration:**
  1. Do this after R-21, R-15 and R-23.
  2. Split one section at a time, each with tests.
- **Spec/ADR:** an ADR for the app-state structure.
- **Tests:**
  - unit tests per module;
  - a cruiser rule that `state/` doesn't touch `document`.

#### R-31 Special cases patched on by literal value
- **Status:** done, 2026-10-14 (ADR 108; Q18's decisions 1–4 accepted in the decisions file, the setting's details by the owner in conversation). **Built:** `propertyForP` (`packages/core/src/property-for-p.ts`) is the one place `priority` is named (the read-time default; signature `literal-property-key` allows only it); `P` isn't offered without it (`needs`, checked by the registry and the shortcut sheet); the pane's field marks it `setWithP`; Q18's bug (an empty picker held every key) fixed at its class in App.vue, which holds a picker's or a row edit's keys only while it is drawn, closing a picker with nothing to show (also a value picker whose property is deleted elsewhere) and ending an edit whose row left (a third way in, WebKit only); the one-use `settingsSection` gone. Already gone before: the toast's hint by label, the `'hermes'` name (R-53). Then decisions 1, 2 and 4: the synced setting `p_property` (by id; `propertyForP` reads it), the "Set with P" switch in a property's panel (`property.setP`, [PROP-23]), and `P`'s command titled with its property's name (every title read through `commandTitle`). **Audited 2026-10-16:** done: `'priority'` only in `property-for-p.ts` (signature `literal-property-key`), the toast runs `edit.undo` with its version, `AGENT_DEVICE`; tests `property-for-p.test.ts`, `commands.test.ts` [PROP-23], `shortcut-sheet.test.ts`.
- **Severity:** debt.
- **Evidence:**
  - **`P` is wired to the key `priority`:**
    - `packages/core/src/commands/defaults.ts:312`;
    - `PropertyEditor.vue:56`, `:58`;
    - `store.ts:1104`.

    The spec says "or any property marked with a hotkey in its def" (`docs/spec/commands.md:49`), but `property_def` has no such column (`packages/storage/src/schema.ts:41-50`). Renaming the key breaks `P` (Q18).
  - **Toast hint by label:** `Toast.vue:13` decides the hint from `actionLabel === 'Undo'`.
  - **A device name in the app:** `store.ts:1808` has `who === 'hermes' ? 'Hermes'`.
  - **One-use wrapper:** `settingsSection` (`store.ts:1582-1584`).
- **Canonical:**
  - Hotkeys come from the property definition or the registry.
  - The toast carries a command id.
  - Device display names live in one map next to `app-info.ts` (see R-53).
- **Migration:** as above.
- **Spec/ADR:** a [PROP]/[CMD] edit, depending on Q18.
- **Tests:** a property with a hotkey shows it in its tooltip.

#### R-32 Radii and sizes bypass `tokens.css`; Tailwind is wired in but unused; stylelint never sees Vue files
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-15 (ADR 111: the owner chose from renders; one type scale of ten steps and five radii, roles naming steps, shadows and rings named; the token rule refuses anything but a role in a component, and the design test holds roles to steps). Before, in part, 2026-10-14. Done before: role tokens for font sizes, radii and the menu's shadow, with today's values (R-26's units). **Q19, Q20 done (ADR 109):** Tailwind removed with its reset kept verbatim as `packages/ui/src/styles/reset.css` (and its emitted theme variables); `@vue/test-utils` and `happy-dom` removed; Chip's `sr-only` keeps what Tailwind's added; the spec's token block is a link; every snapshot compared strictly, unchanged (the harness now photographs the settled page). **Left:** the type scale, radii and shadows, to choose with renders. **Audited 2026-10-16:** left: (a) colours are checked twice: `packages/ui/src/logic/design.test.ts` scans `.vue` and `.css` by regex as well as `.ts`, where the Canonical made stylelint the one checker; (b) a length is written in a component, `.qe-list`'s `max-width: 320px` (`EntryField.vue`), and its test reads it by regex over the CSS (`list-placement.test.ts`), deferred to this finding by review F1 of `803aa0a` (`e62c6c6`); both carried by **R-123**. One class per shared look: **R-64**; the stacking order: **R-83**. Done: stylelint on `.vue` with role tokens only, no baseline entries; `design.test.ts` holds roles to steps; Tailwind removed (ADR 109).
- **Severity:** debt.
- **Evidence:**
  - **19 raw radii:**
    - `Sidebar.vue:163`, `:257`;
    - `ViewHeader.vue:109`;
    - `App.vue:430`;
    - `ViewEditor.vue:588`, `:987`;
    - `ViewSettings.vue:274`, `:330`;
    - `TagSettings.vue:295`;
    - `PropertySettings.vue:460`, `:541`;
    - `PickerDialog.vue:177`;
    - `DragOverlay.vue:121`;
    - `HelpPage.vue:73`, `:83`;
    - `Chip.vue:47`;
    - `FilterPill.vue:24`;
    - `PropertyEditor.vue:91`;
    - `Toast.vue:28`.
  - **Sizes and shadows:** 14 font sizes with no scale. Shadows are built ad hoc (e.g. `DragOverlay.vue:56`, `:97`, `:123`; `TaskList.vue:613`).
  - **Tailwind:** it is imported (`app.css:3`, `:13-36`), but no utility class is used anywhere, while ADR 018:33 and `docs/spec/ui.md:12` say Tailwind reads the tokens.
  - **Stylelint:** `lint:css` covers only `packages/**/*.css`, so the 36 Vue `<style>` blocks are never linted. `postcss-html` is installed but unused, and `lefthook.yml:13` still says "when packages/ui gets Vue components in Phase 2". The colour rule is re-implemented as a regex test (`packages/ui/src/logic/design.test.ts:44-59`).
  - **Spec copy of the tokens:** `docs/spec/ui.md:14-26` has drifted. Dark `--row-sel` is `#232C3D` there and `#26324a` in `tokens.css:44`.
  - **Unused dependencies:** `@vue/test-utils` and `happy-dom` are imported nowhere.
- **Canonical:**
  - `tokens.css` defines radii, a type scale and shadows.
  - stylelint with `postcss-html` is the one enforcer for styles; the vitest scan stays only for `.ts`/templates.
  - The spec links to `tokens.css` instead of copying it.
  - Tailwind is either removed or used (Q19).
- **Migration:**
  1. Add the tokens.
  2. Replace the literals.
  3. Add the stylelint override for `*.vue`.
  4. Trim the spec block.
  5. Remove the unused dependencies (Q20).
- **Spec/ADR:** amend ADR 018 if Tailwind goes. Widen [UI-01] to radii and sizes.
- **Tests:** stylelint in `verify:quick`.

#### R-33 Dead code, stale comments and doc drift
- **Severity:** minor.
- **Evidence: dead code**
  - `packages/storage/src/tasks-view.ts:110-114` (`tasksViewJsonColumns`).
  - `packages/storage/src/schema.ts:8` (`SYSTEM_COLUMNS`).
  - `packages/storage/src/adapter.ts:16` (`InheritableField`).
  - `packages/core/src/context.ts:42` (`CoreOptions.weekStart`).
  - `packages/core/src/quick-filter.ts:20`. A probe shows "all tasks" never parses, so this can't be reached.
  - `packages/core/src/display.ts:7`, `:118` (a one-variant `kind: 'task'`).
  - `packages/core/src/views.ts:385-389` (compiles `MATCH_ALL` to get `'1'`).
  - `Toast.vue:6` (a `dismiss` emit that is never emitted).
  - `Icon.vue:11` (`grip`).
  - Nine ui exports with no outside importer (`packages/ui/src/index.ts`).
  - `store.ts:1647`.
  - The empty test file `packages/core/src/dates.test.ts` (0 bytes), hidden by `--passWithNoTests`.
- **Evidence: stale comments**
  - `packages/storage/src/adapter.ts:13`, `:66-70`.
  - `packages/storage/src/tasks-view.ts:14-22`.
  - `packages/core/src/tasks.ts:349-350` (two doc comments), `:437` ("Phase 3").
  - `packages/core/src/views.ts:83`, `:534` ("not deleted", against ADR 032).
  - `store.ts:90-94`, `:128-129`, `:542-543`.
  - `packages/ui/src/index.ts:1-2` (see R-16).
- **Evidence: docs**
  - ADR 020:45 says All tasks is ⌘8; [VIEW-15] says ⌘7, and ADR 031 isn't linked as amending it.
  - ADR 014:35 names `todos-agent` (ADR 027/029 say `cinnabar-agent`).
  - `docs/spec/data-model.md:61` says `default`; the schema says `default_value`.
  - `docs/spec/ui.md:114` names components that don't exist (DragGhost, DropLine, TagInput, Combobox, CommandPalette, ConditionRow, RuleRow).
  - [UI-28]: HelpPage, HelpText and LingerRing have no story.
  - ADR 042 says the map lives in `.cache/test-impact/`, but `scripts/test-impact/paths.ts:6` uses `~/.cache/cinnabar/test-impact`. The code is right.
- **Canonical:** delete the dead code, fix the comments, and correct the docs in one docs commit with ADR back-links. A knip/ts-prune check for unused exports would guard it.
- **Migration:** mechanical.
- **Spec/ADR:** corrections only.
- **Tests:**
  - a story-coverage test (every `components/*.vue` is used by a story);
  - drop `--passWithNoTests`.
- **Status:** done, 2026-10-15 (ADR 116, the owner's choices for decisions 3–4). Nine items were already gone when re-checked (ADR 116's context); the rest: the dead code removed and the docs corrected with dated notes and back-links (`960e2aa`, `5358114`); [UI-28] reads "drawn in a story, its own or a parent's", held by `tests/integration/stories.test.ts` (`componentsNoStoryDraws` in `scripts/test-impact/strict-snapshots.ts`, `8a78a89`); ui's barrels list only what the app imports, and knip's `includeEntryExports` is on for `packages/ui`, counted by `arch:check` (this commit). Core, filter and storage still hide unused exports behind their barrels: a proposal to the owner (`docs/progress.md`). **Audited 2026-10-16:** done, and its last proposal too: ADR 117 turned on knip's `includeEntryExports` for core, filter and storage (`knip.jsonc`); `tests/integration/stories.test.ts` [UI-28].

### Category 5: spec, ADR and code agreement

The smaller disagreements are listed with the finding they belong to: R-11 (chips), R-12 (counts), R-18 (`view.setFilter`), R-19 (theme, hint), R-25 ([UI-61]), R-26 ([CMD-01]), R-31 (`P`) and R-33 (doc drift). Two need a finding of their own.

#### R-34 Detail pane and bulk pane render the same fields differently
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-14 (ADR 068 decisions 4–5, accepted 2026-10-01): `DateFieldRow.vue` for both panes' dates (the bulk pane now shows "Today" with the star and a deadline in red, as the single-task pane), `Pane.vue` the one `complementary` pane (the help pane was a `region`), the labels already from `paneText` (R-01b); every end-to-end test finds a task pane through `taskPane`. **Audited 2026-10-16:** left: the detail pane writes its Tags row's label, tooltip and placeholder by hand (`DetailPane.vue:128`, `:136-137`) where the bulk pane reads `paneText('tags')`; carried by a line under **R-67**. Done: `DateFieldRow` in both panes, one `Pane.vue`, `taskPane` the one locator; `bulk.spec.ts` compares the panes' dates.
- **Severity:** minor.
- **Evidence:**
  - `DetailPane.vue:96-139` hard-codes the rows, with "Today" (`:60`) and "Add date" (`:99`).
  - `BulkPane.vue:38-42` renders store-built fields (`store.ts:1776-1789`). It has no "Today", labels the field "Due", and uses `Add ${label.toLowerCase()}`, which gives "Add do date".
  - The two panes are an `<aside>` (`BulkPane.vue:31`) and a `<section>` (`DetailPane.vue:65`), both named "Task details". The E2E tests find them three different ways.
  - Fixing the "Created" footer date is covered under R-55.
- **Canonical:** both panes render one field list from R-01's catalogue through a shared `DateFieldRow`, with the same landmark role.
- **Migration:** after R-01 and R-04.
- **Spec/ADR:** none (Q12).
- **Tests:** a pair of stories (single and bulk) showing the same values.

#### R-36 "Spec before code" isn't enforced for `apps/`, and the strict diff rule never runs
- **Status:** done, 2026-10-02. ADR 046 built the `commit-msg` hook and `isCode` (apps and the Tauri shell); CI now checks each commit against its own message (the decisions file's bug 8), and `docs/phases.md` describes the hooks as they are. **Audited 2026-10-16:** done: `isCode` covers `apps/` (`paths.test.ts`, `spec-check/lib.test.ts`, `cli.test.ts`); the `commit-msg` hook; CI checks each commit.
- **Severity:** structural (a CLAUDE.md non-negotiable is unenforced where most behaviour now lives).
- **Evidence:**
  - `scripts/spec-check/lib.ts:189-191`: `codeChanged` counts only `packages/**`, so a `store.ts` or `App.vue` change never needs a spec or ADR change.
  - Strict mode needs `CI` (`scripts/spec-check.ts:40`). `.github/workflows/ci.yml:3-5` runs only when started by hand, with an empty `SPEC_CHECK_BASE` (`:22`). Locally it is only a warning (`lib.ts:208-209`), so `visual-change:` ([UI-28]) is never an error either.
  - `lefthook.yml:20-21` runs it `--staged`, where these are warnings.
- **Canonical:**
  - Count `apps/*/src/**` as code.
  - Run the diff rule as an error in a lefthook `commit-msg` hook, where `no-spec-change:` and `visual-change:` lines are visible.
  - Keep the ID checks in pre-commit.
- **Migration:**
  1. Change the predicate.
  2. Add the `commit-msg` hook (`spec:check --diff-only --message-file {1}`).
- **Spec/ADR:** a small ADR, because it changes how a non-negotiable is enforced (Q21).
- **Tests:** `lib.test.ts` cases for `apps/app/src/store.ts`.

### Category 6: tests as a mirror of the architecture

#### R-38 The test chooser misses whole classes of change
- **Status:** done, 2026-10-02 (ADR 048, decisions 1–6). Every item under "Canonical" is built; the docs-only and retry parts of ADR 048 (Q23, Q35) are separate work. **Audited 2026-10-16:** done: `choose.test.ts` (literals, insertions, unmapped and unknown paths, stories), `analysis.test.ts` (a visual escape), `record.test.ts` (a failed run keeps the map; two tests on one line).
- **Severity:** structural (every pre-commit run depends on it).
- **Evidence:**
  - **Template literals (confirmed against the recorded map):** a hunk with no mappable old lines picks nothing for `.ts` (`scripts/test-impact/choose.ts:191-197`: "A .ts line without generated code … can't change what runs"). The recorded map for `packages/storage/src/tasks-view.ts` maps only `…[79,81],[87,87],[89,89],[94,94],[101,101],[104,104]…`, i.e. only lines with `${…}`. A change to line 95 (`created_at`) or 100 (`open_child_count`) runs no E2E test, not even [UI-10] in `tests/e2e/counts.spec.ts:6`. The same holds for every multi-line SQL string in core. `choose.test.ts:41-44` covers only types and comments.
  - **Pure insertions:** an insertion is judged by the two old lines around it (`choose.ts:125-128`). Inserting after a `}` or a blank line picks nothing.
  - **Paths outside the rules:**
    - `isAppCode` (`choose.ts:79-80`) and `SHARED` (`:71-75`) skip `tests/perf/dataset.ts`, which the app imports (`apps/app/src/dev.ts:26`) and `tests/e2e/layout.spec.ts:140` uses;
    - any unclassified path is dropped without a word (`choose.ts:170`): a new helper in `tests/e2e/`, `apps/app/public/*`, JSON or SVG.
  - **Visual tests:** `visual` is true only for `packages/ui/` paths (`choose.ts:134`). Stories render core strings (`CreatingTasksHelp.vue:6`, `Sidebar.vue:4`, `HelpScreen.story.vue:2`, `HelpPane.story.vue:2`), so a command title change in core skips visual tests. `checkEscapes` (`scripts/test-impact/analysis.ts:17-29`) sees only E2E, and `scripts/verify-commit.ts:73` folds a visual failure into "verify (see the log)", so a visual escape is never recorded.
  - **The map:** `scripts/test-impact/record.ts:71-87` writes `map.json` even when the run failed, so coverage stops at the failure. Files whose source map fails to load are dropped silently (R-24).
  - **Latent:** test ids are `sha1(file:line)` (`record.ts:54-56`), so two tests made in one loop would collide.
- **Canonical:**
  - An unmapped line counts for the smallest enclosing statement or expression (TS compiler API). Only AST-proven type-only nodes count as "can't change what runs".
  - Any file in `map.mappable` is app code, wherever it lives. An unclassified path runs everything, with the reason given.
  - `visual` comes from the story build's import closure (or at least includes `packages/core/src` and `packages/filter/src`).
  - The full run records failed steps by name, and a skipped-then-failed visual step is an escape.
  - The map is written only after a passing E2E step.
- **Migration:**
  1. Write failing chooser tests first (literal, insertion after `}`, `tests/perf/` change, unknown path, core change with stories).
  2. Implement the fixes.
- **Spec/ADR:** amend ADR 042.
- **Tests:**
  - the chooser tests above;
  - an `analysis.test.ts` visual-escape case;
  - a "failed run keeps the old map" test.

#### R-39 The same dataset and the same clock are built five-plus ways, and the fixture writes rows core never would
- **Status:** done, 2026-10-16 (its rest finished by R-103 of the 2026-10-16 review: one test core and its forms, one clock, one device, one option-id formula, `FIXTURE_TODAY` guarded by `fixture-date-literal`). Before: in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-02 (ADR 050). The seed lives in `@cinnabar/core/seed`, built through Tx; one property list and one `FIXTURE_TODAY` in filter; `fixedClock()`; the hand-built contexts and the reference date written as a literal in the places R-39 lists are gone (dates that are test data, like a task's do date, stay as they are); the app no longer imports `tests/`. Left: the store's literal `'hermes'` (R-53, which also builds the device names). **Audited 2026-10-16:** left: one way to open a test core and one clock (four factories in `testing.ts`, `makeCtx` in `tests/integration/fixture.test.ts`, `createContext` with `systemClock` in `tests/e2e/support/dataset.ts`, `testClock`'s start a second copy of `FIXTURE_TODAY`), carried by **R-103**, whose evidence matches HEAD. Done: the seed in `@cinnabar/core/seed`, built through Tx; `FIXTURE_PROPERTIES` shared; the cruiser rule `apps-never-import-tests`; `fixture.test.ts` checks the seed against what core writes.
- **Severity:** structural (Phase 4 import and sync tests need data that obeys core's invariants).
- **Evidence:**
  - **Raw row writers that bypass core:**
    - `tests/fixtures/dataset.ts:88-121`;
    - `tests/perf/dataset.ts:30-36`, `:58-65` (a different task shape).
  - **Rows core would never write:** "Old idea" (`tests/fixtures/dataset.ts:77`, `:103`) is deleted with no `deleted_at`, which `deleteTaskTx` always sets ([DATA-37]). `created_at` is never set.
  - **The "Paper mock" properties are defined six times, differently:**
    - `tests/fixtures/dataset.ts:18-24`;
    - `packages/core/src/testing.ts:47-60`;
    - `packages/filter/src/testing.ts:6-33`;
    - `packages/core/src/creating-help.test.ts:17-28`;
    - `packages/core/src/quick-entry.test.ts:6-18`;
    - `scripts/docs-gen/filter-grammar.ts:6-13`.
  - **Core contexts built by hand** instead of `createTestCore`:
    - `tests/integration/fixture.test.ts:16-19`;
    - `docs-examples.test.ts:22-23`;
    - `tests/perf/measure.ts:35-36`;
    - `evolu-adapter.test.ts:36`.
  - **"Today" repeated as a literal** in seven places (`packages/core/src/testing.ts:7`, `tests/fixtures/dataset.ts:7`, `packages/filter/src/testing.ts:52`, `tests/e2e/support.ts:29`, `counts.spec.ts:34`, `layout.spec.ts:140`, `tests/perf/dataset.ts:57`). The clocks disagree too (see R-04).
  - **Deterministic id formulas** are copied into the fixture (`tests/fixtures/dataset.ts:106`, `:113`); see R-55.
  - **The app imports from `tests/`:** `apps/app/src/dev.ts:25-29`. No cruiser rule covers it.
- **Canonical:**
  - One seed module in core (dev-only export) builds the fixture and the large dataset through core's Tx functions, and exports `FIXTURE_PROPERTIES` and `FIXTURE_TODAY`.
  - `filter` keeps a data-only property list that core reuses.
  - `createTestCore({ adapter, clock })` is the only context factory.
  - `fixedClock(today)` is the only frozen clock.
- **Migration:**
  1. Move the datasets.
  2. Rewrite them through Tx.
  3. Point `dev.ts`, the integration tests, perf and docs-gen at them.
  4. Delete the copies.
  5. Update `choose.ts` SHARED.
  6. Add a cruiser rule for `apps → tests`.
- **Spec/ADR:** a short ADR, because it changes where test data lives (Q22).
- **Tests:** every seeded row passes the checks command-written data passes (e.g. deleted ⇒ `deleted_at`).

#### R-40 Core tests pin the storage layout and run on a stand-in whose merge rules differ from Evolu's
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-02 (ADR 049), in four steps. Step 1: core tests and E2E read through core (`testing.ts` helpers, `storedTask`), rows only through `storedRows` for rules about rows, one `syncedChange`, guarded by two signatures. Step 2 done, 2026-10-02: the contract suite on both adapters; the stand-in behaves like Evolu (measured); both refuse unknown columns; the Evolu adapter checks every op before writing any. Step 3 done, 2026-10-02: `tasks.test.ts` and `commands.test.ts` also run on Evolu (`npm run test:evolu`, in the full run). Step 4 done, 2026-10-02: the sync harness (`tests/sync/`), [TREE-10] on it, the stand-in's simulated sync removed. **R-40 is done**; the stand-in's `columnHistory` goes with R-47 (Q25). **Audited 2026-10-16:** left: review F4 of `b5c785c` deferred `openEvoluNode`'s `dispose` to step 4, and it was never built: `packages/storage/src/evolu/node.ts` returns no way to close the Evolu instance, the harness's `close` (`tests/sync/harness.ts`) closes only the relay, and the contract suite and `openTestCore` never close what they open; carried by a line under **R-118** (which rewrites that function). The write side of `test-reads-storage` is R-102's. Done: steps 1–4 (`contract.test.ts` on both adapters, `test:evolu`, `tests/sync/harness.ts`), `columnHistory` gone.
- **Severity:** structural. **Before Phase 4:** yes; it is the foundation for Phase 4's tests.
- **Evidence:**
  - **Raw SQL reads of internal tables (about 25):**
    - `packages/core/src/commands/commands.test.ts:276`, `:292`, `:299`, `:320`, `:372`, `:377`, `:392`, `:400`, `:422`, `:513`, `:548-552`;
    - `packages/core/src/tasks.test.ts:11`, `:97`, `:108`, `:153`, `:165`, `:175`, `:230`, `:299`.

    They use three different "deleted" predicates (`isDeleted = 0`, `IS NOT 1`, `= 1`).
  - **Three identical `getTask` wrappers:** `tasks.test.ts:16`, `views.test.ts:26`, `commands/inbox.test.ts:33`.
  - **One adapter:** every core test runs on `createSqliteAdapter` (`packages/core/src/testing.ts:26`). Only one smoke test runs core on Evolu (`tests/integration/evolu-adapter.test.ts:105`).
  - **The SQLite stand-in differs from Evolu:**
    - It simulates sync with its own last-writer-wins (`packages/storage/src/sqlite-adapter.ts:137-149`).
    - An update of a missing row throws there (`:127`), while Evolu silently creates a partial row.
    - `updatedAt` semantics differ.
    - Evolu quarantines changes from a drifting clock or an unknown column; the stand-in doesn't.
    - [TREE-10]'s convergence test runs on SQLite replicas (`packages/core/src/cycles.test.ts:59-60`).
  - **E2E tests query internal tables too:** `edit-in-row.spec.ts:11-23`, `quick-entry.spec.ts:8-20` and `duration.spec.ts:6-16`. These are three `stored()` helpers with different SQL.
- **Canonical:**
  - Tests assert through core reads (`getTask`, `queryTasks`, `listTrash`) plus a few `testing.ts` helpers.
  - A shared adapter contract suite runs on both adapters: missing-row update, `isDeleted`, history, change notification.
  - Sync tests use two `evolu/node.ts` replicas with a local relay. SQLite stays for fast unit tests.
- **Migration:**
  1. Add the helpers.
  2. Codemod the raw SQL.
  3. Parametrise `createTestCore` by adapter.
  4. Run `commands.test.ts` on both adapters.
  5. Build the two-replica harness.
- **Spec/ADR:** an ADR naming the sync test harness; reword [SYNC-06] (`docs/spec/sync-security.md:26`).
- **Tests:** the contract suite itself.

#### R-41 E2E helpers are copied between spec files and have drifted; scripts parse the same things differently
- **Status:** done, 2026-10-02. E2E: one helper each in `tests/e2e/support.ts` (`mod`, `shownKeys`, `openApp`, `taskPane`, `pinAsView`, `listRowCount`, `storedTask`, `syncedChange`), and no spec asks `process.platform` or `__todos` (their signatures now at zero). Scripts: `scripts/lib/` holds paths (and the unit-test globs Vitest uses), git, spec IDs, medians and the report window; test ids have one builder, `testId` in `scripts/test-impact/runlog.ts`. Left: the app URL written out in `phase3.spec.ts:240` (with R-42's split of that file); `taskPane()` finds the detail and the bulk pane alike until Q12 gives them one landmark. Kept as one file, `support.ts`, rather than a `support/` folder: it is under the size limit and one file is one place. **Audited 2026-10-16:** done (`tests/e2e/support/` is now a folder, not the `support.ts` above): signatures `e2e-platform`, `e2e-app-handle`, `e2e-storage`, `git-outside-lib`; `scripts/lib/`; `runlog.test.ts`, `paths.test.ts`. Carried elsewhere: the typed dev handle (R-107), landmark locators (R-106), and a URL written by hand since (`tests/e2e/today.spec.ts:17`), a line under **R-106**.
- **Severity:** debt.
- **Evidence: E2E helpers**
  - The synced-write helper is copied: `tests/e2e/refresh.spec.ts:10-19` and `support.ts:80-89`.
  - The `window.__todos` cast is written six times.
  - The "pin as view" flow is written three times: `complete-subtasks.spec.ts:10-17`, `settings-views.spec.ts:7-15`, `sidebar-menu.spec.ts:11-19`.
  - `open()` with linger is written twice: `inbox.spec.ts:7-10`, `selection.spec.ts:7-10`.
  - The app URL is hard-coded at `counts.spec.ts:34` and `layout.spec.ts:140`.
  - `const mod = process.platform === 'darwin' ? …` appears in 26 spec files.
  - The task details pane is located three ways.
- **Evidence: scripts**
  - **Spec-ID regexes, three:** `scripts/spec-check/lib.ts:9-12`, `:15`; `scripts/test-impact/choose.ts:165`.
  - **"Is a test file", two:** `lib.ts:180-182`, `choose.ts:77`.
  - **"Docs only", three:** `choose.ts:76`, `analysis.ts:114`, `lib.ts:186-191`.
  - **Test-file globs, two:** `scripts/spec-check.ts:15` and `vitest.config.ts:5`.
  - **Test id and title** are built in `record.ts:53-54` and `runlog.ts:67-68`. They must match, and `resultsFromReport` has no test.
  - **Git wrappers, four:** `gather.ts:10-11`, `spec-check.ts:24`, `verify-commit.ts:24`, plus inline calls.
  - **Medians, three:** `analysis.ts:99-100`, `test-report.ts:21-24`, `tests/perf/measure.ts:21`.
  - **The 30-day window, three:** `test-report.ts:18`, `analysis.ts:40`, `verify-commit.ts:83`.
- **Canonical:**
  - **E2E:** a `tests/e2e/support/` folder (pages, db, keys) with:
    - `key()`;
    - `pane()`;
    - `pinAsView()`;
    - a typed `appHandle()`;
    - one `storedTask()`;
    - one `syncedEdit()`;
    - an `app` fixture with options.

    Only the fixture file stays SHARED for the chooser. A lint rule bans `process.platform` and `__todos` in spec files.
  - **Scripts:** `scripts/lib/` holds:
    - `specIds.ts`;
    - `paths.ts` (also imported by `vitest.config.ts`);
    - `testId.ts`;
    - `git.ts`;
    - `stats.ts`.
- **Migration:**
  1. Extract the helpers.
  2. Codemod the call sites.
  3. Add the lint rule.
- **Spec/ADR:** none, unless the "docs only" rule changes (Q23).
- **Tests:**
  - a round trip: the id `record.ts` builds equals the id `resultsFromReport` builds;
  - every `TEST_GLOBS` entry is in the vitest include.

#### R-42 Spec-ID tags that contradict the spec, and tests filed by phase
- **Status:** done, 2026-10-02. Q24: no struck look anywhere (`OutlineItem.completed`, the row's `struck`, `Linger.kind` gone); a status change ends a countdown ([CMD-33], bug 4), with the countdowns in `apps/app/src/linger.ts`; `counts.spec.ts` retagged [CMD-33]; ADR 036 corrected. Tests by module (`phase3.*` split), `parseDateInput`'s tests in core, `--passWithNoTests` dropped. The stories are built once and the fixed wait is gone (the story's load and mount are awaited). The ADR template asks to search the tests and code for the IDs an ADR amends. **Audited 2026-10-16:** done: no `phase3` files, the struck branch gone, `counts.spec.ts` [CMD-33], `dates.test.ts`, `scripts/visual.ts` builds once, the ADR template's step; review F4 of `d8f7879`'s test is `choose.test.ts` (malformed and unknown IDs).
- **Severity:** minor.
- **Evidence:**
  - **Tags that contradict ADR 036:**
    - `tests/e2e/counts.spec.ts:33` is tagged [UI-17] and still uses a linger URL and a 3000 ms wait. After ADR 036 it tests [CMD-33].
    - `packages/core/src/display.test.ts:135` tests "a task completed during this visit stays visible, struck through", which ADR 036 removed. **Suspicion:** the `completed` branch in `packages/core/src/display.ts:18-19`, `:111`, `:127` and the `struck` prop (`TaskList.vue:420`) are dead and kept alive only by this test (Q24).
  - **Tests in the wrong package:** core's `parseDateInput` is tested in `packages/ui/src/logic/rows.test.ts:57-80`, while core's `dates.test.ts` is empty.
  - **Files named by phase:** `tests/e2e/phase3.spec.ts` and `packages/core/src/phase3.test.ts` are grouped by phase, not by area.
  - **Visual run:** it builds the stories twice (`scripts/visual.ts:14` and `playwright.visual.config.ts:15`) and waits a fixed 150 ms per story (`tests/visual/stories.spec.ts:16`).
- **Canonical:**
  - Retag the tests, or delete them with the dead path.
  - Tests sit next to their module and are named by area.
  - Build the stories once.
  - Add a step to the ADR template: "search the tests for the IDs this ADR amends".
- **Migration:** mechanical.
- **Spec/ADR:** none.
- **Tests:** none.

### Category 7: readiness for Phase 4 (sync)

#### R-45 Built-ins are seeded on every start, and an older version demotes a newer one's built-ins
- **Severity:** structural. **Before Phase 4:** yes.
- **Evidence:**
  - **Seeding:** `packages/core/src/views.ts:117-134` `ensureBuiltinViews` writes every built-in row missing locally, all columns, `isDeleted: 0`. It runs on every start (`apps/app/src/store.ts:75`).
    - A device restored from the mnemonic starts with an empty database. It writes the seeds with fresh timestamps.
    - Those writes win last-writer-wins against the user's older edits and deletions of Today and the others, on every device.
    - ADR 032:11 ("a deletion sticks, also across devices") holds only if the row has already synced.
  - **Retiring:** `packages/core/src/views.ts:197-205` `retireOldBuiltinViews` sets `is_builtin: 0` on any built-in whose id isn't in *this* build's list. It runs on every refresh (`store.ts:76`, `:301`). The Mac, the agent and a cached PWA will run different versions, so the oldest device demotes the newest one's built-ins. ADR 032:17 considered only the other direction.
- **Canonical:**
  - Seeding is an account-creation event: only "create a new account" in onboarding ([UI-23]) writes seeds. Restore and later starts never do, and "no built-ins yet" means "not synced yet".
  - Retired built-ins are an explicit list shipped with the app. An unknown built-in means "newer than me" and is left alone.
- **Migration:**
  1. Move `ensureBuiltinViews` into account creation.
  2. Replace "not in my list" with "in my retired list".
  3. Apply the same rule to any future seeded synced row (ADR 035's home timezone).
- **Spec/ADR:** amend ADR 032 and reword [VIEW-02].
- **Tests:**
  - two replicas: A edits and deletes built-ins; B is restored empty and starts before syncing; A's changes survive;
  - a row with an unknown built-in id survives `retireOldBuiltinViews`.
- **Status:** done, 2026-10-12 (ADR 083): `startAccount(ctx, { created })` in core seeds the built-in views only into an account this device creates (`openStorage`'s `created`); `retireOldBuiltinViews` retires only `RETIRED_BUILTINS`; "Restore built-in views" also adds a built-in the account never had. Migration step 3 (any future seeded synced row, ADR 035's home time zone) is written into ADR 083 decision 4. **Audited 2026-10-16:** done: `startAccount` the one caller of `seedNewAccount`; retirement removed (ADR 090); tests `tests/sync/builtins.test.ts` [VIEW-02] on Evolu, `maintenance.test.ts`, `ordering.test.ts`.

#### R-46 "Has anything changed?" compares `max(updatedAt)` values, which misses synced changes
- **Status:** done, 2026-10-02 (ADR 057, [SYNC-03]): `StorageAdapter.onChange`, a counter (`max(rowid)` of Evolu's history; the stand-in counts writes). The suspicion was real, measured on two replicas: an offline edit stamped earlier than the newest change didn't fire the old signal; `tests/sync/change-signal.test.ts` covers it and a new sidebar group. `syncedChange` no longer calls `refresh()`. **Audited 2026-10-16:** done: `onChange` required on both adapters; tests `tests/sync/change-signal.test.ts` on Evolu, `contract.test.ts`.
- **Severity:** structural. **Before Phase 4:** yes.
- **Evidence:**
  - `apps/app/src/store.ts:313-325`: the signal is `max(updatedAt)` per table plus `count(*)` of tasks, compared as a JSON string.
  - Evolu stamps a received change with the *originating* message's time (`Db.js:836` in `@evolu/common`). An edit made offline earlier, or on a device whose clock is behind, arrives below the current maximum: nothing refreshes.
  - `sidebar_group` isn't in the signal at all.
  - The E2E "synced change" helpers call `todos.refresh()` themselves (`tests/e2e/support.ts:83-88`, `tests/e2e/refresh.spec.ts:13-17`), so the subscription path is never tested.
  - Spec: [SYNC-03] (`docs/spec/sync-security.md:16`), [UI-53] (`docs/spec/ui.md:70`).
- **Canonical:**
  - `StorageAdapter.onChange(cb)`, driven by a counter, not values:
    - on Evolu, a subscription on the history table's row count (**suspicion**: check its cost) or Evolu's own notifications;
    - on SQLite, its `_changes` table.
  - The app names no tables and no system columns.
- **Migration:**
  1. Add the method to both adapters.
  2. Delete `changeSignal`.
  3. Rewrite the E2E sync simulation to write and then wait for the UI, without calling `refresh()`.
- **Spec/ADR:** clarify [SYNC-03]: the adapter, not the app, says that data changed. The interface change belongs in the R-17 ADR.
- **Tests:**
  - two Evolu replicas: B edits offline at an earlier time, and A refreshes after sync;
  - a group created on B appears on A.

#### R-47 Cycle repair ([TREE-09]) doesn't work on the production adapter
- **Severity:** structural. **Before Phase 4:** yes.
- **Evidence:**
  - `packages/core/src/cycles.ts:73` uses `ctx.storage.columnHistory?.(…) ?? []`.
  - `columnHistory` is optional (`packages/storage/src/adapter.ts:73`). Only SQLite implements it (`sqlite-adapter.ts:171`).
  - So in the app every repair moves the task to the top level, while the spec says "last known non-cyclic parent" (`docs/spec/hierarchy.md:29`).
  - [TREE-10] is proven only on SQLite replicas.
  - Evolu keeps exactly this history (`evolu_history`, `Db.js:439`).
  - **Suspicion:** `cycles.ts:18` reads rows with no `ORDER BY`, and `:29` changes `parentOf` between repairs. With several cycles, the result may depend on row order, which can differ between replicas.
- **Canonical:**
  - `columnHistory` is required and implemented on Evolu over `evolu_history` (ids are blobs there).
  - The repair query is ordered by id.
- **Migration:**
  1. Implement it.
  2. Make the method required.
  3. Run the [TREE-09]/[TREE-10] tests on two Evolu replicas.
- **Spec/ADR:** none, unless the owner prefers to amend [TREE-09] (Q25).
- **Tests:** [TREE-09], [TREE-10] on the Evolu harness (R-40).
- **Status:** done, 2026-10-12 (ADR 086, Q25): the lowest id in a loop moves to the top level, last, writing its position only; live tasks read `ORDER BY id`, loops repaired in the order of the tasks they move, in one transaction (`taskPositionKey` sees the earlier ones); `columnHistory` and the stand-in's change log are gone, and the contract test refuses an optional adapter member; the repairing device shows a toast (`cycleRepairText`, `repairToast`). Tests: `cycles.test.ts`, `maintenance.test.ts`, `tests/sync/convergence.test.ts` (two loops on two replicas), `tests/e2e/sync-repair.spec.ts`. Still signed by the device until the "Invariants under sync" ADR (N2). **Audited 2026-10-16:** done, "still signed by the device" too (`repairContext`, `REPAIR_DEVICE`, `maintenance.test.ts`); tests `cycles.test.ts` [TREE-09], `tests/sync/convergence.test.ts` [TREE-10] on Evolu, `sync-repair.spec.ts`.

#### R-48 Restore and Delete forever write different columns, so a concurrent pair leaves a task that is visible and purged at once
- **Severity:** structural. **Before Phase 4:** yes.
- **Evidence:**
  - Restore writes `isDeleted`, `deleted_at` and `updated_by` (`packages/core/src/tasks.ts:383-387`).
  - Purge writes only `purged_at` (`:391-394`; `emptyTrashTx` `:397-401`).
  - Per-column last-writer-wins keeps both, which gives `isDeleted=0` with `purged_at` set. Then:
    - `tasks_v` shows the task (`packages/storage/src/tasks-view.ts:83`, `:105`);
    - `loadSchema` calls it gone (`packages/core/src/query.ts:85`);
    - export drops it (`packages/core/src/export.ts:19`).
  - [DATA-37] (`docs/spec/data-model.md:51`) has no invariant for this mix.
- **Canonical:**
  - Every lifecycle transition writes the full set (`isDeleted`, `deleted_at`, `purged_at`), as complete and reopen already do with `status` and `completed_at`.
  - One `lifecycle(row)` precedence (purged > deleted > live) is used by `tasks_v`, `taskState` and export.
- **Migration:**
  1. Restore sets `purged_at: null`.
  2. Purge re-asserts `isDeleted: 1` and `deleted_at`.
  3. Add the helper.
- **Spec/ADR:** add the invariant to [DATA-37].
- **Tests:**
  - two replicas purge and restore concurrently and converge to one valid state;
  - export agrees with what is visible.
- **Status:** done, 2026-10-12 (ADR 082): every lifecycle transition writes all three columns from `packages/core/src/lifecycle.ts` (`trashed`, `purged`, `revived`, `removedForGood`); every reader asks `taskIs`/`lifecycleOf` (gone for good, then the Trash, then live), `tasks_v` and about twenty task queries included; signatures `lifecycle-write` and `lifecycle-read`. The repair of a stored mix waits for the "Invariants under sync" ADR (it needs the `repair` signature, N2). **Audited 2026-10-16:** done, the stored mix's repair too (`repairLifecycleMixes`); signatures `lifecycle-write`, `lifecycle-read`; tests `tests/sync/lifecycle.test.ts` on Evolu.

#### R-49 Order keys collide when two devices append offline, and "insert between" then lands in the wrong place
- **Severity:** structural. **Before Phase 4:** yes.
- **Evidence:**
  - `generateKeyBetween` is deterministic, so two devices appending under the same parent get the same key (`packages/core/src/tasks.ts:113-122`).
  - `between` (`:111`) silently switches to "after a" when `a >= b`, so after a collision `{before: x}` lands after both twins ([CMD-22], [CMD-29], ⌥↑/⌥↓).
  - **Append strategies, five:**
    - siblings (`tasks.ts:113-122`);
    - SQL `max(order_key)` (`packages/core/src/views.ts:507-510`);
    - the in-memory last property (`tasks.ts:453-456`);
    - `groups.at(-1)` (`views.ts:563`);
    - literal `a${i}` keys (`views.ts:129`, `:186`), valid only up to ten built-ins.
  - **Duplicated sibling and sort code:**
    - `siblingNeighbour` (`packages/core/src/commands/defaults.ts:44-56`) recomputes siblings with a full query, next to `siblings()` (`tasks.ts:103`);
    - `packages/core/src/quick-entry.ts:32` re-sorts properties that SQL already sorted;
    - the fixture makes its own keys (`tests/fixtures/dataset.ts:81`).
  - Ties are at least ordered deterministically (`ORDER BY order_key, id`; `packages/core/src/display.ts:73`).
- **Canonical:** a core `ordering.ts` that every ordered table uses, with:
  - `compareOrder(a, b)` by (key, id);
  - `appendKey`;
  - `keyBetween(prev, next)`, which treats (key, id) as the position and adds a random jitter suffix;
  - `siblingsOf`.

  Seed keys come from `generateNKeysBetween`.
- **Migration:**
  1. Write the ADR.
  2. Extract the module.
  3. Route the five sites through it.
  4. Delete `siblingNeighbour`'s query.
- **Spec/ADR:** an ADR on ties and jitter (Q26); extend [TREE-05] (`docs/spec/hierarchy.md:20`).
- **Tests:**
  - a property test: two replicas append and insert-between concurrently, and order and placement are as intended;
  - eleven built-ins get valid keys.
- **Status:** done, 2026-10-11 (ADR 081): `packages/core/src/ordering.ts` makes every key (a suffix from the row's id, so no twins; `seedKeys` for built-ins) and every sort compares (key, id); twins are re-keyed before an insert between them; positions inside one `Tx` see its own writes (`siblingsOf`, `Tx.written`), which fixed OQ-20: several tasks indent, outdent, move and drag as one block in tree order. `siblingNeighbour`'s query is gone (`moveAmongSiblings`). The faster large seed didn't fall out (ADR 081 decision 7). **Audited 2026-10-16:** done: `ordering.ts`, signature `order-key-generation`; tests `tests/sync/order.test.ts` on Evolu, `ordering.test.ts`. An unreadable key is R-116.

#### R-50 Synced JSON values are read, changed and written back whole, so one of two concurrent edits is lost
- **Severity:** structural (the G6 problem from ADR 014, again). **Before Phase 4:** decide.
- **Evidence:**
  - `setting.inherited_fields` is one JSON map. `setInheritedTx` reads it, changes one key and writes the whole map back (`packages/core/src/settings.ts:38-42`).
  - **Multi-select values** are one JSON array in `task_prop.value`. Adding an option reads and writes the whole array (`packages/core/src/views.ts:353-360`; `packages/core/src/commands/defaults.ts:315-329`). Tags got rows of their own for exactly this reason (OQ-11, [DATA-24]); multi-selects didn't.
  - **The add paths disagree today:**
    - the drop/add rule reads the *effective* value, inherited options included (`views.ts:353-360`);
    - the row edit reads `__own` (`packages/core/src/quick-entry.ts:374-381`);
    - creation uses the typed props (`views.ts:449-451`).
  - **Inbox/Someday writes** are copied at `views.ts:339-342` (without `setFlagTx`'s live-task check) and `views.ts:439-441`, next to `tasks.ts:302-305`.
  - **`property_def.options`** is written whole, and the "option in use" check is local only (`packages/core/src/properties.ts:105-114`).
  - **Whole-row writes:**
    - `updateViewTx` rewrites every view column on every save (`views.ts:538-551`);
    - `renamePropertyKeyTx` rewrites five JSON columns per view (`properties.ts:74-81`).

    A save on one device undoes a pin, rename or filter change made on another.
- **Canonical:**
  - One setting row per inherited field, with a deterministic id (`inherited:<field>`).
  - Updates write only the columns that changed.
  - `addOptionTx`/`removeOptionTx` work on the task's own value.
  - Multi-select values become rows like `task_tag`, or the owner explicitly accepts last-writer-wins (Q27, Q28).
- **Migration:**
  1. Write the ADR.
  2. Add new setting keys, with a read fallback to the old map (the schema only grows).
  3. Add changed-columns-only writes.
- **Spec/ADR:** an ADR extending ADR 014's G6 decision; [DATA-12], [DATA-27], [DATA-31].
- **Tests:** two-replica tests for each case: concurrent `setInheritedTx` on different fields, concurrent option adds, and a view save racing a pin.
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-12 (ADR 084, ADR 087 unit f): every update writes only the columns it changes, in `Tx` (a view rename and a re-filter on two devices both survive); adding an option adds to what the task shows on every path. One setting row per inherited field (decision 5) built 2026-10-12 (`inheritedKey`, falling back to the old map; `tests/sync/settings.test.ts`). One row per chosen multi-select option (decision 6, ADR 087 unit f) built 2026-10-12: `task_option`, written through `writeOptionRows` (`packages/core/src/task-options.ts`), read by `tasks_v` and `storedValues`, existing lists moved by `repairOptionLists`; `tests/sync/options.test.ts`. **R-50 is done.** The rule's own flag write goes through `setFlagTx` (R-50's Inbox/Someday copy; the creation path sets flags on the new task, not a second writer). **Audited 2026-10-16:** left: a view save writes `name`, `filter` and `layout` always (`operations/views.ts`, `namedColumns`) and editors save the snapshot they opened with; no "a save racing a pin" test; carried by **R-110** (Q36). `updateProperty` removing an option while another device sets it has no two-replica test: **R-109**. Done: `Tx.changed`, one setting row per value, options as rows; tests `tests/sync/settings.test.ts`, `options.test.ts`, `views.test.ts` on Evolu.

#### R-51 Rules are checked only by the writer; sync and import can store data that breaks them
- **Status:** in part (the audit of 2026-10-16 found what is left; see its sentence at the end). It read: done, 2026-10-12 (ADR 087, ADR 088): repairs signed `repair` and repeated until clean (unit a); duplicate property keys (unit b, [DATA-39]); lifecycle mixes (unit d); unknown options shown and replaced (unit e, [DATA-12]); multi-select values as rows and the move (unit f, [DATA-40]); ADR 088 (2026-10-12): a type change racing a value write ([DATA-41]) and import through every check ([EXP-09]). **R-51 is done.** **Audited 2026-10-16:** left: the signature `repair-outside-maintenance` lists repair names by hand and misses `repairStatuses` (ADR 113), carried by **R-124**; settings read without the write's check (**R-111**) and order keys (**R-116**) are new instances of the class. Done: tests `tests/sync/keys.test.ts`, `old-type.test.ts`, `operations/import-checks.test.ts` [DATA-38]; import through every check. A merge import's "newer" compares rows' `updatedAt` written on different devices ([EXP-05] says so): Evolu's timestamps order writes across devices the same way, so this is ordering, which §4 rule 5 allows, not a leftover.
- **Severity:** structural. **Before Phase 4:** yes.
- **Evidence:**
  - **Unique property keys** ([DATA-11], `docs/spec/data-model.md:65`) are checked only locally (`packages/core/src/tasks.ts:451`, `packages/core/src/properties.ts:71`). Two devices can create the same key. **Suspicion:** `tasks_v` then gets two columns with the same name (`packages/storage/src/tasks-view.ts:68`), and one property's values are hidden.
  - **Type changes:** a type change converts stored values (`properties.ts:208-227`), while another device may still write old-type values. Values are checked only when written (`tasks.ts:199-231`).
  - **Import:**
    - It upserts raw rows with no validation (`packages/core/src/export.ts:91-105`), which bypasses [DATA-38], [DATA-11] and [DATA-05].
    - A merge import compares `updatedAt` strings from different devices (`:37`, `:96`) and rewrites whole rows.
- **Canonical:**
  - Readers tolerate data that breaks the rules: values are checked when decoded, and a bad one is "needs repair", never a crash.
  - Merged data gets deterministic repairs, as cycles do (e.g. the lowest id keeps a duplicate key).
  - Import runs every row through the same validators and writes only the columns that changed.
- **Migration:**
  1. Write an ADR, "Invariants under sync".
  2. Add a repair for each rule.
  3. Route import through validation.
- **Spec/ADR:** ADR plus spec rules for each repair (Q29).
- **Tests:**
  - two replicas create the same key;
  - a type change races a value write;
  - a merge import of a file containing a two-word tag is rejected.

#### R-52 Undo writes old values back blindly, and undone creations appear in the Trash
- **Severity:** structural. **The Trash part is a present bug.**
- **Evidence:**
  - **Blind inverse:** the inverse restores the captured columns, whatever their current value (`packages/core/src/tx.ts:56-67`, `packages/core/src/commands/undo.ts:48-55`). Under sync it overwrites another device's later edit.
  - **Old `updated_by`:** it also restores the old `updated_by`, which breaks [DATA-09] and makes the [UI-05] footer name the wrong device.
  - **Undone creations in the Trash:** undoing a creation writes only `isDeleted: 1` (`tx.ts:58`). `listTrash` lists every row with `isDeleted=1 AND purged_at IS NULL` (`packages/core/src/tasks.ts:417-433`). So every undone new task (Undo during the [UI-42] countdown included) appears in the Trash as "Deleted earlier" (`packages/ui/src/logic/format.ts:155`), against [UI-63] (`docs/spec/ui.md:103`). No test covers it.
- **Canonical:**
  - The inverse reverts a column only if it still holds the value the command wrote; otherwise it skips the column and reports.
  - The inverse is stamped with this device's `updated_by`.
  - Undoing a creation also sets `purged_at` (or a dedicated marker), so the Trash and export leave the row out.
- **Migration:**
  1. Fix the Trash part now.
  2. Make the inverse conditional in the Phase 4 design.
- **Spec/ADR:** extend [CMD-15] (`docs/spec/commands.md:102`) for concurrency; [UI-63] (Q30).
- **Tests:**
  - core: undo a creation, and the Trash stays empty;
  - two replicas: undo after a remote edit to the same field keeps the remote value.
- **Status:** done, 2026-10-12, with ADR 080 decision 7 built the same day (the `creation_undone` marker: a merge import treats an undone creation as missing, Q17). Unit (a): undo and redo build their writes when they run, and an undone creation is removed for good with the whole lifecycle set. Unit (b): `packages/core/src/undo-rows.ts` puts a row back only while it holds what the step left (by column group), signs it with this device, keeps a created task that changed or has a subtask left, and the toast says what was kept ([CMD-46]). **Audited 2026-10-16:** done: `undo-rows.ts`; tests `commands.test.ts` [CMD-15] [UI-63], `tests/sync/undo.test.ts` on Evolu.

#### R-53 The device label is hard-coded, so every device writes `mac-studio`
- **Status:** done, 2026-10-12 (ADR 091, [DATA-09], [UI-22], [CMD-48]): the label is `LocalState`'s, read once at start by `deviceLabel` (`packages/core/src/device.ts`), the platform's name until one is chosen, renamed in Settings → General or with ⌘K "Rename this device…"; `labelProblem` reserves `repair` and `hermes`; display names are `updatedByText` (ADR 087); `cinnabar:owner` and `window.__cinnabar` with no read of the old names (ADR 090); signature `literal-device-label`. The test is `device.test.ts` (two labels on one core, before and after a rename) rather than two app instances: the label is per device by construction (`LocalState`). **Audited 2026-10-16:** done: `device.ts`, signature `literal-device-label` (one reasoned exception in the seed); `device.test.ts`.
- **Severity:** structural. **Before Phase 4:** yes, before the first synced write.
- **Evidence:**
  - `apps/app/src/App.vue:64` falls back to `'mac-studio'`, and in production always uses it. It feeds `created_by`/`updated_by` ([DATA-09], `docs/spec/data-model.md:35`), the [UI-05] footer and repair attribution (`packages/core/src/cycles.ts:35-37`).
  - `store.ts:1808` maps `hermes` to "Hermes" in the app.
  - Two pre-rename leftovers from ADR 029 would become permanent:
    - the mnemonic is stored under `todos:owner` (`apps/app/src/storage.ts:7`), and becomes permanent once onboarding reads it;
    - `window.__todos` (`App.vue:66`).
- **Canonical:**
  - The device label is local-only state, chosen at onboarding ([UI-23]), stored through `LocalState` and read in one place.
  - Display names are one map next to `app-info.ts`.
  - Rename the key to `cinnabar:owner`, with a one-time read of the old key.
- **Migration:** these are Phase 4 entry tasks.
- **Spec/ADR:** an ADR on device identity, plus a [DATA-09] rule on where the label comes from (Q31).
- **Tests:** two app instances write different `updated_by` values.

#### R-54 A subtask created under a branch that another device deleted becomes a silent top-level task
- **Status:** done, 2026-10-12 (ADR 087 unit c, [TREE-18]): it goes to the Trash with the branch's `deleted_at`, its subtasks with it, and comes back with it; [TREE-11]'s completion case repairs nothing. **Audited 2026-10-16:** done: `repairs/orphans.ts`; tests `tests/sync/orphans.test.ts` [TREE-18] on Evolu.
- **Severity:** structural. **Before Phase 4:** decide.
- **Evidence:**
  - `deleteTaskTx` deletes the descendants it can see at that moment (`packages/core/src/tasks.ts:351-355`).
  - A child synced in later stays live with a deleted parent. `tasks_v` treats it as a root (`packages/storage/src/tasks-view.ts:84`), and `repairCycles` ignores it (`packages/core/src/cycles.ts:18`).
  - "Complete all" has the same snapshot problem (`tasks.ts:340-345`): a subtask added concurrently stays open under a done parent.
  - [TREE-13] and [TREE-16] (`docs/spec/hierarchy.md:39`) are silent.
- **Canonical:** a deterministic repair pass next to the cycle repair. For example, a live task whose parent is in the Trash joins that deletion, taking its `deleted_at`. The owner decides (Q32).
- **Migration:** write the rule, then implement it in `maintenance()` (R-23).
- **Spec/ADR:** a new TREE rule.
- **Tests:** two replicas delete a branch and add a child to it concurrently.

#### R-55 Ids, clocks and identity: formulas copied, local times used as identity, and a UTC date shown as local
- **Status:** done, 2026-10-12. The rest by ADR 093 (the owner's choices): `deleted_at` grouping a deleted branch and device clocks as sort keys are reasoned closes, named in `docs/architecture.md` §4 rule 5, with a test of the sort's tie-break (`display.test.ts`); the Mac app has a strict CSP (`scripts/lib/tauri-config.ts`, test `tests/integration/tauri-config.test.ts`), the relay's host to be added in Phase 4. Before: in part, 2026-10-12. Done: the id formulas (`packages/core/src/ids.ts`, pinned to literal ids on both adapters in `ids.test.ts`, signature `id-formula`; [DATA-21], [DATA-25] say they are permanent) and the footer date (ADR 073). Left, outside the scope the owner set: `deleted_at` as a branch's identity (with R-54's repair, ADR 087 decision 3), device clocks as sort keys, and the CSP (Phase 4, with the relay). **Audited 2026-10-16:** done: `ids.ts`, signature `id-formula`; `panes.test.ts`, `clock.test.ts`, `tests/integration/tauri-config.test.ts` [SYNC-18]; ADR 093. The relay in the CSP is R-117.
- **Severity:** debt.
- **Evidence:**
  - **Deterministic id formulas:**
    - copied outside core (`packages/core/src/tasks.ts:97-98` into `tests/fixtures/dataset.ts:106`, `:113`);
    - spread across files (`packages/core/src/settings.ts:5`, `packages/core/src/views.ts:91`, `packages/storage/src/evolu/adapter.ts:78`, `:83`).

    A changed formula splits rows across devices.
  - **`deleted_at` as identity:** equality on `deleted_at` identifies a deleted branch (`tasks.ts:353`, `:366`, `:423`, `:427`).
  - **Device clocks:** the Inbox sorts by `created_at` and the Logbook by `completed_at`, both from the device clock (`tasks.ts:140`, `:148`, `:163`).
  - **A UTC date shown as local:** the detail footer's "Created" date is `created_at.slice(0,10)`, a UTC date (`store.ts:1803`), against ADR 035's "UTC instants shown in local time". Between 00:00 and 05:30 in India it shows yesterday.
  - **No CSP:** Tauri's CSP is `null` (`apps/app/src-tauri/tauri.conf.json`, `app.security`), and the relay WebSocket arrives in Phase 4.
- **Canonical:**
  - one core `ids.ts` that fixtures import, with the formulas documented as permanent;
  - timestamps for display only, and an explicit deletion-batch id if R-54's repair needs one;
  - every instant formatted through R-04's local-date helper;
  - a strict CSP generated by `scripts/gen.ts`.
- **Migration:**
  1. Extract `ids.ts`.
  2. Fix the footer date.
  3. Add the CSP.
- **Spec/ADR:** a sentence in [DATA-21]/[DATA-25]; a CSP line in sync-security.md.
- **Tests:**
  - a snapshot of each id formula for fixed inputs;
  - the footer date under `TZ=Asia/Kolkata`;
  - the generated config has a CSP.

(R-29, R-35, R-37, R-43 and R-44 were merged into other findings while de-duplicating. The ids are left unused so that cross-references stay stable.)

---

## 3. Open questions for the owner

All of these were answered on 2026-10-01; see [2026-10-01-decisions.md](2026-10-01-decisions.md).

1. **Yes/no values (R-02).** How should a yes/no value read everywhere? Today:
   - chips show the property key;
   - the summary and tints show "yes"/"no";
   - core text shows "true"/"false";
   - rules accept only true/false.
2. **Durations in filters (R-02).** Should the filter language accept `1h 30m`, the form the app shows, or stay strict?
3. **"Next week" (R-04).** Should the picker's and quick entry's "Next week" follow the week-start setting, as the filter's `next_week` does?
4. **Property keys that shadow columns (R-06).** Should keys like `deleted_at` be rejected from now on? Does an existing one need a rename, and should ADR 035's future columns be reserved now?
5. **Raw SQL on rename or delete (R-08).** When a property's key is renamed or deleted, should views that use it only inside `sql:"…"` be listed, rewritten, or left to "needs repair"?
6. *(merged into Q28)*
7. *(merged into Q11)*
8. **⌘1-9 (R-12).** Should these follow the sidebar's visual order (groups in order), or creation order?
9. **Toast lifetime (R-14).** 6 s exists only in code. Spec it? And should hovering or focusing the toast pause it?
10. **New-task preview (R-15).** When a view's add rules can't make a new task match, should the view editor's "a new task gets…" show the rules worked out from the filter alone, or nothing (which is what creation actually does)?
11. **Grouping (R-15).** Can a view be grouped by a non-date field? Core accepts it, but the app silently ignores it.
12. **Labels (R-01, R-34).** "Due" or "Due date" in the panes? Should the detail and bulk panes have the same landmark role?
13. **View options button (R-19).** Should it run `view.edit`, with no key in its tooltip, or `view.editFilter` (`/`)?
14. **Storage errors (R-24).** Should a storage error at runtime (not a failure to open) ever replace the whole UI?
15. **Settings → Properties (R-25).** Should its list get ↑↓ like Views and Tags?
16. **Selection after removal (R-27).** Should one rule ("next, else previous") apply everywhere?
17. **Import and undo (R-28).** Should an import be one undo step? Should it clear the undo stack?
18. **`P` (R-31).** A hotkey column on property definitions, or change the spec to "the property keyed `priority`"?
19. **Tailwind (R-32).** It is wired in but unused. Remove it (amending ADR 018), or start using it?
20. **Component tests (R-32).** `@vue/test-utils` and `happy-dom` are installed but unused. Should we write component tests, or drop them?
21. **Spec-check strictness (R-36).** Should the spec/ADR diff rule become an error locally, in a `commit-msg` hook, and cover `apps/`?
22. **Seed datasets (R-39).** May `?seed=fixture` and `?seed=large` move from `tests/` into core, built through Tx functions? This changes the fixture's raw rows; for example "Old idea" gains a `deleted_at`.
23. **Docs-only runs (R-41).** Should a commit that changes only `docs/spec/` skip the background full run? ADR 042 §3 says yes; the fast tier treats it as selecting tests.
24. **Struck-through completed rows (R-42).** After ADR 036, does any path still show a completed task lingering struck through? If not, may the `completed` branch in `core/display.ts` and its test be deleted?
25. **Cycle repair on Evolu (R-47).** Implement "last known non-cyclic parent" from Evolu's history, or amend [TREE-09] to "top level"?
26. **Order-key ties (R-49).** Jittered keys, a tie-break by id, or both?
27. **Concurrent JSON edits (R-50).** Which synced JSON values may lose a concurrent edit (inherited-field settings, select options, view settings), and which need a row per value before Phase 4?
28. **Multi-select under sync (R-50).** Should multi-select values become rows like tags? When an option is added to an inherited multi-select, does the task keep the inherited options as its own (today's drop behaviour) or get only the new one (today's row-edit behaviour)?
29. **Duplicate property keys (R-51).** When two devices create the same key, which keeps it, and what happens to the other?
30. **Undo after a remote edit (R-52).** Skip the field and say so, or override the remote value?
31. **Device label (R-53).** Chosen at onboarding, or derived from the platform? Must labels be unique?
32. **Subtask under a deleted branch (R-54).** Should it follow the branch into the Trash, or become top-level? The same question for a subtask added while "Complete all" runs.
33. **Per-device sidebar.** Should `pinned`, sidebar order and sidebar groups be the same on every device, or per device (phone versus Mac)? They sync today.
34. **The agent's `complete_task`.** Should it complete the whole branch, as core does without a UI, or take a `subtasks` argument (ADR 044, `docs/spec/agent-api.md:28`)?
35. **CI retries.** `playwright.config.ts:27` retries once on CI. When CI takes over the full run in Phase 4, should ADR 042's "no retries hide flakes" apply there too?

---

## 4. Suggested order of work

Findings marked **★** should be done, or decided, before Phase 4 starts.

**Step 0: decisions first (no code).** Answer the open questions that block design: Q25–Q33, then Q10, Q11, Q16 and Q17. Each one that changes behaviour gets an ADR, per the owner's rule.

**Step 1: test foundations.** Everything after this relies on them.
- ★ **R-38** chooser holes. Write the failing chooser tests first. This one is independent and cheap.
- ★ **R-36** spec-check covers `apps/` (needs Q21).
- ★ **R-40** adapter contract suite and two-replica Evolu harness. R-45 to R-52 can't be tested without it.
- **R-39** one seed and one clock module (with R-04's `fixedClock`). Then **R-41** and **R-42**.

**Step 2: the app's spine.**
- ★ **R-21** single queue, with **R-24** error reporting alongside it.
- **R-22** pinned targets (depends on R-21).
- ★ **R-46** adapter change notification, then ★ **R-23** one refresh path (depends on R-46). **R-17** (the adapter ADR) goes with these two.
- **R-28** undo bookkeeping (depends on R-21). The stale-Undo bug can be fixed on its own right away.

**Step 3: move logic to core.** Each gets core unit tests.
- **R-05** raw-SQL bug fix. Independent; do it any time.
- **R-01** field catalogue, then **R-06** (needs R-01, and Q4).
- **R-02**, **R-03** and **R-07** value codec and types (needs R-01, Q1, Q2).
- ★ **R-04** clock and dates (needed by ADR 035, which Phase 4 schedules).
- **R-15** store domain logic to core (needs R-05). **R-16** ui/logic to core (needs R-10). **R-18** drop-rule validation (needs R-03).
- ★ **R-20** id-addressed operations layer, before `apps/agent`.
- **R-08**, **R-09**, **R-10**, **R-12**, **R-13** as they are touched.

**Step 4: sync correctness.** Each needs R-40's harness and its decision from step 0.
- ★ **R-45** seeding and retiring built-ins.
- ★ **R-47** cycle repair on Evolu.
- ★ **R-48** lifecycle columns.
- ★ **R-49** order keys (with the ordering module).
- ★ **R-50** JSON read-modify-write.
- ★ **R-51** invariants under sync and import.
- ★ **R-52** undo under sync. The Trash part is a present bug; fix it now.
- ★ **R-53** device label and owner key, before the first synced write.
- ★ **R-54** orphaned subtasks.
- **R-55**: the footer date and CSP now, the id module with R-39.

**Step 5: UI consolidation.** After steps 2 and 3.
- **R-30** split the store (after R-21, R-23 and R-15; one module at a time).
- **R-11** duplicated state, **R-19** read-only state, **R-27** `ListCursor`.
- **R-25** keyboard scopes (needs an ADR), **R-26** components, **R-34** panes (after R-01 and R-04).
- **R-14** timings, **R-31** special cases, **R-32** tokens.

**Any time:** **R-33** dead code and doc drift, as one cleanup commit.

### Dependencies at a glance
| Finding | Depends on |
|---|---|
| R-06 | R-01 |
| R-02 | R-01 |
| R-15 | R-05, R-01 |
| R-16 | R-10 |
| R-18 | R-03 |
| R-22 | R-21 |
| R-28 | R-21 |
| R-23 | R-46 |
| R-30 | R-21, R-23, R-15 |
| R-34 | R-01, R-04 |
| R-45, R-47, R-48, R-49, R-50, R-51, R-52, R-54 | R-40 |
| R-41 | R-39 |
