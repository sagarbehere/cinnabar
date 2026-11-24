# Scoped review, 2026-11-23, the third (ADR 170)

Reviewed up to: `ce0ea96a`
Sweep: perf:sweep on ce0ea96: passed (jobs over their ceilings only those excused by B-101: task.toggleComplete, task.delete, task.somedayYes on every task)

Range: `b3490460..ce0ea96a`, docs included. The product commits are:
- **B-192 (a key pressed in a picker's field that a key before it closed):** 25a81cc, 8c2208d.
- **The fixes for the second 2026-11-23 report (R-528–R-530):** 67ce6c1, 4e988ec, 840b317, d16bbb5 (visual baselines).
- **ADR 215's comment rule, as a ratchet:** 1d9a87d.
- **[CMD-13] (a single-pick list opens on its current value):** 0fde611, 8b3a32e.
- **ADR 223's second amendment (the database probed as the page is shown again):** bf2648d, d18b948.
- **Settings: the option's ×, a key as code (B-164, B-179's first half):** 7e4ae6a, e3d4ae9.
- **The drag's ghost and hint on a phone (B-179's phone half):** ce0ea96.
- **Docs only, read as context:** 80d6c37, b3316c2 (ADR 228, proposed: no code yet), ffc03ae, 08ef14c, b99ac77.

The concepts reviewed, each searched across the repo:
- **Keys queued behind a field that closed.** `keyTurn`'s `fromField`/`pressedIn`, `runKey`, `typingOverlay`. `keyTurn` has one caller (`state/commands.ts`).
- **The previous report's fixes.**
  - R-528: the test reads the page's notes and the Dates intro.
  - R-529: `COMPARE_WORDS`/`COMPARE_KIND` and `VALUE_PLACEHOLDERS`, each a `Record<FieldType, …>`. No other operator wording exists outside `builder.ts`.
  - R-530: `plannedMornings`, `Morning`, `todayMornings` and `morningsOf`. One `zonedInstant` exception is left.
