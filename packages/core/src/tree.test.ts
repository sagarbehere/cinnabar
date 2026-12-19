import { taskPropId } from './ids';
import { createProperty } from './operations/properties';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { movingBlock } from './ordering';
import { descendantIds, descendantsOfAll, queryTasks } from './query';
import { inTx } from './tx';
import { deleteTaskTx, listTrash, trashedBranch } from './trash';
import { moveTaskTx, createTaskTx, openBelowAll } from './tasks';
import { trashed } from './lifecycle';
import { createTestCore, MANY_WRITES_MS, readTask, type TestCore, writtenElsewhere, runOp } from './testing';
import { inTreeOrder, MAX_DEPTH, TOO_DEEP, tooDeep } from './tree';
import { deleteTasks, indentTasks, moveTasks, outdentTasks } from './operations/tasks';

// Walks of the stored tree (R-09): each ends on a parent cycle that sync made, before maintenance() repairs it.

/**
 * Tasks "Level 0" … "Level n" down one chain, `Level i` with i tasks above it; a level past MAX_DEPTH arrives by sync, as
 * only sync can make it ([TREE-01]). Each level's id, by its number.
 */
async function chain(t: TestCore, n: number, top: { someday?: boolean } = {}): Promise<string[]> {
  const levels = [await t.task({ title: 'Level 0', ...top })];
  for (let i = 1; i <= n; i++) {
    const above = levels[i - 1] as string;
    if (i <= MAX_DEPTH) levels.push(await t.task({ title: `Level ${i}`, parentId: above }));
    else {
      levels.push(await t.task({ title: `Level ${i}` }));
      await writtenElsewhere(t, 'task', levels[i] as string, { parent_id: above });
    }
  }
  return levels;
}

