# Scoped review, 2026-11-20 (ADR 170)

Reviewed up to: `ed11486c`

**The sweep** (`npm run perf:sweep`, ADR 186 decision 4, as amended 2026-11-14), run by the author alone on ed11486c (HEAD; its code is the range's last), started at load 3: **passed** in both arrangements, 24 min. An earlier run on 087ee33, at load 27–41, failed on two things only. The four group commands (`view.foldGroup`, `view.unfoldGroup`, `selection.nextGroup`, `selection.previousGroup`) weren't swept; ed11486c fixed that with a context in Upcoming, grouped by its do date. `task.markProcessed` took 601 ms on the phone, and it passes at low load. Nothing from the sweep is reported here.

Range: `e7efbe14..ed11486c`, 68 commits, docs included. The vendored plugin's removal accounts for most of the 22,194 deleted lines. The product commits are:
- The fixes of the 2026-11-19 report, R-493–R-498, with their reviews' follow-ups (ade20cc, b0bf41e, 1bfb109, 354de09, e11e46c, bed9ef6, a57c757, 549b791, 814177a, cc4183e, ab794b2).
- ADR 212, views grouped by a choice property:
  - unit 1 (4846758, 7828c1a);
  - unit 3, a drop and a new task in a group (9f0b8a6, fe2f84b, 81a97fa, 43bf131);
  - the amendment's (a) (3e6f760);
  - (b), folds, counts and keys, then the screen reader's headings (aa39520, 6da78ea, bbcbcad, c15354b);
  - (c), the entry row's value (4db2ef0, f4126776);
  - (d) points 8–11 (415a7dd, db3282f, 68f696f, c861dee, 90d51e0, f0d3920, 81e7c90, 9a220a0, 32f3566, 5dd84fc).
- The bugs the tester found: B-170 (107dcf7, 59ca4b2), B-165–B-169 (cdae5a0, 19edfdd, dceed9d), B-171 (07800f2).
- B-160, the queue's `within` (043eabb, 610f725, d94d325).
- Option labels unique within a property (47fc8b8, 859c973).
- The notifications plugin at 0.5.0-rc.17, without the vendored copy (51bc871, 8cbb6ba).
- Test timeouts (B-73: 1e6bf7c, 5478fba, 5ec28a7; fdb7c3e), and the sweep's group context (ed11486).

The concepts reviewed, each searched across the repo:
- **A view's grouping and its readers:**
  - `GroupBy`, `groupingOf`, `listGroupingOf`, `groupPropertyOf`, `groupFieldOf`, `storedGroupField`, `groupsByProperty`, `groupOrderOf`, `fullGroupOrder`, `groupOrderIn`, `groupByWords`, `regroupedText`, `groupLabel`;
  - every caller in core, ui logic and the app: `hasGroups`, `headingDrops`, `emptyHeadingsOf`, `groupRowsOf`, `newTaskPlace`, the view editor's `groupOptions`/`groupOption`/`groupingOfOption`/`groupOrderChoices`, the `group-by` picker, `setViewGrouping`, `view.groupBy`;
  - `renameKeyInViews`, `previewTypeChange`'s grouped views.
- **A row's group:** `groupColumns`, `groupReader`, `group_value`, `taskGroup`, `groupValue`, `lingeringGroups`, `rowKey`/`groupOfKey`/`keyPart`/`TIME_SECTION_KEY`, `domIdOfKey`.
- **Group headings:** `ListRow`'s heading, `groupHeading` (rows and cursor), `groupHeadingAt`, `headingRole`, `groupAbove`, `isEmptyGroup`, `GroupHeading.vue`, TaskList's heading branch, the preview's `previewRows` and `.pheading`.
- **A drop into a group:** `groupDropOf`, `intoGroup`, `undroppedAbove`, `decide`, `writeGroupValue`, `groupDropText`, `dropTasks`'s `into`, `task.dropOnTask`, `task.dropOnGroup`, `listDropAt`, `emptyGroupDrop`. Measured against the inheritance owners (`inherited-under.ts`, `passedDown`, `own-values.ts`, `tasks_v`).
- **A new task in a group:** `entryGroupValue`, `newTaskParent`, `withEntryGroupValue`, `typedIn`, `newTaskInputAt`, `newTaskValues`. The app's `entryGroupAt`, `reopenedGroup`, `taskGroupIn`, `drawnGroup`, `entryGroupOf`, `inGroupOf`, `inGroup`, `entryGroupValuer`, and the summary line's `quickSummary`.
- **A deleted option:** every `options.some((o) => o.id === …)` and `known.has`, measured against `values.ts`'s `knows`, `namesUnknownOption` and `knownOptions` ([DATA-12]).
- **Group folds and counts:**
  - `ViewFold.groupMode`/`groups`, `isGroupFolded`, `changedFold`, `keepFold`, `foldGroup`, `selectionAfterFold`, `besideGroup`, `firstOfGroup`, `unfoldGroup`;
  - the heading's `count` against `Outline.count` and the header's count, `countInGroups` against `shownBelow`, `shownInGroup`, `chipsInGroup`, `openChipLabel`.
- **Option labels:** `optionLabelsProblem`, `looseLabel`, `findOption`, `withNewOption`, `createProperty`/`updateProperty`'s label handling, the import's checks.
- **The queue's `within`:** `jobsWithin`, `post`'s chain, `typeAhead`'s three dispatches, its only caller.
- **The notifications plugin at rc.17:** every `startRun`, `cancelAll`, `allow-cancel-all`, `withdrawOnce`, the Cargo pin, the JS package's version, the comments that named rc.16's behaviour.
- **R-493–R-498, checked whole:** `WAKE_STEPS`, `wakeEntryText` (gone), `generate_handler!` (one list), `shell_files.rs` (every `app_data_dir`, `NotFound`, `.next`), `WindowMessage.vue`, `NativeOs`/`NATIVE_OS`, `Host.saveDialog`/`removingHelp` (no `NotifyOs`, `macApp` or `NOTIFY_OS` left), `cleared-question.ts`, the file-local size limits (App.vue 512, TaskList.vue 501, and the `suppressions` reader that counts them).

Read first:
- **The backlog.**
  - B-157, B-159, B-160 and B-165–B-171 left with the commits that did them (51bc871, 043eabb, dceed9d, cdae5a0, 107dcf7, 07800f2).
  - B-161–B-164 and B-172–B-180 are the tester's open notes and aren't repeated here.
  - Two triggers passed without action. B-60 ("rename one when either is next touched") had both its `EntryRow` types, `rows.ts` and `state/entry.ts`, grow by 100+ lines in this range. B-140 ("add one with the file's next change") had `reminders.ts` change in a57c757. Both are still open, so neither is repeated here.
- **The 2026-11-19 report:** R-493–R-499 are done whole. R-499 is moot now: the patch and `vendor/` are gone, and with them what its check would hold.
- **The design records:** ADR 212 with its amendment and *As built*, ADR 053's amendment, ADR 200's rc.17 note; [VIEW-18], [TREE-06], [CMD-29], [CMD-42], [CMD-55], [UI-04], [UI-10], [UI-21], [UI-43], [PROP-02], [PROP-17], [PROP-20], [DATA-12], [DATA-13]; lessons 1, 3, 6, 8 and 9.
- **Checks run here, read-only:** `npm run arch:check` stayed within the baseline: 17 violations (one fewer than the last report), 161 lines or points over the size limits, 16 duplicated lines. `group-drop.test.ts`'s case names were read; no test was run.

#### R-500 A drop into a group works out inheritance a third time, by hand, and the same class has had three fixes in this range
- **Severity:** debt
- **Evidence:**
  - Owner: `docs/owners.md` names the owners of "own and inherited values; what a child of a task inherits":
    - `own-values.ts`, "the one reader of tasks_v's own-value and source columns outside core's projection and decoding";
    - `inherited-under.ts`, "`tasks_v`'s rule in code (ADR 158)", which "a test holds equal";
    - `passedDown` (`packages/core/src/into-view.ts:382`).
  - The copy: `intoGroup` (`packages/core/src/group-drop.ts:41-66`) writes its own:
    - it reads `<key>__own` with a cast, `ownOf` (`:46`), and the inherited column as `valueOf` (`:91`);
    - it walks what each ancestor passes down by hand, `passedBy` (`:52-57`: own, else the parent's, up `above`), over `undroppedAbove`'s two reads (`:72-79`);
    - `decide` (`:85-88`) says what the drop writes.
  - The walk doesn't apply [TREE-08]'s cut:
    - `inheritedUnderOf` and `passedDownAll` give a child of a task in or below a loop, or past `MAX_DEPTH`, nothing (`inherited-under.ts:70-75`; `into-view.ts:391-392`, "as `inheritedUnder` says");
    - `passedBy` takes an ancestor's own value whatever its chain.
    - *Suspicion, not run:* a drop under a parent whose chain is cut (a loop synced in, before `maintenance()` repairs it) predicts an inherited value that `tasks_v` won't show, so the drop skips a task it should write.
  - The class recurred three times inside this range, each found by a reviewer, never by a test of the rule itself:
    - review F3 of 9f0b8a6 ("decided from the value after the move");
    - review F3 of fe2f84b (a task dropped with its parent);
    - B-165 (dceed9d: a task between them not dropped).
  - `group-drop.test.ts:84-142` holds the three cases as examples. Nothing compares `intoGroup`'s prediction with what `tasks_v` reads after the drop.
- **Canonical:** one inheritance walk, `inherited-under.ts`'s, asked for the tree as it will be after the move. `intoGroup` gives it:
  - the moved tasks' new parents (the `ancestors` map rebased for the block);
  - the dropped tasks' decided values, as overrides of `own`, ancestors first, as now.

  It then reads each task's value from that walk. The [TREE-08] cut and the date-group details then come with it, and `ownOf`/`valueOf` go to `ownValues`.
- **Steps:**
  1. Factor `inheritedUnderOf`'s `under` so it takes an `own` overlay and an ancestors map (or add `inheritedUnderAfter(…, { parents, own })` beside it).
  2. Build `intoGroup` on it, deleting `passedBy`, `passedTo` and `undroppedAbove`.
  3. Read own values through `ownValues` (or one exported `ownValueOf(task, key)` in `own-values.ts`) instead of the casts.
  4. Run the existing cases.
- **Spec/ADR:** none ([PROP-17], [TREE-08] and ADR 212 decision 4 unchanged).
- **Guard:** a property test in `group-drop.test.ts`. It builds random small trees with own and inherited values, random drops (with and without ancestors, into an option and into "No value"), runs `dropTasks` with `into`, then checks every dropped task's `tasks_v` value is the group's. It also checks no task that was already in the group got a write. It fails on each of the three earlier bugs reverted. The owners row's guard column names it.
- **Lessons:** 3, an owner the new code didn't reach for: its "what a parent passes" needed the after-move tree, which `passedDown` doesn't take, so it was written again. And 9: three fixes each proven by an example, none by the rule.
- **Status:** done (e548a94, review fixes 6679283): `intoGroup` walks the tree the move leaves with `chainUp` and `inheritChain` ([TREE-08]'s one form, `passedDownAll` too), own values through `ownValueOf`; the property test against `tasks_v` in `group-drop.test.ts`.

#### R-501 The entry row's group value is decided apart from the write it previews. With a view rule for the same property, the summary line names one option and the new task gets another
- **Severity:** debt
- **Evidence:**
  - Three reads that have owners already:
    - `entryGroupValue` (`packages/core/src/group-drop.ts:116-126`) asks `newTaskParent` (`:129-133`) for the new task's parent. For `below` that is a second `getTask(at.after)`: `newTaskInputAt` (`packages/core/src/typed-tasks.ts:75-80`) reads it again for the write. B-138's rule, in that function's doc, is "read here once for both, so a move by another device … can't make them plan for different parents".
    - For `top` it plans the whole task once more through `newTaskPlace` (`into-view.ts:60-62`).
    - It then compares the parent's shown column (`(parent as Record<string, unknown>)[gv.key]`, `:125`) with the option. The owners row names `passedDown` as "the one reader for a new task's values", and that reader gives nothing under a cut chain ([TREE-08]).
  - The value then goes in as if typed. `typedIn` (`packages/core/src/commands/tasks.ts:73-74`) puts it into `values`, and `newTaskValues` (`into-view.ts:405-411`, [CMD-42]) applies "what was typed, then its view's rules". So a view's add rule that sets the same property overrides the group's option.
  - Meanwhile the summary line adds the option itself. `quickSummary` (`packages/ui/src/logic/quick-entry.ts:76`) runs `withEntryGroupValue(q.values, when.group)`. It does not read the planned task, as the repeat's line does (`previewNewTaskRepeat`, `typed-tasks.ts:86-93`, through `plannedTask`).
  - So, in a view grouped by priority whose add rule sets "priority P2", N on a P3 task:
    - the line says "· Priority P3" ([UI-68]);
    - Enter writes P2;
    - the task lands in P2's group.

    *Confirmed by reading; not run.* ADR 212's *As built* (c) says the line was built "so the line says what the write does".
  - §2: "A preview of a write calls the function the write uses."
  - [CMD-29] says a task made in a group "takes that group's option, unless a value of the property is typed … or it would inherit that option". It says nothing of the view's own rule for that property: see the open question below.
- **Canonical:** the group's option is one more input to the new task's plan. `newTaskInputAt` takes the entry row's `group` and resolves the parent once. `planNewTask` adds the option where decision 5 says, so a rule and the group meet in one place. The summary line reads the planned values, as the repeat preview reads the planned repeat. `entryGroupValue`'s own reads, and `newTaskParent`, go.
- **Steps:**
  1. Settle the open question (which wins: the group or the view's rule).
  2. Move `withEntryGroupValue`'s decision into `newTaskInputAt`/`newTaskValues` (the inheritance test through `passedDown`).
  3. Give `quickSummary` the planned values for its parts (a `previewNewTask` beside `previewNewTaskRepeat`, one asker for both).
  4. Delete `entryGroupValue` and `newTaskParent`.
  5. Add a test of a view with an add rule on the grouped property.
- **Spec/ADR:** [CMD-29] once the owner answers. No ADR if the answer is "the rule wins" (the line then shows the rule's option). "The group wins" amends [CMD-42] for this case.
- **Guard:** the type. The summary line takes its parts only from a planned task (no `withEntryGroupValue` export left for ui), so a preview can't be made apart from the write. Also the store test above.
- **Lessons:** 7 (a second path around the rule: the write's rules and the preview's), and 3 (`passedDown` and `newTaskInputAt` not reached for).
- **Status:** done (157cb34, review fixes 57346fc, 12b9d14). The owner, 2026-11-21: the group's option wins. Probed first, it already did (the option went in as typed and [CMD-42] skipped the rule), so the "Enter writes P2" above didn't happen; the debt was real: the group is now `CreateTask.group`, applied by the plan after the rules with `passedDown`, the line asking the same plan with what is typed (`previewNewTaskGroup`).

#### R-502 "An option the property no longer has" is decided in five places, one of them the app; its owner, `values.ts`, keeps the check private
- **Severity:** debt
- **Evidence:**
  - The owner: `packages/core/src/values.ts:67` (`knows`, private), with its exported uses `namesUnknownOption` (`:71`) and `knownOptions` (`:77`), [DATA-12].
  - The range's copies:
    - `groupReader` (`packages/core/src/sort-values.ts:45-48`), a `Set` built from `ListGrouping.options` (reasoned there for ADR 186, once a row);
    - `groupDropOf` (`packages/core/src/group-drop.ts:31`);
    - `newTaskPlace` (`packages/core/src/into-view.ts:63`);
    - `emptyHeadingsOf` (`apps/app/src/state/loading.ts:165`): the app decides whether an entry row's group is still an option;
    - `groupHeading` (`packages/ui/src/logic/rows.ts:154-158`) falls back to "No value" for an id not among `groupOptions`, "core reads an option that's gone as none", a fourth reading in ui.
  - A fifth reading, in filter, is the literal check: `isOption` (`packages/filter/src/literals.ts:67`).
  - Each is a line, but each is a decision on what a stored value means. §2 puts that in core, and the app's copy breaks §2 ("no domain decisions"). If [DATA-12]'s rule changes (say, an option deleted reads as its last label until synced), five sites change by hand.
- **Canonical:**
  - `values.ts` exports the one predicate, `isKnownOption(p, id)` (today's `knows`), with `knownOptionIds(p)` for a reader that needs a `Set` once (`groupReader`).
  - `groupDropOf` and `newTaskPlace` call it.
  - The app's `emptyHeadingsOf` gets its values from core: a `listGroupingOf(...).options` already holds only the property's ids, so `options.includes(entryGroup)` on core's list, or core's own `entryGroupDrawn(...)`.
  - The ui heading takes "No value" only for `''`. A heading for an id with no label is then a bug to see, not a silent fallback (rule 6: no defensive check for what can't happen, since core already read it as none).
- **Steps:** export the predicate; replace the five; drop the ui fallback; grep `o.id ===` for the rest.
- **Spec/ADR:** none.
- **Guard:** signature `option-known-by-hand`. It flags `options(?:\s*\?\?\s*\[\])?\)?\.(some|find|includes)\(\(?(\w+)\)?\s*=>\s*\2\.id ===` outside `values.ts` and filter's `literals.ts`. Its tests name the five forms above as caught and `values.ts`'s own as allowed. A reviewer item if the owner declines a new signature (rule 11).
- **Lessons:** 1 (each unit wrote the check where its work was) and 3.
- **Status:** done (23988b4, review fixes 12b9d14): `isKnownOption` and `knownOptionIds` in `values.ts`; signature `option-known-by-hand` (in the new `scripts/arch/property-signatures.ts`).

#### R-503 A group heading is recognised by hand in six places, each testing a `taskId` that nothing sets
- **Severity:** debt
- **Evidence:**
  - `ListRow`'s heading (`packages/ui/src/logic/rows.ts:9`) is one shape for three things: a date's or option's group, the "At a time" section, and a dead "task heading" (`taskId?: string`). No code sets `taskId`: both headings `rows.ts` builds (`:111`, `:165`) leave it out, and ADR 020/[UI-43] made a top-level task's group a dimmed task row long ago.
  - The range wrote "is this a group heading" six times, five testing the dead field:
    - `headingRole` (`rows.ts:150-151`);
    - `groupAbove` (`rows.ts:186-189`);
    - `groupHeadingAt` (`packages/ui/src/logic/drag.ts:135-137`);
    - `groupHeading` (`packages/ui/src/logic/group-cursor.ts:6`);
    - TaskList's `v-if` (`packages/ui/src/components/TaskList.vue:399`);
    - `inGroup` (`apps/app/src/state/entry.ts:55`, `row.group !== undefined` alone, the sixth form).
  - The dead branch survives elsewhere too: TaskList's `rowIdOf` (`:256`) and its "new parent" badge on a heading (`:400`). Tests build headings the app never makes: `drag.test.ts:10`, `:12` (`taskId: 'app'`), against §2's "build data the way the app makes it" (lesson 9).
  - The keys are stringly typed too:
    - `TIME_SECTION_KEY` (`rows.ts:118-119`) says its `times` is "not a date, so never a date group's". Now a group's part of a row key (`rowKey`, `groupOfKey`) can be an option id, and an imported option with the id `times` reads as the section's (the import checks an option id only as text).
    - `domIdOfKey` puts the id into a DOM id.
- **Canonical:** the type says which heading it is.
  - `{ kind: 'group'; key; title; group: string; count; folded }` for a date's or option's group.
  - `{ kind: 'section'; key; title }` for "At a time".
  - No `taskId`.

  Each reader switches on `kind`, so the six predicates go, and the compiler lists every place a new kind must be handled. The section's key part is a value no group can be, for instance a key form without `@`, or a separate field on the task row (`timed: true` is already there). That way `groupOfKey` needs no reserved word.
- **Steps:**
  1. Split the heading type and delete `taskId` with its badge and `rowIdOf` branch (knip doesn't see an optional field).
  2. Replace the six predicates with `kind === 'group'`.
  3. Key a section row apart from groups.
  4. Rebuild `drag.test.ts`'s fixtures from `buildRows`.
- **Spec/ADR:** none.
- **Guard:** the discriminated type itself (no predicate left to copy). The test fixtures come from `buildRows`, the way the app makes them.
- **Lessons:** 8 (a check written for the form at hand), 9.
- **Status:** done (eb4aa44, review fixes 350c5de): `kind: 'group' | 'section'`, `taskId` gone; a section row keyed `~<id>`; drag.test's rows from `buildRows`.

#### R-504 A group heading's count, and the open chip's "in this group", count a task leaving the list; the header's count doesn't, and [UI-43] says they agree
- **Severity:** minor
- **Evidence:**
  - [UI-43]: the heading shows "how many tasks the group holds, its matches only, as the header's count ([UI-04])".
  - The header's count excludes tasks lingering after they stopped matching ([UI-17]). The view's `Outline.count` subtracts them (`packages/core/src/display.ts`, `layoutOutline`'s `count: matches.filter((m) => !lingering.has(m.id))`), and the header reads the sidebar's count.
  - The heading counts `members.filter((m) => m.matched)` (`packages/ui/src/logic/rows.ts:165`). `layoutOutline` marks a lingering task `matched: true` (its `matched` set is built from `matches`, which include the lingering). So for the few seconds a completed P1 task lingers, the header says 11 and "P1 · 4" still says 4. *Confirmed by reading; no test has a lingering task in a grouped view's count.*
  - The `ListRow` field's own doc says "no task leaving" (`rows.ts`, the heading's `count`), so the comment and the code disagree.
  - `countInGroups` (`display.ts:171-183`) re-implements `shownBelow`'s loop (`:84-88`) per group. It counts drawn `matched` items (a lingering open task, one whose value changed, included), while `shownBelow` counts only `all.filter((r) => r.matched)`. So a lingering task can push the group's number to the view's and hide the "· n in this group" part.
  - ADR 212's *As built* (b) notes the count "is decided in ui (`buildRows`), from core's `matched` per row" (review note F4).
- **Canonical:** core counts once:
  - `shownBelow`'s rule (open, matching, not lingering) applied per group gives `shownInGroup`;
  - a per-group count beside `Outline.count`, with the same exclusion, gives the heading's number;
  - `buildRows` only draws it.
- **Steps:** add `groupCounts` to the outline (lingering excluded); make `countInGroups` call `shownBelow` per group's rows; have `buildRows` read the count; add a test with a lingering task in a grouped view.
- **Spec/ADR:** none (the spec already says "as the header's count").
- **Guard:** that test, at core.
- **Status:** done (39b30c5, eccf261, 2b490f9): `Outline.groupCounts`, no task leaving; `countInGroups` by `shownBelow`'s rule per group.

#### R-505 Whether a list has group headings is read from the grouping as stored in one place, against the schema everywhere else; `newTaskPlace` reads the grouping twice
- **Severity:** minor
- **Evidence:**
  - `hasGroups` (`packages/core/src/commands/navigation.ts:47`) offers *Fold group*, *Unfold group*, *Next group* and *Previous group* when `storedGroupField(ctx.view.group_by) !== undefined`. That is any stored field: `title`, a property since made multi-choice or deleted.
  - Every other reader asks `listGroupingOf`/`groupPropertyOf` with the schema: the list (`loading.ts`), the drag (`apps/app/src/drag.ts`'s `headingDrops`), the entry row. For such a view the list draws no headings ([VIEW-18]: its grouping reads as none), yet the palette and the shortcut sheet offer the four commands.
  - `newTaskPlace` (`packages/core/src/into-view.ts:60-67`) asks `groupPropertyOf` and then `groupFieldOf`, two readers of one grouping, each with its own `planNewTask` call. `listGroupingOf` gives both kinds at once, and `groupFieldOf` has no other product caller.
- **Canonical:** one reading, `listGroupingOf(view, schema)`.
  - `CommandContext` gets `grouped?: boolean`, set from it where the store builds the context, as `inboxSelected` is (the registry's `when` is synchronous, with no schema).
  - `newTaskPlace` branches on its `date`/`property` with one plan.
  - `groupFieldOf` goes.
- **Steps:** add the context field and use it in `hasGroups`; rewrite `newTaskPlace` over `listGroupingOf`; delete `groupFieldOf` and its test lines; add a registry test with a view grouped by a key core can't read.
- **Spec/ADR:** none.
- **Guard:** that registry test; `groupFieldOf` gone, so nothing reads the grouping for one kind only.
- **Status:** done (39b30c5): `CommandContext.grouped` from `listGroupingOf`; `newTaskPlace` reads the grouping once; `groupFieldOf` gone.

#### R-506 The entry row's group is worked out by six pure row readers in the app's state, beside the ui logic that owns reading a group from drawn rows
- **Severity:** minor
- **Evidence:**
  - `apps/app/src/state/entry.ts` grew `entryGroupAt` (`:66`), `reopenedGroup` (`:72`), `taskGroupIn` (`:82`), `inGroupOf` (`:91`), `drawnGroup` (`:94`), `entryGroupOf` (`:103`), and generalised `inGroup` (`:51`). Each is a pure function over `ListRow`s and keys, and together they decide which group's option the new task is written with.
  - The same reading of drawn rows went to ui logic elsewhere in this range: `groupAbove`, `groupOfKey` (`rows.ts`), `besideGroup`, `firstOfGroup` (`group-cursor.ts`, with its own test file).
  - §2: the app holds "UI state, wiring, calls into core"; logic like this is ui logic's, with unit tests at that layer.
  - Two readings of "the entry row's group" sit side by side: `taskGroupIn` (the selected copy's key) at opening, and `drawnGroup` (the heading above the drawn row) when nothing was kept. `entryGroupOf` picks between them. They can differ for a task drawn in two groups.
  - The owners row says the entry row's group is `state.entry.group` (`entry.ts`), not which reader decides it.
- **Canonical:** one ui logic module (beside `group-cursor.ts`, or in it) for "the group at a place in the drawn rows": the drop line's, the entry row's at opening, after a reopen, beside an "At a time" row. Each gets a unit test there, and `entry.ts` keeps only the state and its wiring.
- **Steps:** move the six functions with their cases out of the store tests; reduce the two readings to one (the opened row's group, else the heading above, in one function); point the owners row at it.
- **Spec/ADR:** none.
- **Guard:** the module's unit tests; the owners row.
- **Status:** done (39b30c5): `packages/ui/src/logic/entry-group.ts`; the two readings kept as one order of preference (`entryGroupOf`), the reviewer agreeing.

#### R-507 [PROP-02]'s new rule says "every reader takes the first of two alike"; `findOption` takes none of two labels alike only loosely; creating a property keeps a label's spaces, editing one trims them
- **Severity:** minor
- **Evidence:**
  - The claim is made twice:
    - `optionLabelsProblem`'s doc (`packages/core/src/operations/properties.ts:55-58`): "Not an import's check: a backup made before this rule restores as it was, and every reader takes the first of two alike";
    - [PROP-02] (`docs/spec/properties.md:18`) says the same.
  - `findOption` (`packages/filter/src/literals.ts:45-50`):
    - takes an exact match first;
    - else a loose one "when only one matches";
    - two loose matches give `undefined`.

    So a restored property with "High" and "high" finds neither when "HIGH" is typed (quick entry, a rule, *Convert values*). It doesn't take the first. No test covers the claim: the [PROP-02] test (`properties.test.ts`) checks only that the import's check lets the pair through.
  - The labels are stored two ways:
    - `createProperty` stores each label as given (`properties.ts:91`, `label: o.label`);
    - `updateProperty` trims (`:162`, `label: o.label.trim()`).

    So "  high " made with a property is kept with its spaces, and the same option saved later loses them. `looseLabel` hides the difference from the new check.
- **Canonical:** the spec and the comment say what `findOption` does: of two alike, an exact match is found, else none, and the summary or pane says "isn't an option". Or `findOption` takes the first in option order, a behaviour change for the owner (open question). Either way there is one writer of an option's label, which trims (`createProperty` as `updateProperty`).
- **Steps:**
  1. Correct [PROP-02] and the comment (or change `findOption`, with the owner).
  2. Trim in `createProperty`.
  3. Add a test that a restored pair resolves as the spec then says.
- **Spec/ADR:** [PROP-02]'s sentence.
- **Guard:** that test, naming [PROP-02] and [PROP-20].
- **Lessons:** 11 (a claim about stored data from elsewhere without a test of it).
- **Status:** done (28e198b, 6bcd614). The owner, 2026-11-21: neither (today's); [PROP-02] and the comment corrected; labels and names trimmed on create.

#### R-508 A group drop's step name is a second "field → value" wording beside the toasts' owner, by name where [DROP-09] words it by key
- **Severity:** minor
- **Evidence:**
  - `groupDropText` (`packages/core/src/group-drop.ts:98-102`) writes `${name} → ${label}` and `${name} cleared`, with `name || key` as a fallback for a name the writers refuse to leave empty.
  - The owner of that wording is `packages/core/src/commands/toasts.ts`: `describeSet` (`:16-23`, "priority → P1") and `describeChange` (`:28`, "`${field} cleared`"), [DROP-09].
  - ADR 212 decision 4 asked for "[DROP-09]'s words" ("priority → P2 · Undo"). *As built* records "Priority → P2". B-172 holds the symptom (a drop, P and N each word one change differently) but not the cause, a second formatter.
- **Canonical:** the drop's step is named by `dropChangesText` over the change it wrote (`{ field: key, action: 'set', value }`, or a `clear`), so a drop into a group, a drop on a view ([DROP-09]) and the drag's callout share one wording. Whether a property is named by its name or its key is then decided once, there, for B-172.
- **Steps:** build the step's label from `describeChange`; delete `groupDropText`; fix the group-drop tests' expected words, after B-172's decision.
- **Spec/ADR:** none beyond B-172's.
- **Guard:** none worth a check; the reviewer reads a new step name against `toasts.ts`.
- **Status:** done (28e198b, 6bcd614): toasts.ts's `groupDropText` over the change, [DROP-09]'s words; `toastWordsFor` moved into core. Name versus key across toasts stays B-172's.

#### R-509 The grouping picker finds a property by key by hand, in a form the `property-lookup` signature misses
- **Severity:** minor
- **Evidence:**
  - `groupingOfOption` (`packages/ui/src/logic/editor.ts:72-76`): `ctx.properties.find((q) => groupsByProperty(q) && q.key === …)`.
  - The owner is `findPropertyByKey` (`packages/core/src/query.ts:216`), used by `groupOrderChoices` in the same file (`editor.ts:58-60`) and by core's `choiceProperty`.
  - The signature (`scripts/arch/signatures.ts:543`) matches only an arrow body that starts with `x.key ===`, so a leading condition passes it. A sweep of `packages/*/src` and `apps/*/src` with the body anywhere in the arrow found only this one.
- **Canonical:** `findPropertyByKey(ctx, key, { flagged: false })`, then `groupsByProperty`, as `choiceProperty` does (or export `choiceProperty` from `grouping.ts` and call it).
- **Steps:** use the owner; widen the signature's pattern to an `x.key ===`/`x.id ===` anywhere in the arrow's body, with tests for both forms (lesson 8).
- **Spec/ADR:** none.
- **Guard:** the widened signature.
- **Lessons:** 8.
- **Status:** done (28e198b): `choiceProperty` exported and used; `property-lookup` catches a test anywhere in the arrow's body.

#### R-510 The view editor's preview draws a group heading with a copy of the list's heading look
- **Severity:** minor
- **Evidence:**
  - `.pheading` (`packages/ui/src/components/ViewEditor.vue:370-377`) repeats TaskList's `.heading` (`packages/ui/src/components/TaskList.vue:558-569`): `border-bottom: 1px solid var(--line)`, `font-family: var(--font-display)`, `font-weight: 500`, `color: var(--acc)`, with its own size and padding.
  - ADR 212's point 8 asks for "the same headings, in the same order, as the list will draw them". Words and order come from `buildRows`, but the look is a second scoped copy, so a change to the list's heading misses the preview.
  - §3 (style: tokens and shared classes) and the design test against repeated looks point at one class. Scoped copies aren't seen.
- **Canonical:** one shared class for a group heading's type (in the shared stylesheet the `.button`/`.bare-button` classes live in), used by the list and the preview, each keeping only its size.
- **Steps:** extract the class; use it in both; re-record the two stories if their pixels move.
- **Spec/ADR:** none.
- **Guard:** none worth a check; the reviewer reads a new heading look against the shared class.
- **Status:** done (28e198b): `.group-heading` in app.css for both headings.

## Open questions for the owner

- **R-501** (answered 2026-11-21: the group's): in a view grouped by a choice property whose add rule also sets that property, a task made from an entry row in another group: should it take the group's option (the summary line's promise today) or the rule's ([CMD-42], what the write does today)?
- **R-507** (answered 2026-11-21: neither): with two options alike only in case or spacing (possible only from a restored backup), should a typed label find the first of them, or neither (today's)?
