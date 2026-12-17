import fc from 'fast-check';
import { oneLineName } from './one-line';
import { generateKeyBetween } from 'fractional-indexing';
import { describe, expect, it } from 'vitest';
import {
  appendKey,
  blocksPositionKeys,
  compareOrder,
  keyAmong,
  keyBetween,
  lastReadableKey,
  movingBlock,
  orderKeyProblem,
  readableKey,
  seedKeys,
  siblingsOf,
  siblingsOfEach,
  taskPositionKey,
} from './ordering';
import { moveTaskTx } from './tasks';
import { createProperty } from './operations/properties';
import { deleteTasks, moveTasks } from './operations/tasks';
import { restoreTask } from './operations/trash';
import { createSidebarGroup, createView } from './operations/views';
import { childTitles, runOp, storedRows, testCore, type TestCore, writtenElsewhere } from './testing';
import { Tx, inTx } from './tx';

// Order keys and sibling order ([TREE-05], ADR 081, Q26).

/** A valid key: one the library accepts as a neighbour on either side (`orderKeyProblem`, Q44). */
const isValidKey = (key: string) => orderKeyProblem(key) === null;

/** Two distinct valid keys in order, made the way the app makes them. */
const keyPair = fc
  .tuple(fc.array(fc.boolean(), { minLength: 1, maxLength: 12 }), fc.string({ minLength: 1, maxLength: 22 }))
  .map(([steps, id]) => {
    let lo: string | null = null;
    let hi: string | null = null;
    for (const [i, up] of steps.entries()) {
      const k = keyBetween(lo, hi, `${id}${i}`);
      if (up) lo = k;
      else hi = k;
    }
    return [lo, hi] as const;
  });

describe('keyBetween (ADR 081)', () => {
  it('[TREE-05] gives a valid key strictly between its neighbours, for any neighbours and id', () => {
    fc.assert(
      fc.property(keyPair, fc.string({ minLength: 1, maxLength: 22 }), ([lo, hi], id) => {
        const k = keyBetween(lo, hi, id);
        expect(isValidKey(k)).toBe(true);
        if (lo !== null) expect(k > lo).toBe(true);
        if (hi !== null) expect(k < hi).toBe(true);
      }),
      { numRuns: 500 },
    );
  });

  it('[TREE-05] two rows added at the same spot get different keys (no twins), and one row always the same', () => {
    fc.assert(
      fc.property(
        keyPair,
        fc.string({ minLength: 22, maxLength: 22 }),
        fc.string({ minLength: 22, maxLength: 22 }),
        ([lo, hi], a, b) => {
          fc.pre(a !== b);
          expect(keyBetween(lo, hi, a)).toBe(keyBetween(lo, hi, a));
          expect(keyBetween(lo, hi, a)).not.toBe(keyBetween(lo, hi, b));
        },
      ),
      { numRuns: 300 },
    );
  });

  it('[TREE-05] fits below a neighbour that starts with the plain key', () => {
    // generateKeyBetween('a0', 'a01') is a prefix-like 'a00V'; with any suffix the result stays below 'a01'.
    for (const id of ['x', 'y', 'zzzz', 'task-1']) {
      const k = keyBetween('a0', 'a01', id);
      expect(k > 'a0' && k < 'a01' && isValidKey(k)).toBe(true);
    }
    expect(appendKey(null, 'x') > 'a0').toBe(true);
  });

  it('[VIEW-02] eleven or more seeded rows get valid, increasing keys, the same on every device', () => {
    const keys = seedKeys(12);
    expect(keys.every(isValidKey)).toBe(true);
    expect([...keys].sort()).toEqual(keys);
    expect(new Set(keys).size).toBe(12);
    expect(seedKeys(12)).toEqual(keys);
  });

  it('[TREE-05] drawn order is by key, then by id, in plain character order', () => {
    const rows = [
      { id: 'b', order_key: 'a1' },
      { id: 'a', order_key: 'a1' },
      { id: 'c', order_key: 'Zz' },
    ];
    expect([...rows].sort(compareOrder).map((r) => r.id)).toEqual(['c', 'a', 'b']);
  });
});

/** Siblings with these titles and exactly these keys, written the way another device's sync would leave them. */
async function withKeys(t: TestCore, keys: readonly [title: string, key: string][]): Promise<string[]> {
  const ids: string[] = [];
  for (const [title] of keys) ids.push(await t.task({ title }));
  await writtenElsewhere(
    t,
    keys.map(([, key], i) => ({ table: 'task' as const, id: ids[i] as string, values: { order_key: key } })),
  );
  return ids;
}