describe('walking the task tree', () => {
  it(
    '[TREE-08] [FILT-13] the schema’s ancestors are tasks_v’s: none in or below a synced cycle or past MAX_DEPTH, none above a parent that is gone (R-09c)',
    async () => {
      const t = createTestCore();
      const x = await t.task({ title: 'X' });
      const a = await t.task({ title: 'A', parentId: x });
      const b = await t.task({ title: 'B', parentId: a });
      await t.task({ title: 'C', parentId: b });
      await writtenElsewhere(t, 'task', a, { parent_id: b }); // A ⇄ B, with C below the loop
      const gone = await t.task({ title: 'Gone' });
      await t.task({ title: 'Orphan', parentId: gone });
      await writtenElsewhere(t, 'task', gone, trashed('2026-09-27T10:00:00.000Z')); // the parent alone, as sync can (Q32)
      await chain(t, MAX_DEPTH + 1);
      const schema = await t.schema();
      const rows = await queryTasks(t.ctx, schema);
      const differ = rows.filter(
        (r) => JSON.stringify(r.ancestor_ids ?? null) !== JSON.stringify(schema.invert.ancestorIdsOf(r.id) ?? null),
      );
      expect(differ.map((r) => r.title)).toEqual([]);
      // Each case is really there: tasks_v gives these no ancestors, and the orphan none above it.
      expect(
        rows
          .filter((r) => r.ancestor_ids == null)
          .map((r) => r.title)
          .sort(),
      ).toEqual(['A', 'B', 'C', `Level ${MAX_DEPTH + 1}`]);
      expect(rows.find((r) => r.title === 'Orphan')?.ancestor_ids).toEqual([]);
    },
    MANY_WRITES_MS,
  ); // B-73

  it('[TREE-08] down and up through a synced cycle, the walks end and name each task once', async () => {
    const t = createTestCore();
    const x = await t.task({ title: 'X' });
    const a = await t.task({ title: 'A', parentId: x });
    const b = await t.task({ title: 'B', parentId: a });
    const c = await t.task({ title: 'C', parentId: b });
    await writtenElsewhere(t, 'task', a, { parent_id: b }); // with B under A: a loop

    expect((await descendantIds(t.ctx, a)).sort()).toEqual([b, c].sort());
    expect(await descendantIds(t.ctx, x)).toEqual([]);
    // Many roots in one walk: the same tasks as a walk from each, each once, the loop ended too (review F2 of acd753d).
    expect((await descendantsOfAll(t.ctx, [a, b, x])).sort()).toEqual([a, b, c].sort());
    const block = await movingBlock(t.ctx, [c]);
    expect(block).toEqual([c]);
  });

  it('[TREE-03] the tasks below many roots, in one walk per 500 of them: a live subtree each, each task once, a deleted subtask left out', async () => {
    const t = createTestCore();
    const roots: string[] = [];
    for (let i = 0; i < 501; i++) roots.push(await t.task({ title: `Root ${i}` })); // past one query's 500
    const first = await t.task({ title: 'Under the first', parentId: roots[0]! });
    const below = await t.task({ title: 'Under that', parentId: first });
    const last = await t.task({ title: 'Under the last', parentId: roots[500]! });
    const gone = await t.task({ title: 'Deleted', parentId: roots[1]! });
    await inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, gone));
    expect((await descendantsOfAll(t.ctx, roots)).sort()).toEqual([first, below, last].sort());
    expect((await descendantsOfAll(t.ctx, [roots[0]!, first])).sort()).toEqual([first, below].sort()); // a root below a root: listed once
    expect(await descendantsOfAll(t.ctx, [])).toEqual([]);
  });

  it('[TREE-08] [TREE-02] tasks selected in and below a synced cycle each move as their own top, as tasks_v gives them no ancestors (R-09d)', async () => {
    const t = createTestCore();
    const x = await t.task({ title: 'X' });
    const a = await t.task({ title: 'A', parentId: x });
    const b = await t.task({ title: 'B', parentId: a });
    const c = await t.task({ title: 'C', parentId: b });
    await writtenElsewhere(t, 'task', a, { parent_id: b }); // A ⇄ B, with C below the loop
    expect((await movingBlock(t.ctx, [c, b, a])).sort()).toEqual([a, b, c].sort());
    // In a sound branch a selected subtask still goes with its parent.
    const y = await t.task({ title: 'Y' });
    const z = await t.task({ title: 'Z', parentId: y });
    expect(await movingBlock(t.ctx, [z, y])).toEqual([y]);
  });

  it('[TREE-08] [UI-10] a task in a synced cycle counts the open tasks below it once each', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'A' });
    const b = await t.task({ title: 'B', parentId: a });
    const c = await t.task({ title: 'C', parentId: b });
    await writtenElsewhere(t, 'task', a, { parent_id: b });
    const counts = Object.fromEntries(
      (await queryTasks(t.ctx, await t.schema(), { ids: [a, b, c] })).map((r) => [r.id, r.open_descendant_count]),
    );
    expect(counts).toEqual({ [a]: 2, [b]: 2, [c]: 0 });
  });

  it('[UI-10] [TREE-11] the open count is exactly the open tasks below that completing a task asks about, for any tree', async () => {
    const node = fc.record({
      parent: fc.nat(),
      status: fc.constantFrom('open', 'done', 'later', null), // `later`: a status this version can't read, read as open
      trashed: fc.boolean(),
    });
    await fc.assert(
      fc.asyncProperty(fc.array(node, { minLength: 1, maxLength: 8 }), fc.nat(), async (nodes, cycle) => {
        const t = createTestCore();
        const ids: string[] = [];
        for (const [i, n] of nodes.entries()) {
          const parent = n.parent % (i + 1) === i ? null : ids[n.parent % (i + 1)]!;
          ids.push(await t.task({ title: `T${i}`, ...(parent ? { parentId: parent } : {}) }));
          await writtenElsewhere(t, 'task', ids[i]!, { status: n.status });
        }
        await writtenElsewhere(t, 'task', ids[0]!, { parent_id: ids[cycle % ids.length]! }); // a cycle sync may make
        const trashed = ids.filter((_, i) => nodes[i]!.trashed && i > 0);
        if (trashed.length) await runOp(t, deleteTasks, { ids: trashed });
        for (const r of await queryTasks(t.ctx, await t.schema()))
          expect([r.title, r.open_descendant_count]).toEqual([r.title, (await openBelowAll(t.ctx, [r.id])).length]);
      }),
      { numRuns: 40 },
    );
  });

  it('[TREE-08] [UI-63] a deleted branch that sync made into a cycle in the Trash: the walks end', async () => {
    const t = createTestCore();
    const x = await t.task({ title: 'X' });
    const a = await t.task({ title: 'A', parentId: x });
    const b = await t.task({ title: 'B', parentId: a });
    await inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, x));
    await writtenElsewhere(t, 'task', a, { parent_id: b }); // A and B, deleted together, now under each other
    expect((await trashedBranch(t.ctx, a)).ids.sort()).toEqual([a, b].sort());
    expect((await listTrash(t.ctx)).map((r) => [r.title, r.subtasks])).toEqual([['X', 0]]);
  });

  describe('[TREE-08] [TREE-15] a task moved to the top level keeps the yes/no values tasks_v shows it, wherever its walk up ends (R-09d)', () => {
    /** Moves `id` to the top level and returns its Someday before and after. */
    const moveToTop = async (t: TestCore, id: string) => {
      const before = (await readTask(t, id))?.someday;
      await inTx(t.ctx, async (tx) => void (await moveTaskTx(tx, t.ctx, id, { parent: null })));
      return { before, after: (await readTask(t, id))?.someday };
    };

    it('in a synced cycle: tasks_v shows its own value, so a Someday inside the loop isn’t taken', async () => {
      const t = createTestCore();
      const a = await t.task({ title: 'A' });
      const b = await t.task({ title: 'B', parentId: a });
      const c = await t.task({ title: 'C', parentId: b, someday: true });
      await writtenElsewhere(t, 'task', a, { parent_id: c }); // A under C: a loop of three, with C's Someday nearest to A
      expect(await moveToTop(t, a)).toEqual({ before: false, after: false });
    });

    it('below a synced cycle: nothing above it counts', async () => {
      const t = createTestCore();
      const a = await t.task({ title: 'A', someday: true });
      const b = await t.task({ title: 'B', parentId: a });
      const e = await t.task({ title: 'E', parentId: b });
      await writtenElsewhere(t, 'task', a, { parent_id: b }); // A ⇄ B, with E below the loop
      expect(await moveToTop(t, e)).toEqual({ before: false, after: false });
    });

    it(
      'past MAX_DEPTH: nothing above it counts',
      async () => {
        const t = createTestCore();
        const levels = await chain(t, MAX_DEPTH + 1, { someday: true });
        expect(await moveToTop(t, levels[MAX_DEPTH + 1] as string)).toEqual({ before: false, after: false });
      },
      MANY_WRITES_MS,
    ); // B-73: a chain written row by row

    it('[DATA-15] a value above it that isn’t JSON reads as not set, so the one tasks_v shows from further up becomes its own (ADR 124 decision 5)', async () => {
      const t = createTestCore();
      const urgent = await runOp(t, createProperty, { key: 'urgent', name: 'Urgent', type: 'boolean' });
      await writtenElsewhere(t, 'property_def', urgent, { inherited: 1 });
      const a = await t.task({ title: 'A', props: { urgent: true } });
      const b = await t.task({ title: 'B', parentId: a });
      const c = await t.task({ title: 'C', parentId: b });
      await writtenElsewhere(t, 'task_prop', taskPropId(t.ctx, b, urgent), {
        task_id: b,
        property_id: urgent,
        value: 'yes',
        isDeleted: 0,
      }); // not JSON
      expect((await readTask(t, c))?.urgent).toBe(true);
      await inTx(t.ctx, async (tx) => void (await moveTaskTx(tx, t.ctx, c, { parent: null })));
      expect((await readTask(t, c))?.urgent).toBe(true);
    });

    it('B-104: several moved together, each judged by its own walk up: one in a synced cycle, one below it, two in sound branches', async () => {
      const t = createTestCore();
      const a = await t.task({ title: 'A', someday: true }); // in the loop: nothing below it takes it
      const b = await t.task({ title: 'B', parentId: a });
      await t.task({ title: 'C', parentId: b, someday: true });
      const looped = await t.task({ title: 'L', parentId: b });
      await writtenElsewhere(t, 'task', a, { parent_id: b }); // A ⇄ B: L below the loop, B's Someday-yes child C beside it
      const p = await t.task({ title: 'P', someday: true });
      const q = await t.task({ title: 'Q', parentId: p, someday: false });
      const nearer = await t.task({ title: 'R', parentId: q });
      const far = await t.task({ title: 'S', parentId: p });
      const ids = [b, looped, nearer, far];
      const before = await Promise.all(ids.map(async (id) => (await readTask(t, id))?.someday));
      await inTx(t.ctx, (tx) => moveTasks(tx, t.ctx, { ids, parent: null }));
      expect(await Promise.all(ids.map(async (id) => (await readTask(t, id))?.someday))).toEqual(before);
      expect(before).toEqual([false, false, false, true]);
    });

    it('in a sound branch: its nearest ancestor’s value becomes its own', async () => {
      const t = createTestCore();
      const a = await t.task({ title: 'A', someday: true });
      const b = await t.task({ title: 'B', parentId: a, someday: false });
      const c = await t.task({ title: 'C', parentId: b });
      expect(await moveToTop(t, c)).toEqual({ before: false, after: false });
      const d = await t.task({ title: 'D', parentId: a });
      expect(await moveToTop(t, d)).toEqual({ before: true, after: true });
    });
  });
});

