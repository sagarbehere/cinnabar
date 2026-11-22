# Scoped review, 2026-11-22 (ADR 170)

Reviewed up to: `b5a61d47`

**The sweep** (`npm run perf:sweep`, ADR 186 decision 4) was run by the author at b5a61d4's code. There has been no code change since e844207. It **passed**. Desktop passed whole. On the phone, *Empty trash* (`trash.empty`) and its undo, on the Trash with a deleted task selected, took 2,227 ms against the 2,000 ms idle limit, at a load of about 20. The phone project, rerun alone at a load of 4–11, passed whole. That isn't a finding: the time was the machine's load, and the command is within its limit on a quiet machine.

Range: `9c2a53c3..b5a61d47`, docs included. The product commits are:
- **The 2026-11-21 report's fixes:** R-514 and R-515 (dfffd29, 14772ac).
- **ADR 216 and its review follow-ups:** 96b923a, dd7361a, b8d6813, a1c99e1, 9671af7, 104e895, 3321767.
- **ADR 215:**
  - unit 5, the Vue splits (a3782cd, 71b8c83);
  - unit 6, test helpers (750e487);
  - unit 7, the format (a6ec084, bb9ee0a, 58c9622), with the line-based guards that read broken pieces (50cabba, 9b6fc7a) and the template whitespace fix (b763502).
- **ADR 208, the wake log:** e6f7e8d, d9cc4fa, 37c5cd5.
- **Two visual baselines:** 625a969.
- **Today's headings:** 37ba1f6, e844207.
- **Docs only, read as context:** ADR 215's amendment, ADR 217 (proposed), progress and backlog.

The concepts reviewed, each searched across the repo:
- **ADR 216.** The rule `decisionChanges` and the view check `viewDecisions` (`decisions.ts`) are called from:
  - a drop's plan `planDrop`/`decidedDrop` (with `dropPreview` and `rule-check.ts` on the same plan; no caller of `planViewRules` is left outside it);
  - a new task's `planNewTask`/`decidedNewTask`, judged on `newTaskColumns`, the insert's own composition;
  - a row edit's `previewDecision`, with `editTaskInRow`'s `DECIDED_FIELDS`;
  - the step's end `writeDecisionsTx`, fed by `Tx.decide` from `updateTasksTx`, `addTagTx`, `writeTagsTx` and `setRepeat`'s `repeatDecision`.

  No decision is recorded inside `dateGroup` or `addTagRowTx`: a tag's rename and merge (`operations/tags.ts:34`), the import, completions, repairs and undo don't reach the rule. No command or app module writes a date, a tag or a flag outside `operations/*` (searched for imports of `tasks`, `task-tags`, `into-view`, `date-group` and `task-values` from `commands/` and `apps/app/src`). `decision-operations.test.ts` is built from `coreOperations()`, as R-513 asked.
- **The [CMD-20] toast:** `wentTo`, beside the [UI-42] destinations (`destinations.ts`, `linger.ts`).
- **"Out of Someday"** in `describeChange`.
- **Today's headings:** `REST_HEADING`, `withEntryRow`, `headingAbove`/`groupAbove`, `firstOfGroup`, `besideGroup`, `foldedGroupAbove`, `entryAnchorIn`, `taskGroupIn`, `listDropAt`, the view editor's preview, and every reader of `kind === 'section'`, `isHeading` and `.timed`.
- **ADR 215's splits:** App.vue's three children, the Settings panels, `ListEntryRow`, `PropertyOptions`, `list-entry.ts`, `entry-answers.ts`, `entry-field-keys.ts`, `field-size.ts`, `row-height.ts`, `completion-list.ts`'s `listPosition`, and `row-press.ts`'s `pressListeners`. Its pointer filter moved into the listeners; that is equivalent to the old `ours` checks, and `release` still forgets.
- **ADR 215's format check:**
  - `broken-lines.ts` and its use in `scan.ts`;
  - `command-signatures.ts`;
  - the spec check's `TEST_TITLE`, which reads the whole file, so a title broken onto the next line is still found;
  - the source-reading integration tests (`objc-selectors`, `wake-log-shell`, `tauri-permissions`), which match across lines;
  - the two file-local `max-lines` limits, which are reasoned §7 exceptions;
  - stylelint's two blank-line rules.

  The baseline's changes are all falls.