describe('a row already in its place keeps its key (ADR 229 decision 4)', () => {
  it('[TREE-06] [DATA-66] a task, a view or a sidebar group asked to go where it is, either side of the gap, keeps its key; elsewhere, a new one', async () => {
    const t = await testCore();
    const rows = [
      { id: 'a', order_key: 'a0' },
      { id: 'b', order_key: 'a1' },
      { id: 'c', order_key: 'a2' },
    ];
    for (const table of ['task', 'view', 'sidebar_group'] as const) {
      const at = (position: { before: string } | { after: string }) =>
        keyAmong(new Tx(t.ctx), table, rows, { id: 'b', position });
      expect([await at({ after: 'a' }), await at({ before: 'c' })]).toEqual(['a1', 'a1']);
      expect(await at({ after: 'c' })).not.toBe('a1');
    }
  });
});

describe('twins (Q26)', () => {
  it('[TREE-05] an insert between two siblings with the same key lands between them', async () => {
    const t = await testCore();
    await withKeys(t, [
      ['one', 'a1'],
      ['two', 'a1'],
    ]);
    const before = await childTitles(t, null); // the twins, drawn by id
    const later = (await siblingsOf(new Tx(t.ctx), t.ctx, null))[1] as { id: string };
    await t.task({ title: 'new', position: { before: later.id } });
    expect(await childTitles(t, null)).toEqual([before[0], 'new', before[1]]);
  });

  it('[TREE-05] three twins keep their drawn order when one is inserted between the first two', async () => {
    const t = await testCore();
    await withKeys(t, [
      ['p', 'a1'],
      ['q', 'a1'],
      ['r', 'a1'],
      ['s', 'a2'],
    ]);
    const drawn = await childTitles(t, null);
    const sibs = await siblingsOf(new Tx(t.ctx), t.ctx, null);
    await t.task({ title: 'new', position: { after: sibs[0]?.id as string } });
    expect(await childTitles(t, null)).toEqual([drawn[0], 'new', ...drawn.slice(1)]);
    const keys = (await storedRows(t, 'task')).map((r) => String(r.order_key));
    expect(new Set(keys).size).toBe(keys.length); // the twins after the insert got keys of their own
  });
  it("[TREE-05] a block moved between twins, the later twin in the block: the re-key and the twin's own move are one plan (ADR 157)", async () => {
    const t = await testCore();
    await withKeys(t, [
      ['p', 'a1'],
      ['q', 'a1'],
      ['s', 'a2'],
    ]);
    const [first, later] = (await siblingsOf(new Tx(t.ctx), t.ctx, null)).map((s) => s.id) as [string, string];
    const drawn = await childTitles(t, null);
    const x = await t.task({ title: 'x', parentId: first });
    await inTx(t.ctx, (tx) => moveTasks(tx, t.ctx, { ids: [x, later], parent: null, position: { after: first } }));
    expect(await childTitles(t, null)).toEqual([drawn[0], 'x', drawn[1], 's']);
  });
});

describe('siblingsOf: positions see the step’s own writes (ADR 081)', () => {
  it('[TREE-05] a task created and one moved earlier in the same transaction are seen; one moved away is not', async () => {
    const t = await testCore();
    const a = await t.task({ title: 'A' });
    const b = await t.task({ title: 'B' });
    const x = await t.task({ title: 'X' });
    const tx = new Tx(t.ctx);
    const id = t.ctx.ids();
    // arch-exception(test-storage): the step's own write, as an operation makes it, is what siblingsOf must see; nothing from elsewhere.
    tx.insert(
      'task',
      {
        title: oneLineName('new'),
        status: 'open',
        parent_id: a,
        order_key: await taskPositionKey(tx, t.ctx, { parent: a, position: 'last', id }),
      },
      id,
    );
    await moveTaskTx(tx, t.ctx, b, { parent: a }); // after "new", which isn't stored yet
    await moveTaskTx(tx, t.ctx, x, { parent: a, position: 'first' });
    expect((await siblingsOf(tx, t.ctx, a)).map((s) => s.id)).toEqual([x, id, b]);
    expect((await siblingsOf(tx, t.ctx, null)).map((s) => s.id)).toEqual([a]);
    await tx.commit([]);
    expect(await childTitles(t, a)).toEqual(['X', 'new', 'B']);
  });
});

describe('movingBlock (ADR 081)', () => {
  it('[CMD-08] gives the tasks in tree order, whatever order they were selected in, without a selected task’s subtasks', async () => {
    const t = await testCore();
    const a = await t.task({ title: 'A' });
    const a1 = await t.task({ title: 'A1', parentId: a });
    const b = await t.task({ title: 'B' });
    const b1 = await t.task({ title: 'B1', parentId: b });
    const c = await t.task({ title: 'C' });
    expect(await movingBlock(t.ctx, [c, b1, a1])).toEqual([a1, b1, c]);
    expect(await movingBlock(t.ctx, [b1, b, c])).toEqual([b, c]);
    expect(await movingBlock(t.ctx, [])).toEqual([]);
  });
});