describe('[TREE-01] tasks nest up to MAX_DEPTH levels; a move, a new subtask or an import makes none deeper (Q80)', () => {
  const create = (t: TestCore, parentId: string) =>
    inTx(t.ctx, async (tx) => void (await createTaskTx(tx, t.ctx, await t.schema(), { title: 'New', parentId })));
  const move = (t: TestCore, id: string, parent: string) =>
    inTx(t.ctx, async (tx) => void (await moveTaskTx(tx, t.ctx, id, { parent })));

  it(
    '[TREE-01] a new subtask may have MAX_DEPTH tasks above it, and no more',
    async () => {
      const t = createTestCore();
      const levels = await chain(t, MAX_DEPTH);
      await expect(create(t, levels[MAX_DEPTH] as string)).rejects.toThrow(TOO_DEEP);
      await create(t, levels[MAX_DEPTH - 1] as string);
      expect(Math.max(...(await queryTasks(t.ctx, await t.schema())).map((r) => Number(r.depth)))).toBe(MAX_DEPTH);
    },
    MANY_WRITES_MS,
  ); // B-73: a chain written row by row

  it(
    '[TREE-01] a move, or an indent, is refused when its branch would reach deeper; nothing is written',
    async () => {
      const t = createTestCore();
      const levels = await chain(t, MAX_DEPTH - 1);
      const a = await t.task({ title: 'A' });
      const b = await t.task({ title: 'B', parentId: a }); // A's branch is two levels: under Level 255, B would be 257 down
      await expect(move(t, a, levels[MAX_DEPTH - 1] as string)).rejects.toThrow(TOO_DEEP);
      expect((await readTask(t, a))?.parent_id).toBeNull();
      await move(t, a, levels[MAX_DEPTH - 2] as string); // under Level 254, B is 256 down: allowed
      expect((await readTask(t, b))?.depth).toBe(MAX_DEPTH);
      // An indent goes through the same move: A under the sibling above it would put B 257 down.
      const sibling = await t.task({
        title: 'Sibling',
        parentId: levels[MAX_DEPTH - 2] as string,
        position: { before: a },
      });
      await expect(inTx(t.ctx, async (tx) => void (await indentTasks(tx, t.ctx, { ids: [a] })))).rejects.toThrow(
        TOO_DEEP,
      );
      expect((await readTask(t, a))?.parent_id).toBe(levels[MAX_DEPTH - 2]);
      expect((await readTask(t, sibling))?.depth).toBe(MAX_DEPTH - 1);
    },
    MANY_WRITES_MS,
  ); // B-73: a chain written row by row

  it(
    '[TREE-01] in a tree sync made too deep, a reorder and an outdent are allowed: they make nothing deeper (review F1)',
    async () => {
      const t = createTestCore();
      const levels = await chain(t, MAX_DEPTH + 2);
      const deep = levels[MAX_DEPTH + 1] as string; // MAX_DEPTH + 1 tasks above it, its own subtask further down
      const sibling = await t.task({ title: 'Sibling' });
      await writtenElsewhere(t, 'task', sibling, { parent_id: levels[MAX_DEPTH] as string });
      await move(t, sibling, levels[MAX_DEPTH] as string); // the same parent: a reorder, to the end
      await inTx(
        t.ctx,
        async (tx) =>
          void (await moveTaskTx(tx, t.ctx, sibling, {
            parent: levels[MAX_DEPTH] as string,
            position: { before: deep },
          })),
      );
      await inTx(t.ctx, async (tx) => void (await outdentTasks(tx, t.ctx, { ids: [deep] })));
      expect((await readTask(t, deep))?.parent_id).toBe(levels[MAX_DEPTH - 1]);
    },
    MANY_WRITES_MS,
  ); // B-73: a chain written row by row

  it('[TREE-01] [TREE-09] a parent in a loop sync made is the repair’s: a move under it is allowed, as before', async () => {
    const t = createTestCore();
    const x = await t.task({ title: 'X' });
    const y = await t.task({ title: 'Y', parentId: x });
    await writtenElsewhere(t, 'task', x, { parent_id: y }); // X ⇄ Y
    const a = await t.task({ title: 'A' });
    await move(t, a, y);
    expect((await readTask(t, a))?.parent_id).toBe(y);
  });

  it('[TREE-01] tooDeep: the tasks of a list past MAX_DEPTH, counting parents in the list; none in or below a loop', () => {
    const rows = (n: number, top: string | null = null) =>
      Array.from({ length: n + 1 }, (_, i) => ({ id: `l${i}`, parent_id: i === 0 ? top : `l${i - 1}` }));
    expect(tooDeep(rows(MAX_DEPTH))).toEqual([]);
    expect(tooDeep(rows(MAX_DEPTH + 2)).sort()).toEqual([`l${MAX_DEPTH + 1}`, `l${MAX_DEPTH + 2}`]);
    expect(tooDeep(rows(MAX_DEPTH + 1, 'elsewhere'))).toEqual([`l${MAX_DEPTH + 1}`]); // a parent not in the list ends the chain
    const loop = rows(MAX_DEPTH + 2).map((r) => (r.id === 'l0' ? { ...r, parent_id: `l${MAX_DEPTH + 2}` } : r));
    expect(tooDeep(loop)).toEqual([]);
  });
});

