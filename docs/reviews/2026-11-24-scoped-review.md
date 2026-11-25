# Scoped review: ce0ea96a..22586ea9

Reviewed up to: `22586ea9`

- **The sweep** (ADR 186 decision 4): `npm run perf:sweep` passed on 22586ea (2 passed, 26.0 min). No command went over the sweep's limit.
- **The full run** of 22586ea passed (`verify:commit`, 10.6 min).
- **The arch baseline** went from 3893 to 3874 (−19).

**What the range touches.**
- ADR 229: the step's words read from its `ChangeSet`. This covers `step-words.ts`, `toasts.ts`, `toast-words.ts`, the drag's value hint, `keptKeys` and `groupValueAfter`.
- R-531's fix: `optionCounts` is now the one count.
- D67: a forward swipe reopens what Back closed (`phone-history.ts`).
- ADR 228: a view's icon. This covers `VIEW_ICONS`, `viewIconItems`, `setViewIcon`, `ComboboxPopover.vue`, `ViewIconButton.vue` and the menus.
- ADR 230: this device's values read from memory (`kept-copy.ts`, `oneWindow`), and the plan's reads made together.
- ADR 224 decision 1 and its amendment: the unlock trace, the request-stage measure (`request-trace.ts`, `scripts/lib/evolu-trace.ts`), the part workers (`trace-parts.ts`, `trace-part-worker.ts`, `trace-workers.ts`, `echo-worker.ts`) and their words (`wake-log.ts`).
- ADR 208 decision 15 and ADR 231: the shell ends a wake at 27 s, and a wake runs as the shell's call into the page (`background.rs`, `tauri-wakes.ts`, `state/wakes.ts`).

R-532 to R-535 are still open and are not repeated here. R-534 is partly fixed in this range, and R-543 covers it.

**Backlog check.** B-161's removal is backed by 87a1abf, which names it. B-172 and B-177 were narrowed to their tint parts. B-186 was reworded for ADR 231. B-194, B-195 and B-196 were added. Nothing was closed without its commit.

## Findings

#### R-536 Two watchers of an Evolu query's rows: `keptCopy` writes `watchRows` again
- **Severity:** debt. The same job is done twice, with two error paths, in one directory.
- **Evidence:**
  - **`watchRows`.** `packages/storage/src/evolu/adapter.ts:117-137` subscribes to the query and loads it once. The first rows it sees are the baseline. After that, a change in what `seen` makes of the rows tells the listener. A failed load also tells the listener.
  - **`keptCopy`.** `packages/storage/src/evolu/kept-copy.ts:16-55` is new in 89187ca. It does the same steps again: `subscribeQuery`, `getQueryRows`, `loadQuery`, the first rows as the baseline, and a change found by comparing the rows' JSON. Its difference is that it keeps the rows and shares one subscription among its listeners. A failed load is rethrown to the reader, and a separate `.catch` tells the listener (`:63`).
  - **What the move dropped.** Before 89187ca, kept values were watched through `watchRows` itself (`watchRows(evolu, keptValues, (rows) => JSON.stringify(rows), listener)`, the old `adapter.ts:202`). So the fix wrote a second copy of the watcher instead of extending the first.
- **Canonical:** one watcher in storage. Recommended: move `watchRows` into `kept-copy.ts`'s module, or into a small `watch-rows.ts`, and generalise it to "rows taken, then listeners told". `keptCopy` becomes a `watchRows` that also keeps the rows it takes. `adapter.onChange` stays a `watchRows` over the change counter. The load-failure rule is stated once: whoever waits on the load gets the error, and listeners are told.
- **Steps:**
  1. Give `watchRows` a `take(rows)` hook and one subscription shared by several listeners.
  2. Build `keptCopy` on it.
  3. Keep `kept-copy.test.ts` and the adapter's `onChange` tests unchanged as proof.
