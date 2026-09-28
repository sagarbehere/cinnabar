# 023. Views show only what their filter matches; parents show their open subtasks

- Status: accepted (by owner, 2026-09-28)
- Date: 2026-09-28

## Context

OQ-02 added a "Show N completed" row under every shown parent in `context` mode: done and cancelled direct children, collapsed by default, with a per-view `completed_children` option. In daily use the owner found it hard to read:

- It shows completed tasks in views whose filter says `open`, so it overrides the view's own filter: a hidden rule.
- It ignores when a task was completed: Today showed every completed subtask, not the ones completed today. Fixing that per view ("completed today", "yesterday", …) has no natural end.
- The progress chip "N of M" (closed of all direct children) sat next to it, counting a different scope and unrelated to what the view showed.

Meanwhile, what the row offered is covered elsewhere: feedback and undo right after completing (the countdown, [UI-17], and Undo); reopening something completed by mistake (Undo, the Logbook); seeing what's done inside a task (the All tasks view, or any view whose filter matches completed tasks).

## Decision

1. **A view shows exactly what its filter matches.** The "Show N completed" row, its local expanded state and `layout_opts.completed_children` are removed ([UI-14], [UI-15], [UI-16] retired). A view that wants completed tasks includes them in its filter (e.g. `open | completed >= today`).
2. **A completed task lingers for its countdown and then leaves the view** ([UI-17]).
3. **The chip on a parent is the number of open tasks below it, at every level**, parents in between included; it reads the same in every view, with the tooltip and screen-reader label "N open subtasks, at all levels", and is absent when nothing below is open ([UI-10]). The done count and "shown here" were considered and dropped: each number now has one meaning.
4. **The header shows how many tasks the view matches** next to the date ([UI-04]), the same count as the sidebar.

This supersedes the resolution of OQ-02.

## Consequences

- Simpler list: one row kind (tasks) besides date headings; no per-view display option for completed subtasks.
- Stored `completed_children` values stay in synced data (the schema is append-only) and are ignored.
- The open count is computed for the rows being displayed, from `tasks_v.ancestor_ids`.

## Revisit if

The owner misses seeing completed subtasks in place often enough that a filter-based view doesn't cover it.