- **The comment rule.** `history-refs.ts`, its registration in both ESLint configs, `rootCodeFiles`, the raise and its bold-status reading. Every history reference the range adds to a comment or test title was written before the rule went on (1d9a87d), so the baseline holds it.
- **The item a picker starts on.** `openingItem`, Combobox's `startRow`/`highlightStart`, and every `checked:` a picker's items set (`picker-props.ts`, `repeat-picker.ts`, `tags.ts`). They match [CMD-13]'s list: the group-by, a choice property's options, a view's group, the theme and the repeat. The move picker and a text property's list tick nothing, as the spec says.
- **The resume probe.**
  - The probe itself: `resumeProbe`/`deviceResumeProbe`, storage's `ping`, and `events.ts` (`eventRing`, `ringOutput`, `PAGE_PATH`).
  - Its wiring and timing: `keepEvoluEvents` (gated on `host.wakes`, as `deviceWakes` is), `windowEvery`, `PAUSE_TICK_MS` and `SHOWN_PROBE_MS`.
  - What it writes: `shownDetail` and the `shown` wake step. Also every other `setInterval`/`Date.now()`/`performance.now()` and the other "paused/hidden" measures (`job-measure.ts`'s hiding).
- **An option's users and the refusal's sentence.** `optionInUseText`, `optionUsers`, `propertyUsage`'s `optionCounts`, `storedValues`' `liveTasks`, `PropertyOptions.vue`, and `refusals.test.ts`'s `textCalls`.
- **Code inside a sentence.** `codeSpan`/`CodeText`, `HelpText`'s split, `.help-code` (moved to `app.css`), and every user-visible string with backticks. Only `keyTakeoverText`, `previewTypeChange`'s two texts, filter-help and removing-help are left, and each is rendered as code. Also the two filter messages changed to quotes.
- **Keeping a floating thing inside the window.** `ghostLeft`, `--overlay-edge`, `listPlacement` and every `Math.max(…Math.min(…))` clamp in ui.

Read first:
- **The backlog.** B-164, B-178 and B-192 were closed by the commits that fixed them. B-179 was narrowed to its deferred feature, and B-193 was added.
- **The second 2026-11-23 report's findings.** R-528–R-530 are all marked done, and each was checked in the code.
- **The design records.** ADRs 215 (its amendment), 223 (its second amendment) and 228. The spec rules [CMD-13], [CMD-28], [PROP-08], [PROP-24], [PROP-26], [UI-18], [UI-20], [UI-60] and [UI-113]. Architecture §6 and §7. Lessons 1, 6 and 8.
- **Checks.** No suite was run.

#### R-531 An option's users are counted two ways: the × and the count beside it read live tasks only, the refusal counts the Trash too, so the two can disagree under [PROP-26]'s "the same sentence"
- **Severity:** debt (one concept, two sources of truth. 7e4ae6a put them side by side, and the spec now promises that they agree.)
- **Evidence:**
  - **The refusal.** `updateProperty` (`packages/core/src/operations/properties.ts:246-247`) counts with `optionUsers` (`packages/core/src/properties.ts:61-65`). That calls `storedValues(ctx, p)` with no `liveTasks`, which reads "in the Trash too" (`packages/core/src/stored-values.ts:17-26`).
  - **The ×.** The count, the ×'s `aria-disabled` and its tooltip (`packages/ui/src/components/PropertyOptions.vue:25, 65, 70-71`) read `counts`. That is `propertyUsage`'s `optionCounts` (`packages/core/src/properties.ts:28-34`, `storedValues(…, { liveTasks: true })`), passed through `apps/app/src/state/property-settings.ts:47` and `PropertySettings.vue:221`.
  - **The result.**
    - An option held only by a task in the Trash shows "0 tasks" and an enabled ×. A press is refused with "“P1” is set on 1 task; change those first.", and no list shows that task.
    - With live and trashed holders, the tooltip says N and the toast says N + M.
  - **What the spec says.** [PROP-26] (`docs/spec/properties.md:20`) says that the tooltip gives "the same sentence" and that "its count of tasks beside it says the same on a phone".
  - **The tests.** No test puts an option's holder in the Trash (`packages/core/src/operations/properties.test.ts:186` is the refusal's only text test).
- **Canonical:** one reader of who holds an option, `optionUsers`' rule. The refusal is the data-protecting side: an option removed while a trashed task holds it would leave that task with an unknown id on restore ([DATA-12]). `propertyUsage`'s `optionCounts` comes from the same rule, so the ×, its sentence and the refusal can't differ.
  - If the Trash counts, the count beside the option says so: for example "3 tasks (1 in the Trash)", built in core beside `optionInUseText`.
  - Whether the Trash should count is the owner's choice: see the open question below.
- **Steps:**
  1. Settle the question.
  2. Give `propertyUsage` an option count per id from the same `storedValues` call `optionUsers` uses, or have `optionUsers` return the per-option map and the refusal read from it.
  3. If the Trash counts, word the count in core.
  4. Add a core test: an option held only by a trashed task, with its usage and its refusal agreeing.
- **Spec or ADR:** a [PROP-26] clause saying whether a task in the Trash holds an option, and the count's words if it does.
- **Guard:** the type. One function returns the per-option users that both the usage and the refusal read, so there is no second count to drift. Add a test with a trashed holder.
- **Open question:** does a task in the Trash keep an option from being removed? Today the refusal says yes and the Settings row says no.
- **Status:** done (the commit naming R-531): the owner, 2026-11-23: a task in the Trash holds no option. `optionCounts` (core, live tasks) is the one count; `propertyUsage`'s `optionCounts` and the refusal read it, `optionUsers` gone; [PROP-26] says so; task-options.test removes an option only a trashed task holds.

