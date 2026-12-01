# 244. In a sorted view, a parent shown for context is drawn above each run of its tasks

- Status: **proposed** (2026-12-01): the owner chose the design in conversation ("Repeat the parent", over a parent taking its best subtask's place and over a flat Logbook), after a subtask he completed by accident was hard to find in the Logbook; the design's independent review of the plan, and the owner's acceptance, to come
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

## Plan (to be reviewed independently before the build)

- **Spec first:** [VIEW-11] and [FILT-14] (decisions 1–3).
- **Core:** `layoutOutline` (`packages/core/src/display.ts`, the one place a context level is sorted, ungrouped and per group): for a `fields` sort in `context` mode, the matches are ordered by their own values (as `flat` mode orders them, a leaving task by its values as drawn: a `lingeringSort` beside `lingeringGroups`), then each is emitted with the ancestors not already heading the current run, dimmed unless the ancestor matches and this is its own place. Built with `Map`s, never a scan per row (review item 13).
- **The app and ui, where a row is one per task today:** a dimmed copy's key (as a grouped view's `@group` keys), what the cursor, the selection, keyboard navigation, `drawnBranches`/`withHeld` ([CMD-61]), `keepInView` and the rows' tree lines do with a copy, and grouping by top-level task ([UI-43], `rows.ts`). The design review lists every place that assumes one row per task.
- **Tests:** core `display.test.ts` (the Logbook's case; an older sibling's own place; a completed parent's new subtask; a leaving task's run staying put; ties; *Sort subtasks too* off; a grouped view; manual and `flat` unchanged; nothing counted twice); a store test of the owner's case through the Logbook as seeded; the e2e and snapshot cases the review names.
