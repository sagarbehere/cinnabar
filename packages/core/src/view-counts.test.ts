import { beforeEach, describe, expect, it } from 'vitest';
import { paletteTasks } from './query';
import { createTestCore, type TestCore } from './testing';
import { inTx, deleteTaskTx } from './tasks';
import { taskCountText, viewCounts } from './view-counts';
import { seedNewAccount, getView, loadViews, viewNeedsRepair } from './views';
import { builtinViewId } from './ids';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore();
  await seedNewAccount(t.ctx);
});

describe('view counts', () => {
  it('[UI-04] counts the tasks each view matches', async () => {
    await t.task({ title: 'Captured', inbox: true });
    await t.task({ title: 'Also captured', inbox: true });
    await t.task({ title: 'Done', status: 'done' });
    const counts = await viewCounts(t.ctx, await t.schema(), await loadViews(t.ctx));
    expect(counts[builtinViewId(t.ctx, 'inbox')]).toBe(2);
    expect(counts[builtinViewId(t.ctx, 'all')]).toBe(3);
  });

  it('[PROP-18] a view that needs repair has no count, and the others still have theirs', async () => {
    await t.task({ title: 'Captured', inbox: true });
    const inbox = await getView(t.ctx, builtinViewId(t.ctx, 'inbox'));
    const broken = { ...inbox, id: 'broken', filter: { field: 'gone', op: 'eq' as const, value: 'x' } };
    const counts = await viewCounts(t.ctx, await t.schema(), [inbox, broken]);
    expect(counts).toEqual({ [inbox.id]: 1 });
  });

  it('[PROP-18] [FILT-18] a stored view whose SQL SQLite would refuse needs repair and runs no query; the others keep their counts (ADR 094)', async () => {
    await t.task({ title: 'Captured', inbox: true });
    const inbox = await getView(t.ctx, builtinViewId(t.ctx, 'inbox'));
    const broken = { ...inbox, id: 'broken', filter: { sql: 'title = 1 +' } }; // as sync or an older import could store it
    const schema = await t.schema();
    expect(viewNeedsRepair(schema, broken)).toBe(true);
    expect(await viewCounts(t.ctx, schema, [inbox, broken])).toEqual({ [inbox.id]: 1 });
  });

  it('counts nothing when given no views', async () => {
    expect(await viewCounts(t.ctx, await t.schema(), [])).toEqual({});
  });
});

describe('the palette’s tasks', () => {
  it('are every task outside the Trash, done ones included, by title', async () => {
    await t.task({ title: 'b open' });
    await t.task({ title: 'a done', status: 'done' });
    const trashed = await t.task({ title: 'c trashed' });
    await inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, trashed));
    expect((await paletteTasks(t.ctx)).map((r) => r.title)).toEqual(['a done', 'b open']);
  });
});

describe('the header’s count', () => {
  it('[UI-04] [UI-59] how many tasks the view matches, and how many of them the quick filter leaves', () => {
    expect(taskCountText(12)).toBe('12 tasks');
    expect(taskCountText(1)).toBe('1 task');
    expect(taskCountText(0)).toBe('0 tasks');
    expect(taskCountText(3, 11)).toBe('3 of 11 tasks');
    expect(taskCountText(1, 1)).toBe('1 of 1 task');
  });
});
