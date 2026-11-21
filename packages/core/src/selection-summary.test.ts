import { describe, expect, it } from 'vitest';
import { completeTasks, deleteTasks } from './operations/tasks';
import { purgeTask } from './operations/trash';
import { selectionSummary } from './selection-summary';
import { inTx } from './tx';
import {
  addMockProperties,
  countQueries,
  optionId,
  runOp,
  storedRows,
  testCore,
  writtenElsewhere,
  type TestCore,
} from './testing';

const summary = async (t: TestCore, ids: readonly string[]) => selectionSummary(t.ctx, await t.schema(), ids);

describe('[UI-51] [CMD-26] a selection summed up from storage (R-319)', () => {
  it('[UI-51] shared values, and Mixed where the tasks differ, over every task asked, loaded or not', async () => {
    const t = await testCore();
    await addMockProperties(t);
    const s = await t.schema();
    const [p1, laptop, phone] = [
      optionId(s, 'priority', 'P1'),
      optionId(s, 'context', 'Laptop'),
      optionId(s, 'context', 'Phone'),
    ];
    const a = await t.task({
      title: 'a',
      tags: ['work', 'home'],
      due_date: '2026-11-05',
      props: { priority: p1, context: [laptop, phone] },
    });
    const b = await t.task({
      title: 'b',
      tags: ['work'],
      due_date: '2026-11-05',
      props: { priority: p1, context: [laptop] },
    });
    const c = await t.task({
      title: 'c',
      tags: ['work'],
      due_date: '2026-11-06',
      someday: true,
      props: { context: [laptop] },
    });
    const all = await summary(t, [a, b, c]);
    expect(all.ids).toEqual([a, b, c]);
    expect(all.tags).toEqual({ mixed: true, value: ['home', 'work'] });
    expect(all.dates.due_date).toEqual({ mixed: true, value: { day: '2026-11-05', time: null, elsewhere: null } });
    expect(all.flags.someday.mixed).toBe(true);
    expect(all.properties.priority?.mixed).toBe(true);
    expect([...all.every.tags]).toEqual(['work']); // [CMD-34] checked only when every one has it
    expect([...(all.every.options.context ?? [])]).toEqual([laptop]); // [CMD-25]
    const two = await summary(t, [b, a]);
    expect(two.ids).toEqual([b, a]); // in the order asked
    expect([two.dates.due_date, two.properties.priority, two.flags.someday]).toEqual([
      { mixed: false, value: { day: '2026-11-05', time: null, elsewhere: null } },
      { mixed: false, value: p1 },
      { mixed: false, value: null },
    ]);
  });

  it('[CMD-26] all done only when none is open, and not for nothing', async () => {
    const t = await testCore();
    const [a, b] = [await t.task({ title: 'a' }), await t.task({ title: 'b' })];
    await runOp(t, completeTasks, { ids: [a] });
    expect([
      (await summary(t, [a])).allDone,
      (await summary(t, [a, b])).allDone,
      (await summary(t, [])).allDone,
    ]).toEqual([true, false, false]);
  });

  it('[UI-51] a task deleted, purged or never there is left out of the summary', async () => {
    const t = await testCore();
    const [a, b, c] = [await t.task({ title: 'a' }), await t.task({ title: 'b' }), await t.task({ title: 'c' })];
    await runOp(t, deleteTasks, { ids: [b] });
    await runOp(t, deleteTasks, { ids: [c] });
    await inTx(t.ctx, (tx) => purgeTask(tx, t.ctx, { id: c }));
    expect((await summary(t, [a, b, c, 'missing', a])).ids).toEqual([a]);
  });

  it('[UI-51] B-85: one query per 500 tasks, however many are selected', async () => {
    const t = await testCore();
    const first = await t.task({ title: 'made by core' });
    const [stored] = await storedRows(t, 'task', { id: first });
    const row = Object.fromEntries(
      Object.entries(stored ?? {}).filter(([c]) => !['createdAt', 'updatedAt', 'ownerId'].includes(c)),
    ); // Evolu's own columns
    const ids = Array.from({ length: 1200 }, (_, i) => `t${String(i).padStart(4, '0')}${first.slice(5)}`);
    await writtenElsewhere(
      t,
      ids.map((id) => ({
        table: 'task' as const,
        id,
        values: { ...row, id, title: id, order_key: `${row.order_key as string}${id}` },
      })),
    ); // synced in at once
    const schema = await t.schema();
    let found = 0;
    expect(
      await countQueries(t, async () => void (found = (await selectionSummary(t.ctx, schema, ids)).ids.length)),
    ).toBe(3);
    expect(found).toBe(1200);
  });
});