#### R-532 Keeping a floating thing inside the window is written twice, with two ways of knowing its sizes: `ghostLeft` reads a token, `listPlacement` keeps copies of a token and of the same 8 px edge
- **Severity:** minor (one job, two patterns. Sizes outside `tokens.css` go against the fixed point "No … sizes … outside `packages/ui/tokens.css`".)
- **Evidence:**
  - **The ghost.** ce0ea96's `ghostLeft` (`packages/ui/src/logic/drag.ts:12-13`) is `Math.max(edge, Math.min(x, window - edge - width))`. `DragOverlay.vue:26-27` reads its edge from the new token `--overlay-edge: 8px` (`packages/ui/tokens.css`) with `getComputedStyle`.
  - **The completion list.** `listPlacement`'s left (`packages/ui/src/logic/list-placement.ts:37`) is the same clamp. Its edge is the TS constant `LIST_EDGE_MARGIN = 8` (`:12`), and its width is `LIST_RIGHT_ROOM = 330` (`:14`), a hand copy of `--completion-max-width: 320px` (`tokens.css:208`) plus 10.
  - **A smaller mismatch in the ghost.** The ghost's CSS cap is `100vw - 2 * var(--overlay-edge)` (`DragOverlay.vue:81`), but `ghostLeft` is given `document.documentElement.clientWidth` (`:26`). Where a page scrollbar takes room (a desktop browser that shows scrollbars), a ghost at its cap overhangs the right edge by the scrollbar's width.
- **Canonical:**
  - One helper in ui `logic`, used by both: "a box `width` wide, wanting `x`, kept `edge` inside a window `w` wide". `ghostLeft` is that helper already.
  - One edge token, read from the drawn element as DragOverlay does now. The completion list measures its own width rather than copying the token, as the ghost measures its own.
  - The ghost's cap and its clamp use the same width: both the layout width, or both `100vw`.
- **Steps:**
  1. Rename `ghostLeft` to a general name (or keep it and call it from `listPlacement`).
  2. Pass `listPlacement` the list's edge and drawn width, measured in `EntryField.vue` (or wherever it is placed).
  3. Drop `LIST_EDGE_MARGIN` and `LIST_RIGHT_ROOM`.
  4. Make the ghost's CSS cap `calc(100% - …)` of a full-width overlay, so it uses the width the clamp uses.
