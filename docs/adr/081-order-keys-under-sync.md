# 081. Order keys under sync (R-49, Q26, OQ-20)

- Status: accepted (by owner: decisions 1, 2, 4 and 6 on 2026-10-01 in conversation, Q26 of `docs/reviews/2026-10-01-decisions.md`; decision 5's rules on 2026-10-11, OQ-20; the mechanism and decision 5's details on 2026-10-12 in conversation, after reading the overnight summary); amended by ADR 157 (a step's re-write of one value is declared, `rekeyTwins` alone) and ADR 166 (decision 5's order is the drawn order)
- Date: 2026-10-11
- Amends: [TREE-05] (keys are unique with high probability; twins are re-keyed before an insert between them); [CMD-08], [CMD-11] and [TREE-06] (several tasks at once)

## Context

R-49, Q26 and OQ-20. Read in the code on 2026-10-11:

- **Twins.** `generateKeyBetween` is deterministic, so two devices appending under one parent offline give their tasks the same key. Ties are drawn by id (`ORDER BY order_key, id`), but `between()` in `packages/core/src/tasks.ts` then switches to "after a" when the neighbours are equal, so an insert between twins lands after both.
- **Five ways to make a key:** task siblings (`orderKeyFor`), views (`max(order_key)` in SQL, `nextViewOrder`), sidebar groups (`nextSidebarGroupOrder`), properties (`nextPropertyOrder`) and literal `a${i}` keys for the built-in views, valid only up to ten. Four places sort by key by hand (`display.ts`, `allProperties`, `quick-entry.ts`, `testing.ts`), one of them without the id.
- **Several tasks at once (OQ-20).** Each task is placed from what is stored, and a `Tx` doesn't see its own writes, so indenting B and C makes a staircase (A ⊃ B ⊃ C), outdenting A, B and C from under X gives X, B, C, A, and a drag of A, B and C gives C, A, B. "Move to…" a task with several selected gives all of them the same key: twins on one device, with no sync at all.
- `siblingNeighbour` (`commands/defaults.ts`) finds ⌥↑/⌥↓'s neighbour with a filtered query of its own, beside `siblings()`.
- The drag's loop (`task.dropOnTask`) decides, in a command, in which order several dropped tasks are placed.
- `seedLarge` writes one transaction per task because the next task's key needs the previous one stored (the faster large seed, deferred to here; see decision 7).

## Decision

