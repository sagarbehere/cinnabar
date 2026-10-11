# 075. What may live in ui/logic

- Status: accepted (by owner, 2026-10-11, in conversation: the test, the two signatures and the six moves in their order; overdue is core's, the completion list's limit of 12 stays in ui); the two signatures' scope widened to `apps/*/src` as well, accepted by owner, 2026-10-11, in conversation
- Date: 2026-10-11

## Context

`packages/ui/src/index.ts` says ui holds "no business rules", and `docs/architecture.md` §2 says `ui/logic` is presentation: "nothing that decides what gets stored or what a value means. If the agent or the phone would need it, it belongs in core." The review found that rule broken in several places (R-16), and the rule itself gives no test for the cases in between, so the same mistake keeps coming back: a function starts as "how the entry row shows something" and grows into "what Enter will save".

What `ui/logic` holds today that decides something (checked against the code on 2026-10-11, after R-10 and ADR 071):

- **The row edit's merge ([CMD-44], [UI-70]).** `supersedes` and `mergedValues` (`packages/ui/src/logic/quick-entry.ts:185-210`) decide what the summary says Enter will save. `editTaskInRowTx` (`packages/core/src/quick-entry.ts:354-391`) decides what is saved, with its own union of multi-select values. Two copies of one rule; they agree today by care, not by construction.
- **Which values are the task's own.** `ownTints` (`quick-entry.ts:168`) and `rowChips`' `inherited` (`format.ts:104`) read `__own` columns by name. Since R-10 they are decoded by core, but the meaning ("own" vs "inherited") is read in ui.
- **The completion list ([CMD-43]).** `completionAt` and `dateItems` (`quick-entry.ts:87-140`) decide which fields take values after `/field `, which dates are offered, which options match, and the limit of 12. The Phase 5 quick-add sheet ([UI-25]) needs the same list.
- **Tag ranking ([CMD-34], ADR 038).** `ranked` and what several words add (`packages/ui/src/logic/tags.ts:8-50`) decide which tag Enter picks, so they decide a stored value.
- **Overdue ([UI-08]).** `rowChips` (`format.ts:86`) decides "overdue" (`do_date < today` on an open task) and `formatDue` decides when a due date is overdue. The agent's `list_tasks` will need the same judgement.
- **Help's example ([UI-71]).** `CreatingTasksHelp.vue` rebuilds the entry row's tinting and summary instead of reusing them, although [UI-71] promises "exactly as the entry row would".

## Decision

1. **The test.** Code belongs in core when it decides any of these:
   - a value that is stored, or which one (what Enter, a pick or a drop will write);
   - what a stored value means (own or inherited, overdue, which option a word names);
   - which choices are offered for a value, and in what order, when the first one is what Enter takes.

   `ui/logic` keeps how things are shown: text formats and wording of display-only text, tints and tones, chip shapes, positions and layout, key maps, list cursors and selection (Q16), timers for the UI, DOM and focus. Whenever a function in `ui/logic` would give the agent (`apps/agent`) or the phone a different answer from the desktop if they reimplemented it, it is in the wrong layer.
2. **Moves, each its own unit with core unit tests:**
   1. One merge: core `previewRowEdit(own, typed)` gives the fields the task will have; the entry row's summary and `editTaskInRowTx` both use it. Test: for generated own values and typed text, what `previewRowEdit` says equals what `editTaskInRowTx` stores (property test, [CMD-44]).
   2. Own values: core `ownValues(task, schema)` returns the task's own values (built-ins and properties, decoded); `ownTints` and the chips' "inherited" read it and never name `__own`.
   3. Completion: core `completionItems(text, caret, ctx)` gives the items (ids, labels, inserts, groups, order); ui keeps where the list is drawn and how a pick replaces the word. The limit of 12 is a display limit and stays in ui.
   4. Tag ranking: core `rankTags(word, tags)` and `tagsToAdd(words, tags)`; ui's `tagPickerItems` turns them into picker items (labels, hints, "Create #…").
   5. Overdue: core `isOverdue(task, today)` and `dueState(date, today)`; `rowChips` uses them for its tones.
   6. Help: one `QuickEntryPreview.vue`, used by the entry row and Help (a component extraction; no layer change).