- **The wake log:** `wakeLines`, `heardWords`, `syncAtBudget` (over `problemWords`, which is now exported).

Read first:
- **The backlog:** no entry closed by the range without its commit; B-145's pointer is corrected.
- **The 2026-11-21 report:**
  - R-511, R-512 and R-513 were settled by ADR 216's amendment (points 1, 2, 4 and 7) and built;
  - R-514 is fixed (`no-unexpected-multiline` is on again after `prettier`, `eslint.config.js:125`);
  - R-515 is fixed (`headingAbove`, used by `otherGroupAt` and `firstOfGroup`).
- **The design records:** ADR 216 with its amendment, ADR 215 with its amendment, ADR 203's amendment; [DATA-28], [DATA-63]–[DATA-65], [CMD-20], [VIEW-20], [DROP-05]; lessons; architecture §2 and §4.
- **Checks:** none run here (the machine's timings are in use).

#### R-516 A yes/no field written again counts as a decision, while a do date or a tag written again doesn't: *Someday: yes* over a task that already holds Someday and a do date clears the date
- **Severity:** debt (it writes something the action didn't ask for, on a task the spec allows to hold both)
- **Evidence:**
  - `writtenChanges` (`packages/core/src/decisions.ts:155-164`) treats the two kinds differently:
    - a do date counts only when it differs from the stored row (`:161`, "a date written again decides nothing");
    - every yes/no field named in the write counts, whatever the row holds (`:157`, `flagChange` compares nothing).
  - A tag counts only when a row was really added (`packages/core/src/task-tags.ts:52`, `:110`, `tx.writes > before`).
  - `updateTasksTx` records the write's values as given (`packages/core/src/tasks.ts:256`). `tx.update` drops an unchanged `someday`, so `writeDecisionsTx`'s `!(c.field in written)` filter (`decisions.ts:209`) lets the decision through. `decisionChanges` then sees Someday set alone (`parked && !dated`) on a task with its own do date (`heldOf`), and clears the date.
  - A task may hold both Someday and its own do date by [DATA-64] ("one action that asks for both … keeps both": `/someday` typed with a date, a view requiring both), and existing data holds both (decision 7).
  - *Someday: yes* (`task.somedayYes`, `packages/core/src/commands/flags.ts:12`, through `updateSelection`) on a selection that includes such a task therefore removes that task's date and time, though its Someday didn't change. An Inbox-flagged task already in Someday is likewise taken out of the Inbox by a write that changed nothing on it.
- **Canonical:** one meaning of "written again", for every field: a value the task already holds as its own decides nothing. `writtenChanges` counts a yes/no field only when its stored own value (`row[f]`, from the same `liveRowsAheadTx` row) differs, as it already does for `do_date`.
- **Steps:** compare the flags in `writtenChanges`. [DATA-63] or [DATA-64] says the rule in one clause ("a value the task already holds decides nothing").
- **Spec or ADR:** a clause in [DATA-64]; no ADR (it follows decision 5's "only the changed columns").
- **Guard:**
  - a `decisions.test.ts` case: `writtenChanges` of a flag equal to the stored one gives no change;
  - an operation test: `updateTasks` with `someday: true` on a task with its own Someday and a do date keeps the date.
- **Status:** done (a4f2468, review fixes 26ae295, 3f23536, 5f21a41): one check of a value held as its own, `decidingOf` in `decisions.ts`, for `writtenChanges`, `decidedDrop` and the row editor's `previewDecision`; a held Someday or do date still asked for, so one action naming both keeps both; tests on each path.

#### R-517 The [CMD-20] toast decides "went to the Inbox" from the flag, not from the Inbox view, so an explicit `/inbox` with a tag or a date says "Added to Inbox" for a task the Inbox doesn't show; and it writes "no view" again beside `destinationText`
- **Severity:** minor
- **Evidence:**
  - `wentTo` (`packages/core/src/commands/task-entry.ts:48-53`) returns `'Inbox'` whenever the new task's effective `inbox` is yes (`:49`). Only otherwise does it ask `destinationsOf`.
  - [DATA-63] and the amendment's point 1 keep an explicit Inbox beside a decision. Typed in a view that can't hold new tasks, "call the bank /inbox #home" (or "… /inbox tomorrow") is planned with no default (`typed-tasks.ts:64`, `defaults: []` when `inbox` is given). `typedAsks` keeps `inbox` yes (`new-task-in-view.ts:226`).
  - The task then carries the flag with a tag or a date. The Inbox's filter, `open & inbox & no do & no tags & !someday` (`packages/core/src/views.ts:78`), doesn't show it: it is in Anytime, Today or Upcoming. Yet the toast says "Added to Inbox". The amendment's point 6 asks the toast to name "where it went".
  - The shortcut serves a real case: an unpinned Inbox is not in `sidebarOrder(...).inOrder` (the test at `packages/core/src/commands/inbox.test.ts:256-258`, [VIEW-16]). It answers that case by a second test of "in the Inbox", which disagrees with the view's own filter.
  - The fallback `'no view'` (`task-entry.ts:52`) is the same text as `destinationText`'s (`packages/core/src/destinations.ts:56`), written a second time.
- **Canonical:**
  - The Inbox when the built-in Inbox view's filter matches the task (`matchingIds` on that view, pinned or not), else `destinationsOf` in sidebar order. The toast then names what the views show.
  - The name of a destination comes from `destinationText`, or from a `Destination`-to-name helper beside it in `destinations.ts` (without the date, as [CMD-20]'s example has none). There is then no second "no view".
- **Steps:**
  - rewrite `wentTo`;
  - add an `inbox.test.ts` case: `/inbox #home` typed in a view that can't hold new tasks gives "Added to Anytime: …", and the plain case stays "Added to Inbox" with the Inbox unpinned.
- **Spec or ADR:** [CMD-20] could say the toast names the Inbox only when the Inbox shows the task. That is one clause, matching point 6.
- **Guard:** that test.
- **Status:** done (the commit naming R-517 and R-518): `wentTo` asks the Inbox view first, pinned or not, then the sidebar's views, through `destinationsOf`; the name through `destinationName`, beside `destinationText`; [CMD-20]'s clause and the `/inbox #home` case.

#### R-518 "Is this row a task of the 'At a set time' section" is written twice in ui logic: Today's headings added `isTimed` beside drag's `timedRow`, which R-398 kept as the one row test
- **Severity:** minor
- **Evidence:**
  - `packages/ui/src/logic/rows.ts:116` (e844207): `const isTimed = (r: ListRow | EntryRow | undefined): boolean => r?.kind === 'task' && r.timed === true;`. It is used by `withEntryRow` (`rows.ts:108`) to draw the rest's heading.
  - `packages/ui/src/logic/drag.ts:84`: `const timedRow = (r: ListRow | undefined): boolean => r?.kind === 'task' && r.timed === true;`. It is used by `siblingsHere` (`drag.ts:102`).
  - R-398 (`docs/reviews/2026-11-09-scoped-review-2.md:96`) made core's `drawnTimedAll` the one answer for a task, and kept `timedRow` as "the one" for a row. The new copy is the second.
- **Canonical:** one exported row test in `rows.ts`, where `ListRow` and the section's keys live (taking `ListRow | EntryRow | undefined`). `drag.ts` imports it in place of `timedRow`.
- **Steps:** export it from `rows.ts`, drop `timedRow`, and run the existing tests (`rows.test.ts`, `drag.test.ts`) unchanged.
- **Spec or ADR:** none.
- **Guard:** a reviewer item. jscpd doesn't see a one-line predicate (R-398 said so too).
- **Status:** done (the commit naming R-517 and R-518): `isTimed` exported from `rows.ts`, used by `drag.ts` (two uses) and `apps/app/src/state/entry-place.ts`, a third copy the sweep found.