describe('a key the library can’t read (Q44, ADR 124)', () => {
  it('[TREE-05] orderKeyProblem refuses what the library refuses on either side, and passes every key the app makes', () => {
    for (const bad of ['', 'a', '!x', 'a00', 'Zz0']) {
      expect(orderKeyProblem(bad), bad).toMatch(/can’t be read/);
      expect(() => [generateKeyBetween(bad, null), generateKeyBetween(null, bad)], bad).toThrow();
    }
    fc.assert(fc.property(keyPair, ([lo, hi]) => [lo, hi].every((k) => k === null || isValidKey(k))));
    expect([...seedKeys(5), appendKey(null, 'x')].every(isValidKey)).toBe(true);
    expect([readableKey('a'), readableKey(null), readableKey(5), readableKey('a0')]).toEqual([null, null, null, 'a0']);
    expect(lastReadableKey(['a0', 'a1', 'zz~'])).toBe('a1');
  });

  it('[TREE-05] a key the library passes but with a character outside its digits ("a  ") can’t be read: keys made beside it broke', () => {
    for (const bad of ['a  ', 'T        ', 'a0 x', 'a0é']) expect(orderKeyProblem(bad), bad).toMatch(/can’t be read/);
    // Whatever is stored, a key it passes takes keys on either side that are readable and in order.
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.string({ unit: fc.constantFrom(...'aZ0Az '.split('')) })), (k) => {
        if (!isValidKey(k)) return;
        const [below, above] = [keyBetween(null, k, 'x'), keyBetween(k, null, 'x')];
        expect([below, above].every(isValidKey)).toBe(true);
        expect(below < k && k < above).toBe(true);
      }),
      { numRuns: 500 },
    );
  });

  it('[TREE-05] a sibling whose key doesn’t read counts as missing: a task still goes first, last and beside the others, and the key is kept', async () => {
    const t = await testCore();
    const parent = await t.task({ title: 'Trip' });
    const a = await t.task({ title: 'Book', parentId: parent });
    const odd = await t.task({ title: 'Odd', parentId: parent });
    await writtenElsewhere(t, 'task', odd, { order_key: 'a' }); // another version's key
    const first = await t.task({ title: 'First', parentId: parent, position: 'first' });
    const last = await t.task({ title: 'Last', parentId: parent, position: 'last' });
    const after = await t.task({ title: 'After Book', parentId: parent, position: { after: a } });
    const beside = await t.task({ title: 'After Odd', parentId: parent, position: { after: odd } }); // it is still a sibling
    const keys = new Map((await storedRows(t, 'task')).map((r) => [String(r.id), r.order_key]));
    expect([first, last, after, beside].every((id) => isValidKey(String(keys.get(id))))).toBe(true);
    expect(keys.get(odd)).toBe('a'); // never rewritten
  });

  it('[TREE-05] [TREE-07] twins with an unreadable key after them: the re-key goes up to the end, not to the unreadable key', async () => {
    const t = await testCore();
    const parent = await t.task({ title: 'Trip' });
    const [a, b, odd] = [
      await t.task({ title: 'A', parentId: parent }),
      await t.task({ title: 'B', parentId: parent }),
      await t.task({ title: 'Odd', parentId: parent }),
    ];
    await writtenElsewhere(t, 'task', a, { order_key: 'a0' });
    await writtenElsewhere(t, 'task', b, { order_key: 'a0' }); // twins, as two devices can make
    await writtenElsewhere(t, 'task', odd, { order_key: 'zz~' }); // after them, unreadable
    const between = await t.task({ title: 'Between', parentId: parent, position: { after: [a, b].sort()[0]! } });
    const keys = new Map((await storedRows(t, 'task')).map((r) => [String(r.id), String(r.order_key)]));
    expect([between, a, b].every((id) => isValidKey(keys.get(id)!))).toBe(true);
    expect(keys.get(odd)).toBe('zz~');
  });

  it('[TREE-05] a new view, sidebar group or property goes after the last key that reads', async () => {
    const t = await testCore();
    const view = await runOp(t, createView, { pinned: true, name: 'Odd', filter: { all: [] } });
    await writtenElsewhere(t, 'view', view, { order_key: 'zz~' });
    let group = '';
    await inTx(t.ctx, async (tx) => void (group = await createSidebarGroup(tx, t.ctx, { name: 'Odd' })));
    await writtenElsewhere(t, 'sidebar_group', group, { order_key: 'zz~' });
    const prop = await runOp(t, createProperty, { key: 'odd', name: 'Odd', type: 'text' });
    await writtenElsewhere(t, 'property_def', prop, { order_key: 'zz~' });

    await runOp(t, createView, { pinned: true, name: 'New', filter: { all: [] } });
    await inTx(t.ctx, async (tx) => void (await createSidebarGroup(tx, t.ctx, { name: 'New' })));
    await runOp(t, createProperty, { key: 'new', name: 'New', type: 'text' });
    for (const table of ['view', 'sidebar_group', 'property_def'] as const) {
      const made = (await storedRows(t, table)).find((r) => r.name === 'New');
      expect(isValidKey(String(made?.order_key)), table).toBe(true);
    }
  });
});

