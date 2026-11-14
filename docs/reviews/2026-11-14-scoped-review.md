# Scoped review, 2026-11-14 (ADR 170)

Reviewed up to: `4f9318d8`

**The sweep** (`perf:sweep`, ADR 186 decision 4, as amended 2026-11-14: 500 ms at 4 times slower), run by the author alone on 2daa98d (the range's last product commit; the commits after it change docs only): passed in both projects, sweep-desktop 133 commands and sweep-phone 136, no main-thread task over 500 ms and none busy over 2 s (B-94), 24.4 min.

Range: `005f6c18..4f9318d8`, 77 commits. The product commits are the fixes of the Phase 6 whole-repo review (R-439–R-476, with their reviews' follow-ups), then the owner's findings of 2026-11-13 and 2026-11-14:
- bf1daf2, a8a2c02: [VIEW-21], each view's sidebar count (`countsByDefault`, `showsCount`, `layout_opts.count`).
- 836dbc5, d492091: ADR 206, a built-in field opens in Settings → Properties' panel (`BuiltinFieldPanel`, `builtinPropertyRows`).
- 20c0a00, 2dcfb08, f5875ca, 5abe044: the sweep keeps a profile; budgets at about twice what is measured ([UI-36] 300 ms; the sweep 500 ms).
- 0b37239, 8630fe1: [VIEW-18], a date group's heading names yesterday, today and tomorrow (`nearDayWord`, `formatGroupDate`).
- ae731b6, 5a5c9fa, 0c83fd5, 0277578: P2 ([UI-87] Settings' panels, [UI-85] Select, [UI-50] a row's long-press menu: `painted`, `rightClickWhenReady`); 18f8648: [UI-57] `.cm-trigger`.
- 182e34d, 2e04264, 3ca6efd, 040068f, bd65f1c: [CMD-29], the entry row opens where its view puts the new task (`newTaskPlace`, `state.landing`, `inDateGroup`).
- ba8dff3: Evolu 8.27.2; 2daa98d: the full run's test fix.

The concepts reviewed, each searched across the repo:
- **The near-day words and a date's day text:** `nearDayWord`, `formatGroupDate`, `formatRelative`, `formatPaneDate`, `formatDeletedAt`, `formatHeaderDate`, every `'Today'`/`'Tomorrow'`/`'Yesterday'` literal and `addDays(today, ±1)` in product code (`pickers.ts`, `completion.ts`, `reminders.ts`, `views.ts`).
- **Who formats a day for core's sentences:** `formatDayDate`/`formatShortDate` (now filter's), `dayDateFor`, every `formatDate` parameter in core (`ToastWords`, `series-words.ts`, `toasts.ts`, `destinations.ts`, `repeat-choices.ts`, `clickOutcome`), ADR 061.
- **Where a new task lands in a view, and the entry row's place:** `newTaskPlace`, `newTaskChanges`, `planNewTask`, `passedDown`, `parentAfter`, `editedGroups` (every caller), `previewDates`, `groupValueOf`, `groupOrder`, `createTaskTx`; the app's `whereEntryOpens`, `aboveTheLevel`, `inDateGroup`, `drawParent`, `onlyContext`, `state.landing`, the outline's `context`.
- **P2, painted before a phone screen or menu comes:** every `painted()` and `phoneScreen =`/`phoneBase =`/`detailOpen = true` in `apps/app/src/state`; `beforeMenu` on every `<ContextMenu>`; `rightClickWhenReady` (ContextMenu, `row-gestures.ts`).
- **A long-press selects no text:** every `user-select` in `packages/ui/src` and `apps/`; `.cm-trigger`.
- **A built-in field in Settings → Properties:** `builtinPropertyRows`, `BuiltinPropertyRow`, `selectedBuiltin`, `BUILTIN_PREFIX`, the cursor's items, `SETTINGS_FIELDS`; `CHIP_TEXT`, `INHERITED_TEXT`, `LOCKED_TEXT` against the commands they run (`settings.setBuiltinChip`, `settings.setInherited`) and `command-labels.test.ts`; the marker against quick entry's reading (`quick-scan.ts`'s `BUILTINS`, `slashField`, `fieldItems`).
- **A view's sidebar count:** `countsByDefault`, `showsCount`, `Seed.counted`, every `layout_opts` read, `countViews`, `minuteMoved`'s counts.
- **Reminders:** `notifyState`, `NotifyPermission` (every `'granted'`/`'denied'` test), `plan`/`shown`/`recheck`, `withdraw`, `leftoversWithdrawn` and the notifier's `startFresh`, `oneWaiting` against `changes.ts`' coalesced post and the runner (`hand-made-queue`), `SCHEDULE_LEAD_MS`, `reminderChanges`' callers, `openFromOutside`'s callers, `listen`.
- **One tick:** `minuteTurn`, `CLOCK_JUMP_MS`, `state.today =`, every `dayOf(`, the removed `createTodayTick`/`watchToday`/`watchDay`, remaining minute and day literals.
- **A timestamp read as an instant (R-459):** `isInstant`, `isInstantSql`, `TASK_TIMESTAMPS`, every read of `completed_at`/`deleted_at` straight from `task` (`listTrash`, `trashedBranch`, `emptyTrash`, `series-subtasks.ts`), ui's `formatDeletedAt`.
- **A date's word and its field (R-460), the day formatter (R-469), test clocks and done copies (R-451, R-472):** the hand-mapped forms `signatures.ts:275` lists, `toLocaleDateString`/`Intl.DateTimeFormat`/`WEEKDAY_NAMES[` in product code, hand-built `Clock` objects and `repeat_of:` rows in tests.
- **The budgets and the sweep's limit:** `LONGEST_TASK_MS`, `OWN_LONGEST_TASK_MS`, `BUDGET`, every `150 ms`/`200 ms` that names [UI-36] or the sweep in code comments, `docs/process.md`, `docs/reviews/prompt.md`, ADR 186, the backlog.
- **The chooser's retirement and the deploy gate (ADR 205):** references to `choose.ts`, `coverage.ts`, `record.ts`, the coverage map; `deployGate`, `fullRunPlanFor`, `deploy-relay.ts`.

Read first:
- The backlog: B-146, B-147, B-150, B-151, B-143, B-144, B-145 and the rest are open and not repeated here. R-479 is a reader the R-459 sweep didn't reach, not B-146 (the import's check).
- The 2026-11-13 report's findings: all done but R-443 (open, Phase 7, outside a scoped review) and R-463 (half done, its rest B-143). R-476's Status still calls OQ-27 the owner's to confirm; 18f8648 closed it (R-480).
- ADR 061, ADR 186 (decision 4 and its amendment), ADR 205, ADR 206; [VIEW-18], [VIEW-21], [CMD-29], [UI-36], [UI-50], [UI-57], [UI-63], [UI-83], [UI-87], [UI-106]–[UI-110], [PROP-04], [PROP-13], [PROP-17], [DATA-43]; the commit reviews in `.git/cinnabar/reviews/` for 0b37239 (its F2, a note, is R-478 here) and 2e04264/3ca6efd/040068f.

#### R-477 Core still takes a day formatter from the app, though R-469 gave the date display an owner below ui: ADR 061's own exit condition is met and the parameter stayed
- **Severity:** debt
- **Evidence:** ADR 061 (`docs/adr/061-commands-return-their-events.md:19`) passed `formatDate` into core only because the day formatter lived in ui, and says at `:47`: "R-04 gives date display an owner below ui: then `formatDate` needn't be passed in." R-469 (5bb9bf6) moved `formatDayDate` and `formatShortDate` to filter (`packages/filter/src/dates.ts`), which core imports, but kept the contract and wrapped it as the app's `dayDateFor` (`apps/app/src/toast-words.ts:7`). Every caller passes that one formatter over `state.today`: `toast-words.ts:10` (`ToastWords.formatDate`, `packages/core/src/commands/toast-words.ts:5`, read by `commands/toasts.ts:21` and `commands/series-words.ts:17`, `:38`, `:56`, `:71`), `state/panes.ts:92` (`repeatRow`), `state/repeat-picker.ts:39` (`skipHint`, `repeatPreview`, `packages/core/src/repeat-choices.ts:60`, `:81`, `:90`, `:101`), `state/repeat-builder.ts:58`, `state/linger.ts:103` (`destinationText`, `packages/core/src/destinations.ts:47`), `state/reminders.ts:123` (`clickOutcome`, `packages/core/src/reminders.ts:316`, `:331`). Six core entry points take a parameter with exactly one value, and their "today" is the app's `state.today`, where every other core read takes `ctx.clock`'s.
- **Canonical:** core formats a day itself, `formatDayDate(date, clock.today())`, as it already formats times (`formatInstantTime`); the parameter and `dayDateFor` go. The words stay core's, beside their states, as §3 says.
- **Steps:** drop `formatDate` from `ToastWords`, `repeatRow`'s options, `skipHint`, `repeatPreview`, `destinationText` and `clickOutcome`, each taking the clock (or a `today`) it already has or is given; delete `dayDateFor`; amend ADR 061's consequence line to say it happened; the tests that pass a formatter pass nothing.
- **Spec or ADR:** an as-built note on ADR 061; no spec change (the same words).
- **Guard:** the type: removing the parameter stops an old caller compiling; a signature `injected-day-formatter` (a `formatDate` parameter in `packages/core/src`) to keep it gone.
- **Status:** open

#### R-478 The near-day words have an owner, `nearDayWord`, and two formatters beside it in the same file still write "Today" themselves
- **Severity:** minor
- **Evidence:** 0b37239 made `nearDayWord` (`packages/ui/src/logic/format.ts:111-115`) the one source of "Yesterday", "Today", "Tomorrow" for the chips and the date groups' headings, and `docs/owners.md:24` names it so (8630fe1). In the same file `formatPaneDate` (`format.ts:10`, `date === today ? 'Today' : …`, read by the panes through `paneDate`, `:80`, and by the view editor's rule rows, `apps/app/src/state/editor.ts:49`) and `formatDeletedAt` (`format.ts:304`, `` date === today ? `Today ${…}` ``) decide and word the same day themselves. The commit's review raised the first as a note (its F2, "or leave it as is"); nothing records the choice. `apps/app/src/state/pickers.ts:81-82` and `packages/core/src/completion.ts:76` label date *choices* (what a pick inserts), a different concept, and are left out here.
- **Canonical:** `nearDayWord` for every day shown relative to today in ui logic; each formatter picks the words it shows (the panes and the Trash only Today, as now).
- **Steps:** `formatPaneDate` and `formatDeletedAt` ask `nearDayWord(date, today) === 'Today'` and take the word from it; no text changes.
- **Spec or ADR:** none.
- **Guard:** a signature for a near-day literal (`'Today'`, `'Tomorrow'`, `'Yesterday'` and `` `Today `` in `packages/ui/src/logic`) outside `nearDayWord`; the pickers' choice labels are outside its scope.
- **Status:** open

#### R-479 R-459's class outside `tasks_v`: the Trash and a series' subtask copy read a deletion or completion time raw, and ui tests for an instant its own looser way
- **Severity:** minor
- **Evidence:** R-459 made a completion or deletion time that isn't an instant read as not set ([DATA-43]), in `tasks_v` (`packages/core/src/tasks-view.ts:49-55`, `isInstantSql`) as in `isInstant` (`packages/core/src/clock.ts:109-113`, an exact `toISOString()` round trip); its review's F1 (785a4ae) checked `tasks_v`'s columns, not the readers of `task` itself. Two remain: `listTrash` (`packages/core/src/tasks.ts:526`) hands the Trash `textOrNull(r.deleted_at)`, any text; ui's `formatDeletedAt` (`packages/ui/src/logic/format.ts:302`) then checks it with `Date.parse` (allowed in `format.ts` by `clock-zone`), which takes `2026-11-14` or `Nov 14 2026`, so a text non-instant shows a time ("Today 01:00") in the Trash while every filter reads it as unset. `series-subtasks.ts:51` copies a done subtask's stored `completed_at` (`textOrNull`) into its done copy (`done-copy.ts:88`, `sub?.completedAt ?? tx.time()`), so a text non-instant is written again into a new row, where a number gets the step's time. [UI-63]'s comment on `formatDeletedAt` says the Trash shows nothing for "one that isn't" a time.
- **Canonical:** core's `isInstant` is the one test: `listTrash` returns `deletedAt: isInstant(v) ? v : null`, and the copy takes `isInstant(row.completed_at) ? row.completed_at : null` (so the step's time); `formatDeletedAt` drops its own check (null shows nothing, as now).
- **Steps:** the two reads in core; `formatDeletedAt` takes `string | null` from core and formats it; `trashedBranch`/`emptyTrash` keep the raw value, since they write it back unchanged (`purged`), which is right.
- **Spec or ADR:** none: [DATA-43] already says it.
- **Guard:** cases in `packages/core/src/timestamps-read.test.ts` for a text non-instant `deleted_at` (the Trash lists it with no time) and a done subtask's (its copy takes the step's time); extend that file's column check from `tasks_v`'s projection to every `SELECT … completed_at|deleted_at` from `task` outside the writers (a signature, `raw-timestamp-read`).
- **Lesson:** 1: the sweep searched the view's columns, not the idea's other readers.
- **Status:** open

#### R-480 The sweep's limit and [UI-36]'s budget changed; the process, the review prompt, a comment, the backlog and a Status line still give the old ones
- **Severity:** minor
- **Evidence:** 5abe044 amended ADR 186 to 500 ms at 4 times slower and emptied `OWN_LONGEST_TASK_MS` (`tests/perf/sweep.spec.ts:26`, `:47`). `docs/process.md:73` still says "a main-thread task over 200 ms fails, but a command with its own limit by name: Export, 400 ms"; `docs/reviews/prompt.md:108` tells this review to report "each command over 200 ms"; ADR 186 decision 4 (`:15`) still lists the three own limits as "today" above its amendment. f5875ca set [UI-36] to 300 ms; `packages/ui/src/logic/timing.ts:65` still reasons `BUSY_AFTER_MS` from "[UI-36]'s 150 ms", and B-56 (`docs/backlog.md:63`) still names "[UI-36]'s 150 ms (two)". R-476's Status (`docs/reviews/2026-11-13-architecture-review.md:341`) still has OQ-27 "the owner's to confirm"; 18f8648 closed it. `OWN_LONGEST_TASK_MS`, now `{}`, is read at `sweep.spec.ts:282` and `:308`: a mechanism with no user, kept on purpose by the amendment ("a command with its own limit" no longer exists) or not, unsaid.
- **Canonical:** ADR 186's amendment and [UI-36] are the facts; the process and the prompt name the threshold by the ADR, not a number (so the next change moves one line), and `BUSY_AFTER_MS`'s comment says why 1 s, not [UI-36]'s figure.
- **Steps:** reword `process.md:73` and `prompt.md:108` ("a command over the sweep's limit, ADR 186"); decision 4's "today" sentence marked as before the amendment; `timing.ts:65`'s reason; B-56's figure; R-476's Status; `OWN_LONGEST_TASK_MS` either removed with its two reads or kept with a line saying why (a limit of one's own stays possible, the owner's yes first).
- **Spec or ADR:** ADR 186's text, as above.
- **Guard:** a reviewer item: a commit that changes a budget or a limit greps its old figure across `docs/` and code comments (no check can tell a figure that names the budget from one that doesn't).
- **Status:** open

#### R-481 "At most one job of this kind waiting" is written twice by hand, and the second copy sits in a section module, not the runner
- **Severity:** minor
- **Evidence:** `apps/app/src/state/reminders.ts:156-166` (`oneWaiting`: a `waiting` flag set before `post`, cleared at the job's start), used for the plan (`:109`) and the window's recheck (`:151`); `apps/app/src/changes.ts:29`, `:43-51` does the same for the refresh (`changed`: `if (waiting) return; waiting = true; o.post(async () => { waiting = false; … })`). The runner owns how work is queued (`docs/owners.md:78`: `apps/app/src/runner.ts`, `enqueue`, `post`; guard `hand-made-queue`, which sees only `x = x.then(`, `scripts/arch/signatures.ts:240`). `service-worker.ts:26` and `phone-history.ts:70` keep `waiting` flags for other things (an update's state, an unanswered `go`), not a queued job.
- **Canonical:** the runner exports it (`postOnce(job, name)` or `oneWaiting`), beside `post`; `changes.ts` and reminders use it.
- **Steps:** move `oneWaiting` into `runner.ts` with its test (`runner.test.ts`: three calls before the turn run the job once; a call during the job posts another); `changes.ts`' `changed` and the two reminders' posts use it.
- **Spec or ADR:** none.
- **Guard:** the owners' row names it; a signature for a `waiting = true` followed by a `post(` outside `runner.ts`.
- **Status:** open

#### R-482 "This run has withdrawn what earlier runs left" is kept twice: the notifier's `fresh` and the reminders' `leftoversWithdrawn`
- **Severity:** minor
- **Evidence:** `apps/app/src/tauri-notifier.ts:19-25`: before this process first lists, schedules or withdraws, `startFresh` cancels everything and clears the kept keys (R-439), once (`fresh`). `apps/app/src/state/reminders.ts:46-57`: with the switch off, `plan` calls `withdraw` once a run (`leftoversWithdrawn`), whose `n.held()` (`:31-35`) exists to trigger the notifier's `startFresh`, after which the list it reads is always empty. One fact, "this run has cleared the leftovers", in two flags across the contract, the app's existing only because the `Notifier` interface (`apps/app/src/notifier.ts`) has no way to say "clear the leftovers" without listing. A second notifier (Phase 7's) has to reproduce the pairing to be right with the switch off.
- **Canonical:** the `Notifier` contract carries it: one method (`startRun()` or `withdrawLeftovers()`) the reminders call once, on the first plan whatever the switch, which the Tauri notifier implements with `cancelAll` and the kept keys' reset; its other methods no longer start fresh themselves, and `leftoversWithdrawn`'s branch goes.
- **Steps:** add the method to `Notifier`; call it from `plan`'s first run; drop `fresh`/`startFresh` from the three methods and `withdraw`'s use at off; `tauri-notifier.test.ts` and `reminders.test.ts` keep their cases (a leftover withdrawn with the switch off and on; an off refresh after that asks the OS nothing).
- **Spec or ADR:** none.
- **Guard:** the interface (a notifier without the method doesn't compile).
- **Status:** open

#### R-483 The built-in field panel's two boxes write out the titles of the commands they run, in ui, beside core's copies; the title check reads only `CommandButton`
- **Severity:** minor
- **Evidence:** `packages/ui/src/logic/fields.ts:26` `INHERITED_TEXT = 'Inherited by subtasks'` and `:28` `CHIP_TEXT = 'Show as a chip by default'` (moved there by 836dbc5), shown by `BuiltinFieldPanel.vue:40`, `:49` beside checkboxes that run `settings.setBuiltinChip` and `settings.setInherited` (`:38`, `:47`), whose titles are the same words, written twice more in core (`packages/core/src/commands/settings.ts:15` and `:18`'s undo label, `:22` and `:25`). The property's own boxes (`PropertySettings.vue:189`, `:194`) show the same constants. §3: a control's label that runs a command is the command's title, "not a command's title written again"; R-444 closed the same class for Notifications' button. `command-labels.test.ts` reads `<CommandButton>` tags only (`:30-37`, `:56-`), so a checkbox's text beside `run('…')` is a form it can't see (lesson 8).
- **Canonical:** the words once, in core beside the commands (each command's title and undo label from one constant, exported), and both panels take them from there (or from `commandTitle` of the command the box runs).
- **Steps:** export the two from `commands/settings.ts`, used for title and undo label; `fields.ts` drops its copies and the panels import core's; the aria-labels built from them as now.
- **Spec or ADR:** none.
- **Guard:** in `command-labels.test.ts`, a case built from the registry: no exported string constant in `packages/ui/src/logic` equals a command's title (`commandTitle`), so a copy fails whatever form shows it.
- **Lesson:** 8: the guard was built for the `CommandButton` form.
- **Status:** open

#### R-484 ADR 206's panel works out a built-in field's quick-entry marker in ui by a rule quick entry doesn't read, and its list and its cursor are derived apart
- **Severity:** minor
- **Evidence:** `packages/ui/src/logic/fields.ts:50`: `marker: /${f.quick.aliases[0] ?? f.word}`. Quick entry reads a `/field` by its label or an alias (`packages/core/src/quick-scan.ts:26`, `name: f.label, aliases: f.quick.aliases`; `quick-entry.ts:56`, `[f.name, ...f.aliases]`) and completes it as `/<label>` (`completion.ts:67`), never by `word`. For the fields with no alias (`deadline`, `inbox`, `someday`, `packages/filter/src/fields.ts:124`, `:126`, `:127`) the panel's marker parses only because each word equals its label lowercased. `fields.test.ts:18-` pins the literal markers, not that each one parses. Separately, the Properties cursor's items are `SETTINGS_FIELDS` by name (`apps/app/src/state/property-settings.ts:59`) while the rows drawn are `builtinPropertyRows()` (`SETTINGS_FIELDS.flatMap(builtinField ?? [])`, `fields.ts:47-48`): the same list derived twice, which agree while every name has a catalogue entry; `selectedBuiltin` is a plain `string`.
- **Canonical:** core's quick entry says a field's marker (`quickMarker(field)`: its first alias, else its label as `slashField` reads it, beside `BUILTINS`), and `builtinPropertyRows` takes it; the cursor's items are `builtinPropertyRows().map((r) => r.id)`, and the row's id is typed by the catalogue's names.
- **Steps:** add `quickMarker` in `quick-scan.ts`; `fields.ts` uses it; the cursor maps the rows; type `selectedBuiltin` and `BuiltinPropertyRow.id` as the catalogue's field name.
- **Spec or ADR:** none.
- **Guard:** a test built from `QUICK_FIELDS`: for each, `parseQuickEntry(`${quickMarker(f)} <a value of its type>`)` sets that field.
- **Status:** open

#### R-485 `newTaskPlace` composes a new task's dates a third way, beside the write and the summary line's preview
- **Severity:** minor
- **Evidence:** `packages/core/src/into-view.ts:52-61` (2e04264): the group a new task lands in is `shownDate({ ...passedDown(parent), ...editedGroups(values, null, clock) }, field)`, `values` the planned `NewTask` passed straight to `editedGroups`. The write takes `validatePatch({ status: 'open', ...input }).edits` first (`packages/core/src/tasks.ts:209`, `:215`); the summary line's preview `editedGroups(validatePatch(datesOf(planned.input)).edits, null, ctx.clock)` (`typed-tasks.ts:94`) and reads groups through `previewDates` (`typed-repeat.ts:89-94`). Three compositions of "a new task's own date groups", one without the write's check. *Suspicion, not confirmed by a test:* the own-over-inherited spread lets an own `null` (an add rule that clears an inherited date, in a task's pinned view grouped by that date) hide the parent's date, where `tasks_v` reads the inherited one (`tasks-view.ts:120-122`, [DATA-31]: its own value if set, else its parent's), so the entry row would open under "No value" while Enter's task lands in the parent's day. `newTaskPlace` is in no row of `docs/owners.md` (row 48 lists `newTaskChanges`, `makeNewTaskTx`, `planNewTask`).
- **Canonical:** one core function for a new task's own groups (`newTaskGroups(ctx, values)`: `validatePatch` then `editedGroups`), called by `createTaskTx`, `previewNewTaskRepeat` and `newTaskPlace`; its day read as `tasks_v` reads it (own, else what is passed down, per field), as `groupValueOf` does for stored rows.
- **Steps:** extract it from `createTaskTx`; the two readers call it; `newTaskPlace` merges inherited dates only where the own group is absent, not null-valued by a clear (or confirms the suspicion wrong with the test below); owners' row 48 names `newTaskPlace`.
- **Spec or ADR:** none: [CMD-29] says the row opens where Enter puts the task.
- **Guard:** a test in `views.test.ts` (or `entry.test.ts`) that, for each built-in view grouped by a date and a pinned view with a clearing rule, `newTaskPlace`'s group equals the group the task `createTask` makes there is listed under.
- **Status:** done (this unit): `newTaskGroups` (`tasks.ts`, the dates alone checked, then `editedGroups`) is the one composition, for `createTaskTx`, the summary line's preview and `newTaskPlace`; `newTaskPlace` reads the group as `tasks_v` does, its own date else what is passed down. The suspicion is disproved by its test (an inherited do date, a clearing rule: the group was already the parent's day), which now guards it; owners' row 48 names both.

#### R-486 "WebKit ignores an unprefixed `user-select`" is written at three places, and one place still has the unprefixed rule alone
- **Severity:** minor
- **Evidence:** 18f8648 found that WebKit (iOS, Safari, the Mac app's webview) ignores `user-select` without its prefix, and wrote the prefixed pair on `.cm-trigger` (`packages/ui/src/components/ContextMenu.vue:113-117`), as `PhraseWords.vue:36-38` and `TaskList.vue:497-498` have it. `packages/ui/src/styles/app.css:512-517` (`body.dragging, body.dragging *`: "no text selection" while a task is dragged, [UI-18]) has `user-select: none` alone, so in WebKit a drag by finger over the panes or the sidebar's names can still select text. The commit's sweep grepped `user-select` in `packages/ui/src` but looked only at menu triggers. stylelint runs on `.css` only (`package.json` `lint:css`), where `property-no-vendor-prefix` would refuse the prefix that is needed; the `.vue` copies carry its disable comment though nothing lints them.
- **Canonical:** one shared rule in `app.css` (a `.no-select` class, or a custom property set once) with the prefixed pair and one reasoned exception; the menu trigger, the tree, the phrase words and `body.dragging` use it.
- **Steps:** add it; replace the three pairs and the lone rule; the [UI-57] e2e check stays; one for a finger's drag over the pane if cheap.
- **Spec or ADR:** none.
- **Guard:** stylelint configured with `property-no-vendor-prefix`'s `ignoreProperties: ['user-select']` and a `declaration-property-value-disallowed-list`-style check (or a signature) that an unprefixed `user-select` appears only in the shared rule.
- **Lesson:** 1: the sweep's search found the instance; its class was drawn as "menu triggers", not "selection off in WebKit".
- **Status:** done (this unit): the `.no-select` class in `app.css` holds the prefixed pair once, with one reasoned exception, and `body.dragging` joins it (its lone unprefixed rule fixed); the menu trigger, the tree and the phrase's numbers use the class; signature `user-select-by-hand` refuses `user-select: none` anywhere else. TaskList's `max-lines` exception goes (the file is under its limit again); the baseline falls to 19.
