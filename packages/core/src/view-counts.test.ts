import { beforeEach, describe, expect, it } from 'vitest';
import { paletteTasks } from './query';
import { createTestCore, type TestCore } from './testing';
import { inTx } from './tx';
import { deleteTaskTx } from './trash';
import { exportData } from './export';
import { importData } from './operations/import';
import { selectedCountText, taskCountText, viewCounts } from './view-counts';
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

  it('[CMD-31] are every task, however many: one past 5,000 (the old cap) is found too', async () => {
    // 5,001 tasks through an import, which writes them in one go (one task at a time takes ~5 s).
    await t.task({ title: 'Task 0000' });
    const file = await exportData(t.ctx);
    const [row] = file.tables.task as Record<string, unknown>[];
    const base = String(row!.id).slice(0, -5);
    file.tables.task = Array.from({ length: 5001 }, (_, i) => ({
      ...row,
      id: `${base}${String(i).padStart(5, '0')}`,
      title: `Task ${String(i).padStart(4, '0')}`,
    }));
    const into = createTestCore();
    await inTx(
      into.ctx,
      async (tx) => void (await importData(tx, into.ctx, { text: JSON.stringify(file), mode: 'empty' })),
    );
    const found = await paletteTasks(into.ctx);
    expect(found).toHaveLength(5001);
    expect(found.at(-1)?.title).toBe('Task 5000');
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

  it('[UI-49] the header’s count of the tasks selected: "3 selected"', () => {
    expect(selectedCountText(3)).toBe('3 selected');
  });
});