describe('several parents read together (ADR 200 decision 36)', () => {
  it('[TREE-05] siblingsOfEach gives each parent asked its live children as the step leaves them, and no parent not asked', async () => {
    const t = await testCore();
    const [a, b, c, d] = [
      await t.task({ title: 'A' }),
      await t.task({ title: 'B' }),
      await t.task({ title: 'C' }),
      await t.task({ title: 'D' }),
    ];
    const [a1, a2, a3] = [
      await t.task({ title: 'a1', parentId: a }),
      await t.task({ title: 'a2', parentId: a }),
      await t.task({ title: 'a3', parentId: a }),
    ];
    const [b1, b2, c1] = [
      await t.task({ title: 'b1', parentId: b }),
      await t.task({ title: 'b2', parentId: b }),
      await t.task({ title: 'c1', parentId: c }),
    ];
    await runOp(t, deleteTasks, { ids: [a3] }); // in the Trash, under A
    const tx = new Tx(t.ctx);
    await restoreTask(tx, t.ctx, { id: a3 }); // back under A: its place only as stored, read from elsewhere
    await moveTaskTx(tx, t.ctx, a1, { parent: b }); // from A into B
    await moveTaskTx(tx, t.ctx, c1, { parent: a }); // from C, not asked for, into A
    await moveTaskTx(tx, t.ctx, b1, { parent: null }); // from B to the top level
    await moveTaskTx(tx, t.ctx, b2, { parent: d }); // from B into D, not asked for
    const ids = (sibs: readonly { id: string }[] | undefined) => sibs?.map((s) => s.id);
    const each = await siblingsOfEach(tx, t.ctx, [a, null, b, 'no-such-task']);
    expect([...each].map(([p, sibs]) => [p, ids(sibs)])).toEqual([
      [a, [a2, a3, c1]],
      [null, [a, b, c, d, b1]],
      [b, [a1]],
      ['no-such-task', []],
    ]);
  });

  it('[TREE-05] blocksPositionKeys places each block between its parent’s twins, re-keying only the later twin there', async () => {
    const t = await testCore();
    const [p, q] = [await t.task({ title: 'P' }), await t.task({ title: 'Q' })];
    for (const parent of [p, q]) {
      const twins = [await t.task({ title: 'x', parentId: parent }), await t.task({ title: 'y', parentId: parent })];
      await writtenElsewhere(
        t,
        twins.map((id) => ({ table: 'task' as const, id, values: { order_key: 'a5' } })),
      ); // twins, as two devices can make
    }
    for (const parent of [p, q]) {
      const [first, later] = (await siblingsOf(new Tx(t.ctx), t.ctx, parent)).map((s) => s.id) as [string, string]; // drawn order: by id
      const tx = new Tx(t.ctx);
      const keys = await blocksPositionKeys(tx, t.ctx, new Map([[parent, ['n1', 'n2']]]), { after: first });
      expect([...tx.written('task').keys()], 'the later twin alone re-keyed').toEqual([later]);
      const rekeyed = String(tx.written('task').get(later)!.values.order_key);
      expect(
        ['a5', keys.get('n1'), keys.get('n2'), rekeyed].every((k, i, all) => i === 0 || all[i - 1]! < k!),
        'between the twins, in order',
      ).toBe(true);
    }
    const tx = new Tx(t.ctx);
    const keys = await blocksPositionKeys(
      tx,
      t.ctx,
      new Map([
        [p, ['p1']],
        [q, ['q1', 'q2']],
        [null, ['top1']],
      ]),
      'last',
    );
    expect(tx.written('task').size, 'nothing re-keyed at the end').toBe(0);
    for (const [parent, block] of [
      [p, ['p1']],
      [q, ['q1', 'q2']],
      [null, ['top1']],
    ] as const) {
      const last = (await siblingsOf(tx, t.ctx, parent)).at(-1)!.order_key;
      expect(
        block.every((id, i) => (i === 0 ? last : keys.get(block[i - 1]!)!) < keys.get(id)!),
        `after the last under ${String(parent)}, in order`,
      ).toBe(true);
    }
  });
});
