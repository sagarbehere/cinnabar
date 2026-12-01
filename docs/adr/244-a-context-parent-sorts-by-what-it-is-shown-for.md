# 244. In a sorted view, a parent shown for context is drawn above each run of its tasks

- Status: **deferred (by owner, 2026-12-01, in conversation)**: the Logbook is made flat instead (ADR 245), this design and its reviewed plan kept until the class shows in another view in real use (B-240). The owner chose the design ("Repeat the parent", over a parent taking its best subtask's place and over a flat Logbook) and, for a view grouped by top-level task, P5 (a)
- Date: 2026-12-01
- Amends: [VIEW-11] (a field sort in `context` mode), [FILT-14] (where a context parent is drawn)
- Relates to: [VIEW-08] (the Logbook's seed: `done`, `completed_at ↓`, context), [CMD-33], [CMD-61], ADR 204 decision 21

## Context

In `context` mode a view shows each matching task under its ancestors, an ancestor that doesn't match drawn dimmed ([FILT-14]). A field sort orders each level's siblings by their own values, empty values last ([VIEW-11]). A dimmed ancestor's own values are not what the view is about: an open parent in the Logbook has no `completed_at`, so it sorts after every top-level task completed, carrying the subtask completed a moment ago with it. The owner found such a subtask only by reading the Logbook through (2026-12-01; reproduced then in a store test, a subtask completed after another task listed below it, run and removed).

A first version of this ADR placed a dimmed parent by its best subtask. Its independent review found that it moves whole branches: while a task leaves (a reopened subtask lingering in the Logbook, its parent's place recalculated), on any edit of a subtask's value (the Inbox, sorted by creation, moving a parent to the top as a subtask is added under it), and with a repeating task's held rows ([CMD-61]) left under an unrelated row; and that a completed parent still buries a subtask completed now. The owner chose instead to draw the parent again where its tasks are.

## Decision

1. **The principle:** in a view in `context` mode sorted by fields, every matching task is placed by its own values, as `flat` mode places it, and keeps its hierarchy by its ancestors drawn above it: each maximal run of consecutive matches under one ancestor is headed by that ancestor's row. An ancestor that doesn't match is drawn dimmed, for context, above each run of its matches, so it can appear more than once; one that matches is drawn as itself where its own values place it, and dimmed, as context, above each other run of its matching descendants. No row moves because another row's values changed.
2. **What follows from it:**
   - The Logbook: a subtask completed now is at the top, under a dimmed copy of its open parent; the parent's older completed subtasks stay where their own times place them, under another copy. A subtask completed now under a parent completed long ago is at the top too, under a dimmed copy of that parent.
   - The Inbox (sorted by creation): adding a subtask under a parent moves nothing else.
   - A task leaving the view (its countdown, [CMD-33]'s 2 seconds) is placed by its values as when it was drawn, as its group already is (`lingeringGroups`), so a run stays where it is until it leaves.
   - Ties keep sibling order, as now; with *Sort subtasks too* off, subtasks keep their manual order under their parent, the runs being of top-level tasks with their subtasks.
   - A grouped view applies the same within each group ([FILT-14] already repeats a parent per group).
   - Unchanged: a manual sort (sibling order is tree order: no runs to split), `flat` mode, and the context rows of the entry row ([CMD-29]), which head the row where it will be made.
3. **[VIEW-11] and [FILT-14]** say so; a dimmed copy is counted nowhere ([UI-04], [UI-10]), as a dimmed parent isn't now.

## Sync impact

None: a way of drawing the list, worked out on each device from what it holds; nothing stored changes.

## Consequences

- The Logbook reads newest first, every completion in its place; a parent with subtasks completed at different times appears dimmed above each of them.
- A view sorted by a date puts each subtask by its date, under a dimmed copy of its parent: the parent can appear several times down the list.
- More rows: a branch whose matches are spread by the sort draws its parent once per run.

## Not chosen

- **A dimmed parent placed by its first subtask** (this ADR's first version): whole branches move as a task leaves and on any edit of a subtask's value; a held repeating task's rows are cut off from their parent; a completed parent still buries a new subtask.
- **The Logbook flat** (new accounts seeded so, existing Logbooks repaired): fixes the Logbook alone, and loses the parent's context there; any other view sorted by a field keeps the problem.

## Plan (reviewed independently 2026-12-01: 6 blocking and 7 minor findings, all folded in below)

### Principles the plan adds (each derived from decision 1; the owner to confirm)

- **P1. *Sort subtasks too* off, in `context` mode.** A match none of whose ancestors matches (a *topmost match*, among its group's matches in a grouped view) is placed by its own values; the matches below it follow it in their manual order. A dimmed parent never decides a place. `flat` mode is unchanged: it sorts every match, as [VIEW-11] says. *Not recommended:* subtasks-off left as it is, keeping this ADR's bug for a subtask whose top-level task doesn't match.
- **P2. Folds.** A fold is kept by core's `foldKey` as now, never by a run (a run's key changes as rows move). So in a list without groups a task's own row and all its copies fold together (`<id>`); in a grouped list its copies in one group fold together (`<id>@<group>`), its own row apart (`<id>`). ← on a matching parent's own row with nothing under it folds its copies' runs.
- **P3. The entry row is a match placed first or last.** Where a new task's place is sorted (its level is sorted, and with *Sort subtasks too* off no ancestor of the new task matches: core decides), the entry row is drawn at the top or the end of the list (of its group), under copies of its parent's chain, as any match is, unless the run there is already that parent's. So nothing moves after Enter ([CMD-29]).
- **P4. A copy's chip** is the task's chip in the view (and in its group, [UI-10]); no number for a run.
- **P5. Grouped by top-level task** ([UI-43]) with a field sort: **to ask the owner.** (a) As now, decided by the top-level row's dimness: runs headed by a matching root's own row first, then the runs headed by a dimmed root row, a matching root's copies among them, each part in the sort's order (no branch moves; a root can appear many times). (b) The root as a group: each root once, its matches below it as runs. But then a root's place comes from its matches, which is the rejected first version's flaw. Recommended: (a). No built-in view sorts by fields and groups by top-level task.
- **P6. A held repeating task** ([CMD-61], "the subtasks drawn below it as they were"): every row drawn of it is held. That is its own row's run, and each run under a copy of it, each run as one `HeldRows`. A dimmed row of it that still heads live rows not held stays live (and not marked held), so those rows keep their parent.
- **P7. A leaving task keeps its values** ([CMD-33], [UI-17]: it stays in place), in flat mode too: today a subtask reopened in a flat Logbook drops to the end. Same class, same unit.
- **P8. Ties by sibling order** ([VIEW-11]'s words): equal values are broken by the manual tree order (`inTreeOrder` with `compareOrder` at every level), not by the sorted walk, whose order depends on ancestors' values. A parent still comes before its subtasks, so a parent equal to its subtask heads it. In flat mode too (today's ties follow the sorted walk, which [VIEW-11] doesn't say). So decision 1's "no row moves because another row's values changed" holds for ties.

### Core (`packages/core/src/display.ts`, the owner of a view's layout)

1. **One order for both modes.** `matchOrder(matches, rowsById, options)`: a stable sort by `fieldOrder` of the matches in manual tree order (P8). In `context` mode with *Sort subtasks too* off, only the topmost matches are sorted, each carrying its matching descendants in tree order (P1). A leaving task is compared by its kept values (`LayoutOptions.lingeringSort: ReadonlyMap<id, SortValue[]>`, beside `lingeringGroups`; P7).
2. **The runs.** For a `fields` sort in `context` mode (ungrouped, and per group in `groupedContext`), `layoutRuns` walks `matchOrder` once with a stack of the rows open above. For each match:
   - its chain is read root first (`ancestor_ids` reversed);
   - the stack is cut to the longest prefix it shares with the chain;
   - each chain ancestor past that prefix is emitted as a **copy** (`dimmed: true`, `matched: false`, `heads: <the match's id>`) and pushed;
   - then the match itself is emitted at its chain's depth, and pushed.
   A match's own row is emitted only at its own place. This is `O(rows emitted)`, `Map`s only. The emitted rows are at most matches × depth; the budget test uses a deep, interleaved fixture.
3. **`OutlineItem` gains** two fields:
   - `heads?: string` (a copy: the first match of the run it heads);
   - `entry?: true` (a copy heading the entry's run: no falsy sentinel).
   A match in a `fields` sort also gains `sortValues?: SortValue[]`: what it is drawn by, which the app keeps when the task starts to leave.
4. **The entry's run (P3).** `LayoutOptions.entry?: { parent: string | null; at: 'first' | 'last' }` replaces `context` where the new task's place is sorted. The entry is laid out as a match with no row, first or last in `matchOrder` (of its group). Its chain is emitted as copies (`entry: true`), unless the run there is its parent's. `Outline.entryAfter` names the row the entry follows **by identity** (`{ id, heads?, entry? }`, or `null` for the top), never by index, which `withHeld`, folds and `buildRows` change.
   - Whether the place is sorted: `entryPlacement` (`placement.ts`) asks core's `newTaskSorted(view, parentChainMatches)`. A level ordered by hand keeps `context` and [CMD-19] as now.
5. **Unchanged:**
   - a manual sort, and the "At a set time" section (manual sorts only);
   - flat mode's rows, but P7 and P8;
   - counts: `count`, `groupCounts` and `shownBelow` count matches, never copies ([UI-04], [UI-10], [UI-43]);
   - `countInGroups` (each copy gets its group's number), and `foldKey` (P2).
6. **`drawnBranches` / `withHeld` ([CMD-61], P6).**
   - `drawnBranches` returns, for each task, its own run and the run under each copy of it, one `HeldRows` each.
   - `withHeld` leaves out a held task's live rows, but keeps a dimmed row that still heads a live row not held.
   - A held branch can hold one task twice (an intermediate parent re-headed within a run): its marks are by row (unit A0), not by id.

### Ui (`packages/ui/src/logic`) and the components

7. **Keys** (`rows.ts`):
   - A copy is keyed `<id>^<heads>` (the entry's: `<id>^+`), then `@<group>` in a group: `rowKey(id, group, copy)`.
   - Parsing: the group is split off at the first `@` (an option id may hold any text); the task is the part before the first `^`. `domIdOfKey` adds `-for-<heads>`.
   - Ids hold neither character: core's are base64url, and **the import refuses a task id that isn't** (a guard for today's `@` keys too; `import-checks.ts`, a stored-reader test that a synced row with such an id still reads). Round-trip tests include an option id holding `^@`.
8. **One way to find a task's row:** `rowOfTask(rows, id, active)`, preferring
   1. the cursor's copy when it is that task's;
   2. the task's own row (`item.matched`, no `heads`);
   3. its first row drawn.

   It replaces every "first row of the task": `keyIn` and `chosenIn` (`selection.ts`), `tintedKeys`' fallback and `followRows`' `same` (`list-cursor.ts`; `followRows` takes the copy nearest the one the cursor was on), `editingKey` (`TaskList.vue`), `startDrag` (`apps/app/src/drag.ts`: the pressed row's key, for its depth), `rowOf` (`entry-place.ts`) and `taskGroupIn` (`entry-group.ts`). Picking a parent in the palette then lands on its own row, not a copy above it.
9. **Marks by row, not by task:**
   - held: `held?.has(r.row.id)` → by key (`TaskList.vue`), `heldIdsOf` → `heldKeysOf`, `heldStepOf` by key, `navigable`'s filter by key (`loading.ts`), `heldDataOf` applied to held rows only;
   - lingering: `lingerOf` marks the task's own row only;
   - `markLeft` (`linger.ts`) reads the group, time and sort values from the own row (a bug today in grouped views: the last row drawn wins); `watch` dedupes its ids.
10. **Unchanged, verified:** cursor moves, the ⇧ range and the tint work on keys ([UI-54] decision 16), the virtual list's keys and heights, `keepInView`, and `draggedSubtree` (every copy's run moves with its task, as its subtree). `onlyContext` (`entry-watches.ts`) asks for the entry's copy (`entry`). Folding (`folding.ts`) is as P2.

### Spec

- [VIEW-11]: each match by its own values in `context` mode, its ancestors above each run; P1; P8.
- [FILT-14]: a parent drawn above each run, dimmed; as itself where its values place it.
- [CMD-29]: P3. [CMD-55]: P2. [CMD-61]: P6. [UI-43]: P5, once the owner answers.

### Consequences to add

**Upcoming** (sorted by do date, grouped by it, drawn as a tree) changes look. Within a day, a subtask with an earlier time than its parent's other subtasks is drawn by its time under a copy of its parent. The Logbook changes as decided.

### Units (each with its per-commit review)

- **A0 (no behaviour change: core still draws one row per task):**
  - keys (7) and the import's id refusal;
  - `rowOfTask` (8);
  - marks by row (9);
  - `drawnBranches` returning a list per task (6, one run today);
  - P7 and P8 with their spec words ([VIEW-11], [CMD-33]).

  Tests use hand-built outlines with copies.
- **A1:** the spec ([VIEW-11], [FILT-14], [CMD-29], [CMD-55], [CMD-61], [UI-43]); core 1–6 with the entry's run; `entry-place.ts`'s anchor by `entryAfter`. One unit, so [CMD-29] never breaks between pushes.
- Then a full run (`verify:commit`), and the owner's check of the Logbook and Upcoming on the Mac.

### Tests

- **Core** `display.test.ts`, each naming its spec ID:
  - the owner's case;
  - a completed parent's later subtask;
  - a matching parent as itself and dimmed above another run;
  - an intermediate re-headed within a run;
  - ties (a parent equal to its subtask heads it);
  - a property test: changing one task's value keeps every other match's relative order (P8);
  - P1 in context, flat with subtasks off unchanged;
  - P1 per group;
  - a leaving task keeping its values, context and flat (P7);
  - grouped runs;
  - manual unchanged;
  - counts, copies counted nowhere;
  - `drawnBranches` and `withHeld` with runs under copies (P6);
  - the entry's run first, last, joining its parent's run, and under a matching grandparent with subtasks off (stays in manual order);
  - `entryAfter` surviving `withHeld`;
  - 10,000 tasks in a deep, interleaved Logbook within the layout's budget.
- **Ui:**
  - keys' round trips, with an option id holding `^@`;
  - `rowOfTask`;
  - `followRows` to the nearest copy;
  - tint and the ⇧ range across copies;
  - held and lingering marks on one row of several.
- **App** store tests:
  - the owner's case through the Logbook as seeded;
  - a subtask reopened in the Logbook stays 2 seconds where it was;
  - picking a parent from the palette selects its own row;
  - a fold on a copy;
  - a repeating parent with runs under copies, completed in a sorted view (P6);
  - an import refusing a bad id.
- **End to end:**
  - the Logbook by keyboard: complete a subtask, ↓ through copies, `X` on a copy;
  - the entry row in a view sorted by creation, subtasks on;
  - a sweep of `complete`, `repeat` and `linger-repeat` specs that pick rows by name in views sorted by fields;
  - a snapshot of the Logbook with a repeated parent (macOS).