1. **One owner, `packages/core/src/ordering.ts`**, for every ordered table (tasks, views, sidebar groups, properties): `compareOrder(a, b)` by (key, id), plain character order as SQLite compares text; `keyBetween(prev, next, id)`; `appendKey(last, id)`; `seedKeys(n)` for the built-in views (`generateNKeysBetween`, so any number of them get valid keys); `siblingsOf(tx, ctx, parent)`; `taskPositionKey(tx, ctx, parent, position, id)`; `movingBlock(ctx, ids)` (the tasks that move, in tree order). Every key is made by it and every sort by key in code uses `compareOrder`; SQL keeps `ORDER BY order_key, id`.
2. **Keys carry a suffix that differs between rows** (Q26's jitter). `keyBetween` takes the key `fractional-indexing` gives between the neighbours and adds four base-62 characters derived from the new row's id (a hash; the last one never `0`, so the key stays valid for the library), stepping closer to `next` when the plain key is a prefix of it, so the result always lies strictly between the two. Two devices adding tasks at the same spot get different keys, because their ids differ. Mechanism: the id instead of a random number, so the seed datasets and the tests stay deterministic with no new source of randomness, and a key can be recomputed from its row. (On Claude's recommendation; Q26 said "random".)
3. **Positions inside one transaction see that transaction's own writes.** `siblingsOf(tx, ctx, parent)` reads the stored siblings and lays the `Tx`'s pending task writes over them (`Tx.written(table)`: each row written, its values so far, and whether the `Tx` created it), so a task placed after another one moved or created earlier in the same step lands after it. Every task position goes through it: creating, moving, restoring. It fixes OQ-20's class (a write planned from a read that an earlier write in the same `Tx` should have changed) for positions, (On Claude's recommendation.)
4. **Twins** (Q26): the position is (key, id). An insert between two siblings with the same key first gives new keys to the twins from the insertion point on (the next sibling and any after it with the same key), between that key and the next larger one, in their drawn order; then the new key goes between. For a pair, that is the one re-key Q26 names; for three or more it keeps their drawn order. A re-key writes `order_key` and `updated_by` only, not `parent_id`: it isn't a move, and writing the parent again would undo a move another device made meanwhile. (The run of twins on Claude's recommendation.)
5. **Several tasks at once** (OQ-20, the owner): they move as one block, in tree order (the order the list draws them, whatever order they were selected in). A selected task whose ancestor is also selected moves with that ancestor, not on its own, as deleting already does ([TREE-13]).
   - **Move** (`moveTasks`: "Move to…" a task, ⌥↑/⌥↓, a drag): the first goes to the position asked, and each next one right after the one before.
   - **Indent** (`Tab`): each goes under the nearest task above it at its level that isn't selected, after that task's own subtasks, in order; so indenting B and C under A gives A ⊃ B, C. If one of them has no task above it, nothing moves and the reason is shown, as for one task today.
   - **Outdent** (`⇧Tab`): they go after their parent, in order: A, B and C from under X give X, A, B, C.
   - **Drag** (`dropTasks`, an operation now; the command only passes the drop): the block is placed before, after or inside the target, in order.
   (Tree order and selected subtasks on Claude's recommendation.)
6. **Built-in views** get `seedKeys(n)`, which are the same on every device (they must be: every device seeds the same rows; R-45 changes when they are seeded).
7. **The large seed stays one transaction per task.** Positions now see the transaction's writes, but nothing else does: creating a subtask checks that its parent is stored (`liveTask`), and the seed completes and deletes tasks through operations that read the stored task. Batching would need every read inside a `Tx` to see its writes, a larger change than this finding, so the faster large seed stays deferred (`docs/progress.md` → Deferred).

### What makes each rule true

- Decision 1: `ordering.ts` is the only importer of `fractional-indexing` (the signature `order-key-generation`, in `scripts/arch/signatures.ts`, counts any other, and goes to zero); the four hand sorts call `compareOrder`. Tests: `packages/core/src/ordering.test.ts`.
- Decision 2: `keyBetween` is a pure function with a property test (random neighbours and ids: the key lies strictly between, the library accepts it, two ids give two keys); `appendKey` is `keyBetween(last, null, id)`.
- Decision 3: `siblingsOf` is the only reader of siblings for a position (`orderKeyFor` and `siblings()` in `tasks.ts` are gone); `Tx.written` is the only view of the pending writes. Tests: `ordering.test.ts` (a task created and one moved earlier in the same `Tx` are seen; a task moved away isn't).
- Decision 4: `taskPositionKey` re-keys a run of twins before inserting between them. Tests: `ordering.test.ts` (an insert between twins lands between them; three twins keep their order); `tests/sync/order.test.ts` (two replicas append offline under one parent: different keys, the same order on both; then an insert between the two lands between them).
- Decision 5: `moveTasks`, `indentTasks`, `outdentTasks` and `dropTasks` in `packages/core/src/operations/tasks.ts` take ids in any order and move `movingBlock(ctx, ids)`. ⌥↑/⌥↓ is the operation `moveAmongSiblings`, reading siblings through `siblingsOf`. Tests: `packages/core/src/tasks.test.ts` (OQ-20's three measured cases, in a shuffled selection order, and a parent with its child selected), the multi-task tests deferred from ADR 077 unit e4's review (F2); E2E `tests/e2e/keyboard.spec.ts` or the file that tests `Tab` today, for the wiring.
- Decision 6: `seedKeys`; a test that eleven built-ins get valid, increasing keys.
- Decision 7: nothing changes; the seed's determinism test (`tests/integration/fixture.test.ts`) still passes with the new keys, which come from the seed's fixed ids.

## Where this lives

- `packages/core/src/ordering.ts` (new; its row in `docs/architecture.md` §1 was *to build* and now exists), `packages/core/src/tx.ts` (`written`), `packages/core/src/operations/tasks.ts` (`moveTasks`, `indentTasks`, `outdentTasks`, `dropTasks`), `packages/core/src/commands/defaults.ts` (⌥↑/⌥↓ and the drop call operations only; `siblingNeighbour`'s query goes), `views.ts`/`operations/views.ts`/`operations/properties.ts`/`tasks.ts` (keys from `ordering.ts`), `display.ts`, `query.ts`, `quick-entry.ts`, `testing.ts` (sorts through `compareOrder`). All core (§2).
- Spec: [TREE-05], [TREE-06] (`docs/spec/hierarchy.md`), [CMD-08], [CMD-11] (`docs/spec/commands.md`). Searched for [TREE-05], [TREE-06], [CMD-08], [CMD-09] and [CMD-11] in tests and code: the single-task tests keep their checks; the indent test that pinned the old one-by-one behaviour (ADR 077 unit e4) changes to the new rule.

## Sync impact

Keys written from now on differ between devices for the same spot, so concurrent appends don't make twins, and an insert between twins that exist re-keys them first: an extra write of `order_key` on one or more siblings, rare. Moves still write `parent_id` and `order_key` together (§4 rule 6). Two devices that each add several tasks at one spot offline can see the two batches interleave after sync; each device's tasks keep their own order (Q26's accepted cost).

## Consequences

- Keys are four characters longer. Measured (2026-10-12), 200 inserts at one spot: right after the one before, as ⇧Enter does, keys reach 53 characters (42 without the suffix); always first, 32 (3); always before the same task, 33 (36). They grow linearly either way, as fractional keys do.
- Several selected tasks move predictably, in the order they are drawn.
- `R-49`'s migration step "delete `siblingNeighbour`'s query" is done.

## Revisit if

Keys grow long enough to matter (many inserts at one spot); or a view or a property gets "insert between" (it would need twin handling there too).
