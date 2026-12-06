import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { builtinViewId } from './ids';
import { addMockProperties, createTestCore, writtenElsewhere, type TestCore } from './testing';
import { readViewList } from './view-list';
import { getView, seedNewAccount } from './views';

// ADR 250 decision 12: a view's list, read once for the app's list and the agent's reads.

/** An account with the built-in views, the mock properties, and the All tasks view's id. */
async function account() {
  const t = createTestCore();
  await seedNewAccount(t.ctx);
  await addMockProperties(t);
  return { t, all: builtinViewId(t.ctx, 'all') };
}

/** A view stored with these columns, as another device might have left it. */
async function viewWith(t: TestCore, id: string, values: Record<string, string>) {
  await writtenElsewhere(t, 'view', id, values);
  return getView(t.ctx, id);
}

const ids = (list: Awaited<ReturnType<typeof readViewList>>) =>
  list.kind === 'list' ? list.outline.items.map((i) => i.id) : null;

describe('a view’s list (ADR 250 decision 12)', () => {
  it('[PROP-18] a view that needs repair for more than its grouping gives its reasons and no list', async () => {
    const { t, all } = await account();
    const v = await viewWith(t, all, { filter: JSON.stringify({ field: 'gone_property', op: 'eq', value: 'x' }) });
    const list = await readViewList(t.ctx, await t.schema(), v);
    expect(list.kind).toBe('needsRepair');
    expect(list.kind === 'needsRepair' && list.reasons.length).toBeGreaterThan(0);
  });

  it('[VIEW-18] a view whose grouping alone is gone lists its tasks ungrouped, with the notice the app shows', async () => {
    const { t, all } = await account();
    await t.task({ title: 'Plan trip' });
    const v = await viewWith(t, all, { group_by: JSON.stringify({ by: 'field', field: 'gone_property' }) });
    const list = await readViewList(t.ctx, await t.schema(), v);
    expect(list.kind).toBe('list');
    expect(list.kind === 'list' && list.groupingGone).toBeTruthy();
    expect(list.kind === 'list' && list.outline.groupCounts).toBeFalsy();
  });

  it('[VIEW-11] [UI-59] its sort orders the list; a quick filter narrows it, and the count is what is shown', async () => {
    const { t, all } = await account();
    const [call, book, buy] = [
      await t.task({ title: 'Call Sam' }),
      await t.task({ title: 'Book dentist' }),
      await t.task({ title: 'Buy milk' }),
    ];
    const sorted = await viewWith(t, all, {
      sort: JSON.stringify({ kind: 'fields', fields: [{ field: 'title', dir: 'asc' }] }),
    });
    const s = await t.schema();
    const list = await readViewList(t.ctx, s, sorted);
    expect(ids(list)).toEqual([book, buy, call]);
    const quick = { field: 'title', op: 'contains', value: 'oo' } as const; // the quick filter's text, as it builds it
    const narrowed = await readViewList(t.ctx, s, sorted, { quick });
    expect(ids(narrowed)).toEqual([book]);
    expect(narrowed.kind === 'list' && narrowed.outline.count).toBe(1);
  });

  it('[UI-43] a grouped view counts each group’s tasks; [UI-04] asked, the view’s count as the header shows it', async () => {
    const { t, all } = await account();
    await t.task({ title: 'Plan trip', do_date: FIXTURE_TODAY });
    await t.task({ title: 'Someday trip', someday: true });
    const v = await viewWith(t, all, { group_by: JSON.stringify({ by: 'field', field: 'do_date' }) });
    const list = await readViewList(t.ctx, await t.schema(), v, { counted: true });
    expect(list.kind === 'list' && Object.keys(list.outline.groupCounts ?? {}).length).toBeGreaterThan(0);
    expect(list.kind === 'list' && list.count).toEqual({ rest: 1, someday: 1 });
  });

  it('[VIEW-11] in context mode a match is drawn under its ancestors; in flat mode the matches alone', async () => {
    const { t, all } = await account();
    const parent = await t.task({ title: 'Trip' });
    const pack = await t.task({ title: 'Pack', parentId: parent });
    const s = await t.schema();
    const v = await viewWith(t, all, { filter: JSON.stringify({ field: 'title', op: 'eq', value: 'Pack' }) });
    expect(ids(await readViewList(t.ctx, s, v))).toEqual([parent, pack]);
    const flat = await viewWith(t, all, { hierarchy_mode: 'flat' });
    expect(ids(await readViewList(t.ctx, s, flat))).toEqual([pack]);
  });

  it('[UI-17] a lingering task stays in the list, uncounted; [CMD-29] the entry row’s parent is drawn though nothing below it matches', async () => {
    const { t, all } = await account();
    const [kept, parent] = [await t.task({ title: 'Kept' }), await t.task({ title: 'Trip' })];
    const s = await t.schema();
    const v = await viewWith(t, all, { filter: JSON.stringify({ field: 'title', op: 'eq', value: 'Nothing' }) });
    const list = await readViewList(t.ctx, s, v, { lingering: new Map([[kept, {}]]), context: new Set([parent]) });
    expect(ids(list)).toEqual(expect.arrayContaining([kept, parent]));
    expect(list.kind === 'list' && list.outline.count).toBe(0);
  });
});