- **Spec or ADR:** none. This is ADR 230 as built.
- **Guard:** none by type. jscpd doesn't see this because the two differ in shape. A reviewer item is enough: one `subscribeQuery(` call per watcher module in `packages/storage/src/evolu/`.
- **Status:** fixed (watch-rows.ts: one watcher; `keptCopy` and the adapter's `onChange` built on it)

#### R-537 The trace's stages are written three times, and its parts twice; the wake log's module now also holds the trace's words
- **Severity:** debt. The copies are hand-written across three layers. The type checker only partly holds them together, and the duplication will grow with each new measure.
- **Evidence:**
  - **Storage.** `packages/storage/src/evolu/request-trace.ts:45-93` defines `DatabaseRequest`, `Delivery`, `ThreadGap`, `LockWait` and `Stages`. `packages/storage/src/evolu/web.ts:52-57` defines `CollectedTrace`.
  - **Core.** `packages/core/src/wake-log.ts:351-377` defines `TracedRequest` and `TracedStages`. Each has a comment saying it is storage's shape, "(storage's `DatabaseRequest`)" and "(storage's `Stages`)", and each writes every field again.
  - **The app.** `apps/app/src/resume-probe.ts:41-44` defines `CollectedStages`, a third copy of `CollectedTrace`. `state/wakes.ts:26` imports it from there.
  - **Why the type checker only partly guards this.** It checks storage's value against core's type where they meet (`store.ts:21`, `resume-probe.ts:253`). That catches a field core reads that storage dropped. It does not catch a field storage adds that core never words.
  - **The parts.** `StoredPart` (`packages/storage/src/evolu/trace-parts.ts:25`) is three of `DatabasePart`'s four names (`packages/core/src/wake-log.ts:239`), written again by hand. The comment says so ("core's `DatabasePart` but Evolu's route").
  - **Growth.** `wake-log.ts` went from 256 to 568 lines in this range. The additions are `TRACE_HOPS`, `HOP_WORDS`, `PART_WORDS`, `traceLines`, `TracedRequest`, `REQUEST_WORDS`, `CONTEXT_WORDS` and `stageLines`. That is a second concern (the unlock trace and the request stages) beside the wake log's steps.
- **Canonical:** storage's shapes, exported as types from `packages/storage/src/adapter.ts`. Core may read only that file of storage's (`.dependency-cruiser.cjs:28`), and it already takes `SyncStatus` from there (`wake-log.ts:6`, `sync-status.ts:3`), so this is the existing precedent for "what storage reports, worded by core".
  - Core's `TracedRequest`, `TracedStages` and the app's `CollectedStages` are deleted, and their users import storage's types.
  - `DatabasePart` becomes `StoredPart | 'passedPort'`.
  - The trace's words move out of `wake-log.ts` into a core module of their own (for example `trace-lines.ts`). The wake log keeps its steps, and `trace: (d) => d`.
- **Steps:**
  1. Move the type declarations to `adapter.ts`, and re-export them from `request-trace.ts` for the storage side.
  2. Delete the three copies and fix the imports.
  3. Split `wake-log.ts`.
  4. Run `wake-log.test.ts`, `resume-probe.test.ts` and `request-trace.test.ts` unchanged.
- **Spec or ADR:** none.
- **Guard:** the type itself, once there is only one, so a field added in storage is in front of core's words. Keep `wake-log-shell.test.ts` as is.
- **Status:** fixed (storage's shapes in `adapter.ts`, core's and the app's copies gone, `DatabasePart` = `StoredPart | 'passedPort'`, the trace's words in `trace-lines.ts`)

#### R-538 The trace's numbers and names are spread across four files; two of them are copies, and four of its waits sit outside `timing.ts`
- **Severity:** minor. These are repeated literals, and they don't follow the "Wait or time" row of architecture §3.
- **Evidence:**
  - **The ring's size, twice.**
    - `KEPT = 5_000` (`scripts/lib/evolu-trace.ts:35`) is the cap on each context's inserted ring.
    - `ENTRIES_KEPT = 5_000` (`packages/storage/src/evolu/request-trace.ts:150`) is the reader's default cap. It is now used only by tests: the one production caller passes `Infinity` (`web.ts:64`, "a cap here could split a request's entries").
  - **The contexts' names, three times.**
    - The inserted runtime writes `"page"`, `"database"`, `"coordinator"` and `"worker"` as literals (`scripts/lib/evolu-trace.ts:46`, `:55`), although the script imports `TRACE_KEYS`, `TRACE_NAMES` and `TRACE_CHANNEL` from `request-trace.ts` for the other names.
    - `TRACE_WORKERS = ['coordinator', 'database']` is at `request-trace.ts:26`.
    - Core's `CONTEXT_WORDS` keys (`wake-log.ts:386-390`) repeat them again.
  - **The waits.**
    - `TRACE_EVERY_MS = 300`, `TRACE_SETTLED_MS`, `DEVICE_WAIT_MS` and `TRACE_MAX_MS` are new in `apps/app/src/resume-probe.ts:28-32`.
    - `TRACE_COLLECT_MS`, from the same feature, went into `packages/ui/src/logic/timing.ts:187`.
    - `TRACE_EVERY_MS`'s comment says "three of the page's 100 ms ticks", but it is written as `300`, not from `PAUSE_TICK_MS` (`timing.ts:181`).
- **Canonical:**
  - The ring's size is one exported constant in `request-trace.ts` (beside `TRACE_KEYS`), which the script inserts. `requestTrace`'s cap parameter goes, or stays for tests only with no default that looks like the product's.
  - The contexts' names are one `TRACE_CONTEXTS` there. The script and `TRACE_WORKERS` read it. Core's words take their keys from storage's type (R-537), so a context without words won't compile.
  - The trace's waits go in `timing.ts`, beside `TRACE_COLLECT_MS`, with `TRACE_EVERY_MS = 3 * PAUSE_TICK_MS`.
- **Steps:** export the two lists, read them from the script and from core, and move the four constants.
- **Spec or ADR:** none.
- **Guard:** the `Record` keyed by the contexts' type, for the words. No new guard is needed for the rest. `timer-literal` already keeps literal waits out of `setTimeout`, and a reviewer reads where named waits live.
- **Status:** fixed (`TRACE_RING_SIZE`, `TRACE_CONTEXTS` keyed by storage's `TraceContext`, which core's words are keyed by; the reader's cap defaults to none; the trace's waits in `timing.ts`, `TRACE_EVERY_MS = 3 * PAUSE_TICK_MS`)

#### R-539 A choice group's heading is named twice: in ui for the list and the drag's hint, in core for "Already in …"
- **Severity:** minor. One label has two writers. Today they agree only because both read the option's label.
- **Evidence:**
  - **Ui.** `groupHeading` (`packages/ui/src/logic/rows.ts:227-232`) gives `'No value'` for `''`, else the option's label from `groupOptions`. The heading row, and so the drag's "Move into <heading>" hint (`apps/app/src/drag.ts`, `over.drop.heading.title`), read it.
  - **Core.** `task.dropOnGroup` (`packages/core/src/commands/tasks.ts:338-341`), new in 87a1abf, writes its own: `into.value === null ? 'No value' : valueText(into.property.key, into.value) ?? into.value`. It builds ADR 229 decision 4's "Already in P1: nothing changed." from that.
  - **The result.** The hint names the heading with ui's text, and the toast just after names it with core's.
- **Canonical:** core. The heading's name is a state's word, so architecture §3's "Spec-worded text" row puts it beside the group's owner (`group-drop.ts` or `grouping.ts`) as a `choiceGroupName(property, value, words)`, with the "No value" word written once. Ui's `groupHeading` calls it for a choice property's group and keeps `formatGroupDate` for a date's.
- **Steps:**
  1. Add the function in core and export it.
  2. Use it in `tasks.ts` and in `rows.ts`, through `RowOptions`, which already carries `groupOptions`.
  3. Write one test: for each option and for none, the list's heading and the "Already in …" message use the same text.
- **Spec or ADR:** none. This is [VIEW-18] and ADR 229 decision 4 as written.
- **Guard:** the test above, built from a real grouped view's options.
- **Status:** fixed (core's `choiceGroupName`, read by ui's `groupHeading` and `task.dropOnGroup`; a store test over a real grouped view)

#### R-540 Whether the app has one window reaches Evolu two ways, and the store imports Evolu's web module directly
- **Severity:** minor. One fact has two routes, and a wiring step skips the store's options.
- **Evidence:**
  - **The option and the global.**
    - `OpenEvoluOptions.oneWindow` (`packages/storage/src/evolu/open.ts:23`, read at `:95`) is the option.
    - On the web path, `openEvoluWeb` always replaces it with a module global, `{ ...o, oneWindow: oneWindowOnly }` (`packages/storage/src/evolu/web.ts:116`). `main.ts:21` sets that global through `oneWindow()` (`web.ts:33-36`).
    - So a caller of `openEvoluWeb` that passes `oneWindow` has it silently overwritten. The option is read only by the Node path and by tests.
    - `keepEvoluEvents` (`web.ts:25-29`, `:113`) is the same pattern. It predates this range, but `oneWindow` copied it.
  - **The store's direct import.**
    - `apps/app/src/store.ts:14` imports `collectTrace` and `evoluEventsSince` from `@cinnabar/storage/evolu/web` to build the slow-job logger (`:21`).
    - Every other device-specific thing reaches the store through `AppOptions` (`given.wakes`, `given.storage`, `given.jobCosts`).
    - The trace's other use, the resume probe, is wired in `App.vue:254` through `deviceResumeProbe`.
    - The store is now the one store module that names a concrete Evolu module. Every store test loads it.
- **Canonical:**
  - The app's open passes `oneWindow: host.oneWindow` in the options it already builds. `openStorage` and `joinAccount` in `apps/app/src/storage.ts` both call `openEvoluWeb`, so one helper there builds the options. `oneWindow()` and its global go. `keepEvoluEvents` can follow in the same unit.
  - The trace's collector and events come into the store through `AppOptions`, built in `App.vue` beside the probe, which already has them. `slowJobLogger`'s defaults (`state/wakes.ts:213-215`) then go.
- **Steps:**
  1. Add the option at the two `openEvoluWeb` calls and delete the global.
  2. Add an `AppOptions` field for the trace's collector and events, and pass it from `App.vue`.
  3. Drop the import from `store.ts`.
- **Spec or ADR:** none. This is ADR 230 as built.
- **Guard:** a reviewer item. A dependency-cruiser rule would refuse `apps/app/src/store*.ts` and `state/**` importing `@cinnabar/storage/evolu/*`, but no measured failure justifies a new rule yet.
- **Status:** fixed (`openEvoluWeb` requires `oneWindow`, the host's, through `openStorage` to the join and the erase; the global gone; the trace's collector an `AppOptions` field, `deviceTrace`, so the store names no Evolu module). `keepEvoluEvents` stays: it sets up the window's one set of deps, made once, which no open's options can change

#### R-541 The icon picker's title and placeholder are written in two places
- **Severity:** minor. The two openers of one picker carry two copies of its words.
- **Evidence:**
  - `viewIconPicker` (`apps/app/src/state/picker-props.ts:404-407`) has the title `'Change icon'` and the placeholder `'Icon'`.
  - `ViewIconButton.vue:17-19` writes `trigger-label="Change icon"`, `label="Change icon"` and `placeholder="Icon"` again.
  - Both differ from the command's title, `'Change icon…'` (`packages/core/src/commands/views.ts:76`), which ViewSettings reads through `titleOf` (`ViewSettings.vue:178`).
  - The rows are already shared (`viewIconItems`, e0e0ac7: "one maker of the icon list's rows"). The words are not.
- **Canonical:** ui `logic/icons.ts`, beside `viewIconItems`. Following the "Text several components show" row of architecture §3, it holds one `VIEW_ICON_PICKER = { title, placeholder }` that both openers read.
- **Steps:** add the constant and read it in both places.
- **Spec or ADR:** none.
- **Guard:** none beyond the one constant.
- **Status:** fixed (`VIEW_ICON_PICKER` in ui's `icons.ts`, read by both openers)

#### R-542 The wake's call into the page has two failure paths, and only one makes the call again; both are logged as "The wake failed"
- **Severity:** minor. 34640a9 fixed one instance of the failure, and the class has a second. In that case a wake is lost until the shell's 27 s end.
- **Evidence:**
  - **The path 34640a9 fixed.** In `call_page`, when WebKit's completion reports an error (`apps/app/src-tauri/src/background.rs:298-302`), the shell calls `not_ready`, which makes the call again when the page has asked meanwhile.
  - **The path it didn't fix.** `window.with_webview` itself can fail (`:322-324`). That path only writes a line. `called` stays `true` (`:195`), so the page's next `request_wake` sets only `asked_again` (`:442-444`), which only `not_ready` reads. The call is never made again, and the wake ends at 27 s as "ended".
  - **The log's words.** Both paths write the step `failed`. Core words that step as "The wake failed: <reason>" (`packages/core/src/wake-log.ts:109`), and [UI-113] defines it as a wake that failed. Here the wake goes on: the next lines can be "Reminders planned" and "Told iOS the wake is done".
- **Canonical:** one failure path for the call. Both errors go through `not_ready`. The line names a failed call, not a failed wake. This could be its own step, or `failed` with a detail that core words as the call's ("The call into the page failed: …; it is made again when the page asks"). The step list and `wake-log-shell.test.ts` move together.
- **Steps:**
  1. Call `not_ready(app, id)` in the `with_webview` error branch.
  2. Choose the line's words, and if needed add a step to `WAKE_STEPS` with its shell literal.
  3. Extend `wake-log-shell.test.ts` for the new literal.
- **Spec or ADR:** a [UI-113] line, if the words change.
- **Guard:** `wake-log-shell.test.ts` already holds the shell's step literals to `WAKE_STEPS`. Nothing tests the retry: the Rust code has no unit tests for `call_page`, so the reviewer checks it.
- **Status:** fixed (f5f2ae2e: both failures through `not_ready`, the step `unreached`; R-584)

#### R-543 R-534 is half fixed: `eventCounts` now shares the "name ×n" form for Evolu's events, but the range added five more inline "seconds with their unit"
- **Severity:** minor (R-534's class).
- **Evidence:**
  - **The part fixed.** b4be98e extracted `eventCounts` (`packages/core/src/wake-log.ts:158-162`), used by `busyDetail` and `shownDetail`.
  - **The part still open.** `busyDetail`'s step count, `×${took.count}` (`:174`), is still a second "×n" form. `shownDetail`'s local `s` (`:208`) is still there.
  - **The new copies.** The range added these instances of `` `${syncSeconds(…)} s` `` or `` `${…} s` ``: `:315` (`fast from …`), `:332` and `:333` (the trace's head), `:437` (`stageLines`' first line) and `:86` (`timeGiven`).
- **Canonical:** as R-534 says, one `seconds(ms)` and one `counted(text, n)` in `wake-log.ts`. If R-537 splits the file, they go wherever both modules can read them. R-534's fix sweeps the new lines too.
- **Spec or ADR:** none.
- **Guard:** as R-534: the lines' own tests.
- **Status:** fixed with R-534 (`seconds`, `secondsText`, `counted` in `wake-log.ts`, used by every line of the log and the trace)

#### R-544 A series' toast still names a date by its short word ("do moved to Sun 27 Sep") beside ADR 229's "Do date → Sun 27 Sep" (answered)
- **Severity:** minor. Two wordings of one change remain. Whether ADR 229 covers this toast is the owner's call.
- **Evidence:**
  - `seriesToast` (`packages/core/src/commands/series-words.ts:70-73`) writes `builtinName(ANCHOR_FIELD[…], 'word')`, so the toast reads "Repeats every week · do moved to Sun 27 Sep".
  - ADR 229 decision 1 names a built-in field "by its name as Settings shows it ("Do date")" for "the date keys and pickers".
  - `toastFor` shows the series' toast before a drop's words (`toasts.ts:138-139`, B-133). So a drop that moves a repeating task's date reads "do moved to", while the same date set by a key reads "Do date → …".
  - `fields.ts:109` was reworded in this range to keep `word` for "a series' "do moved to"", so the split is deliberate. ADR 229's list of steps names neither the repeat commands nor the series' words, and its principle ("whichever way it was made") would include them.
- **Canonical:** if the owner says ADR 229 covers it: the series' moved date is worded by `describeChange` ("Do date → Sun 27 Sep"), and `word` stays for quick entry. If not: ADR 229's decision 7 lists the series' words as outside it.
- **Spec or ADR:** an ADR 229 amendment either way, plus [UI-104]'s example if the wording changes.
- **Guard:** if it changes, `step-words.test.ts` gains a repeat case.
- **Status:** fixed (the owner, 2026-11-24, answering the question: ADR 229's amendment; the series' toast worded by the one describer, now `change-words.ts`)
