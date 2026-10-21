# 166. Several tasks move, and indent finds its parent, in the order the list draws them (R-175, Q79)

- Status: **accepted** (the rule by owner, 2026-10-20, Q79 of `docs/reviews/2026-10-20-decisions.md`: the drawn order; "above" is the nearest task drawn above at its level, in the same group; the mechanism by owner's delegation, 2026-10-20)
- Date: 2026-10-21
- Amends: ADR 081 decision 5 ("tree order" becomes the drawn order); [CMD-08], [CMD-11], [TREE-06]

## Context

ADR 081 decision 5 moved several tasks "in tree order (the order the list draws them)": true only in a view sorted by hand with nothing hidden. `movingBlock` orders by `order_key`, and `indentTasks` takes the previous stored sibling, so in a view sorted by a field (the Inbox, newest first; Upcoming; the Logbook) Tab can indent a task under one drawn below it, and a block lands in an order nobody saw. In any view, the previous stored sibling can be one the filter hides (R-175).

What the list draws is not the outline core returns: the app's `buildRows` (`packages/ui/src/logic/rows.ts`) puts a view grouped by top-level task's dimmed branches after the matching tasks, gives each date group a heading (a parent shown for context can be drawn in several), and leaves out a collapsed task's subtasks. Only the app has those rows (`listRows`, `apps/app/src/state/loading.ts`).

## Decision

1. **The drawn rows travel with the command.** A command's target pins the list's rows as drawn when its job is queued (ADR 055), by reference (the computed array is never changed in place), and the command context carries them: `CommandContext.drawn`, typed in core as `DrawnRow`, a heading or a task with its depth, which the UI's `ListRow` satisfies as it is. A target with no list (a screen in the list's place, a view's own action) has none.
2. **Core decides from them** (`packages/core/src/drawn.ts`, pure): `drawnOrder` puts tasks in the order of their first drawn row; `drawnNeighbour` is the nearest task drawn above (or below) a task's first row at its depth, not among those moving, with nothing shallower and no heading between (a heading starts a group). In a flat view every task is at one depth, so it is the task drawn above.
3. **The operations take them.** `movingBlock(ctx, ids, drawn)`, and through it `moveTasks`, `dropTasks`, `indentTasks` and `outdentTasks`, order the block by `drawnOrder`; a moving task the list doesn't draw (collapsed under a moving one, or not in the view) keeps its tree order after the drawn ones. `indentTasks` puts each task under the task drawn above it, and refuses as before when there is none. `moveAmongSiblings` (⌥↑ ⌥↓, [CMD-09]) passes the sibling drawn next to it, so one the filter hides is passed over; in a flat view the task drawn next to it may have another parent, and then it stays.
4. **No list, the stored order.** A caller with no list (the agent; tests of the operations alone) passes none, and gets ADR 081's tree order and previous stored sibling: the spec says so.

## Consequences

- In the Inbox, Tab indents under the task drawn above; ⌥↑ in a filtered view sorted by hand moves past the task shown above, not a hidden one; a block moved in Upcoming keeps the order drawn; a sibling the filter hides is never the new parent.
- A task drawn in several date groups is found at its first row.
- Tests: `packages/core/src/drawn.test.ts` (the order, the task above: depth, a heading, moving tasks, a flat view); `packages/core/src/tasks.test.ts` (indent in a field-sorted view, a hidden sibling, a block's order); `apps/app/src/state/commands.test.ts` (the key's target carries the drawn rows).