describe('R-348: inTreeOrder, the outline order worked out in code (the list, Move to…)', () => {
  const r = (id: string, parent_id: string | null) => ({ id, parent_id });
  type Order = (a: { id: string }, b: { id: string }) => number;
  const byId = (): Order => (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const walk = (rows: { id: string; parent_id: string | null }[], siblings: (depth: number) => Order = byId) =>
    inTreeOrder(rows, siblings).map(({ row, depth }) => `${row.id}:${depth}`);

  it('[TREE-01] each task followed by its subtasks, siblings in the order given; a task whose parent isn’t among the rows stands at the top', () => {
    expect(walk([r('b', null), r('a2', 'a'), r('a', null), r('a1', 'a'), r('x1', 'gone')])).toEqual([
      'a:0',
      'a1:1',
      'a2:1',
      'b:0',
      'x1:0',
    ]);
  });

  it('[VIEW-11] the sibling order may differ by depth (a view sorting the top level alone)', () => {
    const reversedAtTop = (depth: number) => (a: { id: string }, b: { id: string }) =>
      (depth === 0 ? -1 : 1) * byId()(a, b);
    expect(walk([r('a', null), r('b', null), r('a2', 'a'), r('a1', 'a')], reversedAtTop)).toEqual([
      'b:0',
      'a:0',
      'a1:1',
      'a2:1',
    ]);
  });

  it('[TREE-08] a parent loop sync stored, not yet repaired, isn’t reached; a branch MAX_DEPTH deep is walked whole', () => {
    expect(walk([r('a', null), r('l1', 'l2'), r('l2', 'l1')])).toEqual(['a:0']);
    const chain = Array.from({ length: MAX_DEPTH + 1 }, (_, i) => r(`t${i}`, i === 0 ? null : `t${i - 1}`));
    expect(inTreeOrder(chain, byId).at(-1)?.depth).toBe(MAX_DEPTH);
  });
});
