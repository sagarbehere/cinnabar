# 183. A refresh reloads only the rows in view

- Status: accepted (by owner's delegation, 2026-10-20), D51; the owner asked for every query near instantaneous at 10,000 tasks (2026-10-23)
- Date: 2026-10-23
- Amends: ADR 179 (which rows a refresh loads)

## Context

Since ADR 179 the list loads a row's data (`queryTasks` by id) only when it scrolls into view. The cache kept every row loaded while it stayed in the open view's outline, and every refresh reloaded all of them (`reloadRows`, forced), whether on screen or not. A new scroll measurement in the browser benchmark (a flick through Anytime, 60 screens) found the cost: afterwards Today held 1,367 cached rows of its 4,703, and a completion took 488 ms instead of 45 ms in Chromium at 10,000 tasks. So scrolling a long view made every change after it slow.

## Decision

1. **The list says which task rows it shows** (the virtualizer's rows, overscan included), each time that changes, not only the ones without data; the store keeps that set and loads what isn't cached (`rowsInView`).
2. **A refresh reloads the rows in view, the selected tasks and the view's top-level context rows, and drops every other cached row.** A dropped row loads again when it scrolls back into view, as any row does.

## Where this lives

`apps/app/src/state/loading.ts` (`rowCache`: `rowsInView`, `reloadRows`); `packages/ui/src/components/TaskList.vue` (`range`: every task row in view); `apps/app/src/App.vue` (wires `range` to `rowsInView`). A store test of the rows a refresh reloads; ADR 178's benchmark measures the scroll and a completion after it.

## Sync impact

None: it reads; it writes nothing.

## Consequences

- Measured (Chromium, 10,000 tasks): a completion after the flick through Anytime, with 1,367 rows cached, 488 → 359–407 ms. Measuring it showed that the benchmark's completion (120 ms budget, 45 ms measured) had clicked a task with open subtasks, so it timed [TREE-11]'s question; a real completion takes 311–329 ms: the list's refresh about 190 ms, the counts about 70 (B-59, D53).
- A row scrolled away and back after a refresh costs one more read of its task (about 30 ms for a screenful at 10,000 tasks); before, it cost every refresh.
- Something that needs a task's row outside the view reads it itself (the pane reads the selected tasks, which stay cached).

## Revisit if

A screen needs the data of rows it doesn't show without reading them.
