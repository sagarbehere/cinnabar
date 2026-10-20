# 158. A move in a view's plan takes the new branch's values (R-171, R-172)

- Status: **accepted (by owner, 2026-10-20, in conversation)**: the planner predicts with the new parent's values (asked on R-171, option "New parent's values"); R-171 and R-172 as `docs/reviews/2026-10-20-architecture-review.md` frames them. Decision 6 and the writers' fresh read (decision 4) **accepted (by owner's delegation, 2026-10-20)**: D1 and D2 of `docs/reviews/2026-10-20-delegated-decisions.md`
- Date: 2026-10-20
- Amends: [INV-26] (what the check after merging sees: after a parent change, and after a clear); ADR 084 decision 4 (a typed option on a new task adds to what it shows, on every creation path)

## Context

R-171: a drop, *Move to…*, or a task created in a view whose rules move the task can leave it outside that view. A move clears the task's own inherited yes/no values ([TREE-15]), so it shows the new branch's, and the other inherited fields it doesn't hold itself show the new branch's too. The planner (`planViewRules`, filter's `invertFilter` and `applyChanges`) judged the task as if it kept its old values: a task created in `under:X & !inbox` with X in the Inbox planned only "parent → X" and inherited yes; a task with its own inbox yes dropped on `under:X & inbox`, X's own no, lost its yes to the move. The writer (`applyChangesTx`) wrote the flags only where they differed from the values read before the move, so a rule's value equal to the one the move cleared was never written back.

R-172: a multi-select option typed on a new subtask replaced what it inherits (parent [Laptop], typed [Phone], result [Phone]), where [DATA-31] says adding an option by any path adds to what the task shows. Rules already did this; typed values bypassed it.

The planner runs synchronously (a drag's preview, `apps/app/src/drag.ts`; the view editor's check), so what a task inherits under a parent must be in the schema it is given. `loadSchema` reads every task row already, in about 13 ms on 10,000 tasks; a `tasks_v` projection of every task costs as much as opening a view.

## Decision

1. **The inverter's context knows what a child of each task inherits**: `InvertContext.inheritedUnder(parentId)`, each inherited field's value by its field name. Core builds it in `loadSchema` from each task's own values of the inherited fields (the built-in columns in its existing scan; each inherited property's through `storedValues`), walking `ancestorsOf`' chain, `tasks_v`'s rule: the nearest own value up a chain that reaches the top level; nothing in or below a loop, or deeper than `MAX_DEPTH`. A test holds it to `tasks_v` on random trees.
2. **A parent change comes first** in `applyChanges`, as in the write (the move, then the values): after it, an inherited yes/no field reads as the task's own value if a later change sets it, else what the new parent passes down ([TREE-15] clears the own one); any other inherited field reads as its own value, else the new parent's. At the top level each yes/no field keeps its effective value, as its own, and other inherited fields read as their own.
3. **The inverter plans on the moved task**: when its changes move the task, it inverts the filter again on the task as moved and keeps the move with what that second pass adds, so a flag the new branch gives wrongly gets an explicit own value, and one it gives rightly gets none. [INV-24]'s check uses the same `applyChanges`.
4. **The write takes the plan's values after the move**: `afterRules` starts from the task's own values as the move leaves them, then applies the changes; `applyChangesTx` passes the yes/no values of the fields its rules name to the move (`moveTaskTx`'s `flags`); the move works out what [TREE-15] leaves for the inherited fields it finds when it writes, lays those values over it, writes each once (ADR 157) and returns what it wrote; the rest is the difference from the task's values with those laid over them, and a yes/no field the rules don't name is left as the move left it (review F1 of f37ab59). A multi-select option a rule adds after a move adds to what the task shows under its new parent, which the writer reads from `tasks_v` when it writes (`passedDown`, under the same rule: nothing below a loop or past MAX_DEPTH), not from the schema's lookup: a schema can be older than the step (D2). For the same reason the move works out what [TREE-15] leaves when it writes, and lays the rules' values over it. Between the changes of one step, a field a change leaves without an own value (a clear, a list emptied) shows what its parent passes down, in the prediction and the write alike, so a later add adds to that.
5. **A typed multi-select value on a new task adds to what it would show** ([DATA-31]): every creation path (`createTask` with or without a view; quick entry; the agent) applies typed options as `add` changes through `afterRules`, over what the task inherits under the parent it is created under (after its view's rules).
6. **A field the changes leave the task without a value of its own shows what its parent passes down** in the prediction too: a `clear`, or a multi-select list emptied ([DATA-40]: an empty list is no value). [INV-26]'s old reading (a cleared field is empty) was not conservative for a negated test (`!inbox`, `!has Laptop`): it predicted a match the write didn't make (D1).

## Where this lives

`packages/filter/src/invert.ts` (`InvertContext.inheritedFields`/`inheritedUnder`, `applyChanges`, `invertFilter`); `packages/core/src/inherited-under.ts` (`inheritedUnderOf`, built by `loadSchema` in `query.ts`; it reads properties' own values through `storedValues`, moved to `stored-values.ts` below `query.ts`, with `parsedJson` moved to `json.ts`); `packages/core/src/rule-changes.ts` (`afterRules`, `parentAfter`, `movedFlags`); `packages/core/src/into-view.ts` (moved out of `views.ts`: `applyChangesTx`, `createTaskInViewTx`, `newTaskValues`, `passedDown`); `packages/core/src/tasks.ts` (`moveTaskTx(tx, ctx, id, { parent, position, flags })`); `packages/core/src/operations/tasks.ts` (`createTask` without a view goes through `newTaskValues`). Spec: [INV-26], [TREE-15] (a rule's flag after a move), [DATA-31] (typed options on creation). Tests that name [INV-26], [DROP-01], [TREE-15], [DATA-31] are rerun; none keeps the old behaviour alive.

## Sync impact

What is written doesn't change in kind: the same columns and rows, now with the values the plan meant. The move's flags and a rule's flags are one write per column (ADR 157). Two devices moving or dropping one task merge as before (column by column; `parent_id`/`order_key` together).

## Consequences

Views that combine `under` with an inherited field now place tasks they promised to place. `loadSchema` reads the inherited fields' own values too (measured against `test:perf`'s `loadSchema` baseline). A property test (`rule-changes.test.ts`) holds the write to the prediction: random change lists with a move, on a task under a branch, at the top level or under a synced loop, with inherited yes/no fields (built-in and a property), dates and a multi-select, written and read back, compared with `applyChanges`; the review's counterexamples run every time as fixed examples. A view's `matches` after a drop follows from it and [INV-24]'s check; `into-view.test.ts` shows it for R-171's two probes.

## Revisit if

`loadSchema`'s extra read costs more than its budget, or the iPhone's planner needs the lookup without the whole schema.