3. **Guards.**
   - `docs/architecture.md` §2 gets the test of decision 1 in place of its one line, and `packages/ui/src/index.ts`'s header points to it.
   - A signature `own-column-in-ui`: `__own` named in `packages/ui/src` (after move 2 there are none).
   - A signature `core-write-in-ui`: a call of a core write (`\w+Tx(` or `inTx(`) in `packages/ui/src` (none today; it stops the next merge copy from calling core's writer directly).
   - The review checklist's item 2 ("Layer") names the test.

### What makes each rule true

Filled in as each move lands.

- **Move 1 (2026-10-11).** `previewRowEdit(own, edit)` in `packages/core/src/row-edit.ts` gives the own fields after the edit and the own fields a typed value replaces (`replaced`, which the entry row strikes through). It takes the whole edit, the removed tints (`clear`) as well as the typed values, so that one function covers the whole rule. `editTaskInRowTx` (moved to the same module) reads the task's own values (`ownValues`, a reader there until move 2 makes it the one), asks `previewRowEdit`, and writes only the fields whose value changes (§4 rule 1), plus null for a removed field. It takes the task id inside the edit (the size limit of 4 parameters). `EntryField.vue` gets its summary and struck tints from `previewRowEdit`; until move 2, ui turns its tints into values with `tintValues` (`packages/ui/src/logic/quick-entry.ts`). `supersedes` and `mergedValues` are gone. Tests: `packages/core/src/row-edit.test.ts` covers [CMD-44] and [UI-70] with unit tests and a fast-check property (100 runs): for generated own values, typed values and removed tints, what `previewRowEdit` shows equals what `editTaskInRowTx` (since ADR 077 the operation `editTaskInRow`) stores. Checked once against the old writer too (it agreed), and it fails with a minimal counterexample when the preview's multi-select union is removed.
- **Move 2 (2026-10-11).** `ownValues(task, schema)` and `holdsOwn(own, field)` in `packages/core/src/own-values.ts` are the one reader of `__own` outside core's projection and decoding. `ownValues` keeps an own "off" flag (`someday: false`), because the detail pane shows it and a removed tint must clear it. That also lets `editTaskInRowTx` compare every field with plain equality. `ownTints(own, properties, today)` takes it, and `rowChips` takes it as `own`: a value the task doesn't hold is muted. The store's detail flags and `apps/app/src/dev.ts`'s `storedTask` read it too. The entry row gets the task's `RowOwn` (values and tints) and passes its removed tints to `previewRowEdit` as `clear` (`clearOf`, shared with `TaskRow.vue`), so ui's `tintValues` is gone. The signature `own-column-in-ui` (`/__own\b/`) covers `apps/*/src` as well as `packages/ui/src`, as `core-write-in-ui` does; both have no occurrences. Tests: `packages/core/src/own-values.test.ts` ([UI-44], [UI-70]: inherited values left out, an own "off" kept); `rowChips`' [UI-44] test in `packages/ui/src/logic/format.test.ts`; the tints and `clearOf` in `packages/ui/src/logic/quick-entry.test.ts`; the row-edit property now also generates own "off" flags; the signature's tests in `scripts/arch/arch.test.ts`.
- **Move 3 (2026-10-11).** `completionItems(text, caret, { properties, tags, dates })` in `packages/core/src/completion.ts` gives the items in order, with their ids, labels, inserts, the "Your properties" group, and each date item's date. ui's `completionAt` keeps the first 12, as the owner decided, and adds the hints (a field's kind, a date as "Fri 2 Oct"). The `#` list needs the ranking, so core's `rankTags` (`packages/core/src/tags.ts`) came with this move; move 4 moves the picker onto it and adds `tagsToAdd`. Weekday names moved from ui's `format.ts` to filter's `dates.ts` (`WEEKDAY_NAMES`, `shortWeekday`, beside `weekday`): a date item's label and its inserted words come from the same list ui shows, and the `weekday-names` signature now allows only filter. Tests: `packages/core/src/completion.test.ts` ([CMD-43], [CMD-34]) covers fields, tags, options and dates. It also checks that every date item, for each day of a week and each week start, reads back through `parseQuickEntry` as the date it names, which covers the weekday words as well as Next week. ui's test in `packages/ui/src/logic/quick-entry.test.ts` covers the limit and the hints.
- **Move 4 (2026-10-11).** `rankTags` and `tagsToAdd(words, tags)` are in `packages/core/src/tags.ts`. On top of them is `tagChoices(query, tags)`, a function the ADR doesn't name: it holds the single-word rule (existing tags, "Create" unless one is spelt so, or why a word can't be a tag) that the picker and completion both need, so they share one copy. `tagPickerItems` only builds picker items from it (labels, hints, checked, "Create #…", "Add …"), and completion's tag items read it too; ui's `ranked` is gone. Tests: `packages/core/src/tags.test.ts` ([CMD-34]: the ranking, one word, several words, words that can't be tags); ui's `tags.test.ts` keeps the picker's items.
- **Move 5 (2026-10-11).** `isOverdue(task, today)` and `dueState(date, today)` are in `packages/core/src/overdue.ts`. `rowChips` gets the overdue chip and the due chip's red from them. `formatDue` returns only its words; it used to return `overdue` as well. No other place in ui or the app compared a date with today. Tests: `packages/core/src/overdue.test.ts` ([UI-08], [VIEW-10], [UI-12]); `rowChips`' [UI-08]/[UI-12] tone test in `packages/ui/src/logic/format.test.ts`.
- **Move 6 (2026-10-11).** Help's example is drawn by the entry row's own components, not a copy of their markup. The entry row has its tinted text and its summary line in different places (the mirror sits behind the input, and the summary under the task's own tints), so one `QuickEntryPreview.vue` would have had to take the input as a slot. The move made two components instead: `QuickEntryText.vue` (the text cut into plain and tinted pieces by `tintPieces`, `packages/ui/src/logic/quick-entry.ts`, with the completion list's anchor) and `QuickEntrySummary.vue` (the line saying what Enter creates or saves, from `quickSummary`). `EntryField.vue` and `CreatingTasksHelp.vue` both use them, and Help reads its sample as a new entry row does (`parseQuickEntry`, then `quickSummary` with nothing kept as text). So [UI-71]'s "exactly as the entry row would" holds by construction. Before, Help joined the summary into plain text, which lost the row's emphasis (title and values in ink, tags in the accent), and drew its tints with other padding. Tests: `tintPieces` in `packages/ui/src/logic/quick-entry.test.ts`; `tests/e2e/help-creating.spec.ts` types Help's sample into the entry row and expects the same tints and summary; the story `QuickEntryText.story.vue` and the Help snapshot.
- **Guards (with move 1).** The test of decision 1 is in `docs/architecture.md` §2, and `packages/ui/src/index.ts`'s header points to it. The review checklist's item 2 names it. The signature `core-write-in-ui` (`scripts/arch/signatures.ts`) matches any identifier that starts in lower case and ends in `Tx`, so it catches calls, type arguments, optional calls, imports and references; its tests are in `scripts/arch/arch.test.ts`. Its scope is `apps/*/src` as well as `packages/ui/src`, because §3 already forbids a `*Tx` call from the app. Both have no occurrences today. `own-column-in-ui` comes with move 2. The owner accepted both scopes on 2026-10-11.

## Where this lives

`docs/architecture.md` §2 (the `ui/logic` contract) and new §1 rows: "A row edit's result" (`previewRowEdit`), "A task's own values" (`ownValues`), "Completion lists" (`completionItems`), "Tag ranking" (`rankTags`), "Overdue" (`isOverdue`). Spec IDs whose code moves, with their tests moving to core: [CMD-34], [CMD-43], [CMD-44], [UI-08], [UI-44], [UI-70], [UI-71]. No spec text changes: every move keeps behaviour.

## Sync impact

None: nothing written changes.

## Consequences

- The agent and the quick-add sheet reuse the same rules instead of copies.
- `ui/logic` shrinks; core's quick-entry module grows past its size limit unless the moves land in their own modules (`packages/core/src/completion.ts`, `packages/core/src/row-edit.ts`).
- Until the moves are done, the `own-column-in-ui` signature's count sits in the baseline and goes down with each one.

## Revisit if

A rule turns out to need DOM or layout to decide (then it stays in ui, and this ADR says so for that case).