- **Spec or ADR:** none.
- **Guard:** the one helper's unit test. Delete the size constants that copy a token (a size in a TS file in ui `logic` that equals a token is the reviewer's to catch, as no signature reads both).
- **Status:** fixed (`keptInside` in ui logic for the ghost and the completion list; the list measures its drawn width and reads `--overlay-edge`; `LIST_EDGE_MARGIN` and `LIST_RIGHT_ROOM` gone; the ghost's cap a share of the overlay, the width its clamp reads)

#### R-533 A sentence with code in it is joined into one string in core and split again in ui by its backticks, two ways: `HelpText` (every pair) and `codeSpan` (the first pair only, by the sentence's word order)
- **Severity:** minor (two encodings and two parsers of one idea. Today it is right only because each such sentence puts the key before the person's text.)
- **Evidence:**
  - **The sentences.** Core writes a key between backticks inside sentences that end with view names the person typed: `keyTakeoverText` (`packages/core/src/properties.ts:51-52`), and `previewTypeChange`'s `rawSql` and `grouped` (`:118`, `:126`).
  - **The two parsers.**
    - `codeSpan` (`packages/ui/src/logic/code-span.ts:6-9`) takes only the first backtick pair as code, because a view name may hold a backtick of its own. `CodeText.vue` renders it, and `PropertySettings.vue:167, 194-195` uses it.
    - `HelpText.vue:10` splits every pair, and reads `{keys:…}` outside them.
  - **What each depends on.** `codeSpan` is right only while the key comes first. A sentence that names a view before the key ("Calm `ones` uses `energy`"), or a second key, would show the wrong part as code. Nothing types that rule.
  - **An export kept for a test.** e3d4ae9 exported `keyTakeoverText` from core's entry point (`packages/core/src/index.ts:288`) only so a ui test (`code-span.test.ts:1, 15`) could check the split on core's real sentence.
- **Canonical:**
  - Core's sentence is data, not markup: `{ before, code, after }` (or a list of `{ text, code? }` parts). The key is a field of its own and the view names stay plain text.
  - `CodeText` renders those parts. `codeSpan`, the test-only export and the word-order assumption go.
  - `HelpText` keeps backticks for help content, which is the app's own text checked by [UI-60]'s test.
- **Steps:**
  1. Make `keyTakeoverText` and the two preview texts return parts, and carry them through `needsConfirmation` and the preview's type.
  2. Make `CodeText` take parts.
  3. Delete `code-span.ts`, its test and the `keyTakeoverText` export.
  4. Have the e2e test (`tests/e2e/settings.spec.ts`) read the `<code>` as now.
- **Spec or ADR:** none.
- **Guard:** the type. A sentence holding code can't be a plain string, so neither a third parser nor a sentence order can come back.
- **Status:** fixed (core's `CodeSentence`, `{ before, code, after }`, for `keyTakeoverText` and the type preview's two sentences; `CodeText` renders the parts; `code-span.ts`, its test and the test-only export gone)

#### R-534 `shownDetail` writes the wake log's two small forms again: a time with its unit, and a name with its count
- **Severity:** minor (repeated literals in one module; the new function made a local helper rather than one for the module)
- **Evidence:**
  - **A time with its unit.** `packages/core/src/wake-log.ts` writes `${syncSeconds(…)} s` inline at `:130`, `:131`, `:132` and `:202`. `${d} s` after a detail already in seconds appears at `:68`, `:74` and `:174`. bf2648d adds a private `s = (ms) => \`${syncSeconds(ms)} s\`` (`:160`) beside them.
  - **A name with its count.** `busyDetail` writes "label … ×n" when the count is more than 1 (`:130`). `shownDetail` writes the same form again for Evolu's events (`:158`).
- **Canonical:** in `wake-log.ts`, one `seconds(ms)` ("5.1 s", the non-breaking space inside) and one `counted(text, n)` ("x ×3", or "x" when n is 1), used by every line.
- **Steps:**
  1. Add both helpers.
  2. Replace the seven inline forms and `shownDetail`'s local `s`.
  3. Check that the wake-log tests read the same.
- **Spec or ADR:** none.
- **Guard:** none worth adding: one module, its own tests pin each line's text.
- **Status:** fixed with R-543 (scoped review 4)

#### R-535 `opLabel`'s comment says a time reads as a date does, but since 840b317 it has words of its own ("is at", "is at or before"); a second per-type test (`multi`) sits beside the new table
- **Severity:** minor (a comment that no longer describes the code, and a half-done table)
- **Evidence:**
  - **The comment.** `packages/ui/src/logic/builder.ts:87` says "a time reads as a date does: "is before 09:00"". `COMPARE_WORDS.time` (`:58-65`) differs from `date` in four of six words ("is at", "is not at", "is at or before", "is at or after").
  - **The second test.** `:89` still picks `has`/`has any of` by `type === 'tags' || type === 'multi_select'`, a second per-type classification beside `COMPARE_KIND` (`:70-85`), which R-529's fix made exhaustive for this reason.
  - **A history reference.** `:69`'s comment names "review F2 of 4e988ec". The ratchet's baseline holds it, but the comment lost its reason to it (ADR 215: the reason belongs there instead).
- **Canonical:**
  - The comment says that each kind of value has its own words, a time's as a moment of the day.
  - The list operators' words come from the same `Record<FieldType, …>` (a `list` kind, or a second exhaustive table), so a new list type can't fall to "contains".
  - `:69` says why the table names every type ("so a new type doesn't compile without its words"), without the review id.
- **Steps:** edit the two comments, and move `multi` into a typed table.
- **Spec or ADR:** none.
- **Guard:** the exhaustive `Record` for the list words too. The history-reference rule's ratchet drops `builder.ts` by one.
- **Status:** fixed (`opLabel`'s comment says each kind of value has its words; `contains` from the exhaustive `CONTAINS_WORD`; the table's comment keeps its reason without the review id)
