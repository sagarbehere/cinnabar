import { beforeEach, describe, expect, it } from 'vitest';
import { paletteTasks } from './query';
import { createTestCore, type TestCore } from './testing';
import { inTx } from './tx';
import { deleteTaskTx } from './trash';
import { exportData } from './export';
import { importData } from './operations/import';
import {
  belowChoice,
  countTotal,
  filterCount,
  headerLine,
  headerLineText,
  shownCountText,
  storedBelow,
  viewCountParts,
  viewCountText,
  viewCounts,
} from './view-counts';
import { inheritedKey, setSettingTx } from './settings';
import {
  builtinSeedOf,
  fixedFilter,
  seedNewAccount,
  getView,
  loadViews,
  SOMEDAY_FILTER,
  viewNeedsRepair,
} from './views';
import { builtinViewId } from './ids';
import { parseFilter } from '@cinnabar/filter';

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
    expect(counts[builtinViewId(t.ctx, 'inbox')]).toEqual({ rest: 2, someday: 0 });
    expect(counts[builtinViewId(t.ctx, 'all')]).toEqual({ rest: 3, someday: 0 });
  });

  it('[UI-04] ADR 248: an open task in Someday, own or inherited, counts apart; a done one under a Someday parent counts with the rest', async () => {
    const backlog = await t.task({ title: 'Backlog', someday: true });
    await t.task({ title: 'An idea', parentId: backlog });
    await t.task({ title: 'Another', parentId: backlog });
    await t.task({ title: 'Built after all', parentId: backlog, status: 'done' });
    await t.task({ title: 'Real work' });
    const counts = await viewCounts(t.ctx, await t.schema(), await loadViews(t.ctx));
    expect(counts[builtinViewId(t.ctx, 'all')]).toEqual({ rest: 2, someday: 3 }); // Backlog and its two open subtasks
    expect(counts[builtinViewId(t.ctx, 'someday')]).toEqual({ rest: 0, someday: 3 });
    expect(counts[builtinViewId(t.ctx, 'logbook')]).toEqual({ rest: 1, someday: 0 });
  });

  it('[UI-04] [DATA-31] ADR 248: with Someday not inherited, a subtask of a Someday parent counts with the rest', async () => {
    await inTx(t.ctx, (tx) => setSettingTx(tx, t.ctx, inheritedKey('someday'), false));
    const backlog = await t.task({ title: 'Backlog', someday: true });
    await t.task({ title: 'An idea', parentId: backlog });
    const counts = await viewCounts(t.ctx, await t.schema(), await loadViews(t.ctx));
    expect(counts[builtinViewId(t.ctx, 'all')]).toEqual({ rest: 1, someday: 1 });
  });

  it('[UI-04] [UI-21] ADR 248: filters with parameters are counted against their own values, beside the split’s', async () => {
    await t.task({ title: 'Work', tags: ['work'] });
    await t.task({ title: 'Parked work', tags: ['work'], someday: true });
    await t.task({ title: 'Home', tags: ['home'] });
    const schema = await t.schema();
    const parse = (text: string) => {
      const r = parseFilter(text, schema.filter);
      if (!r.ok) throw new Error(text);
      return r.filter;
    };
    expect(await filterCount(t.ctx, schema, parse('#work'))).toEqual({ rest: 1, someday: 1 });
    expect(await filterCount(t.ctx, schema, parse('#home'))).toEqual({ rest: 1, someday: 0 });
    expect(await filterCount(t.ctx, schema, fixedFilter('open'))).toEqual({ rest: 2, someday: 1 });
  });

  it('[PROP-18] a view that needs repair has no count, and the others still have theirs', async () => {
    await t.task({ title: 'Captured', inbox: true });
    const inbox = await getView(t.ctx, builtinViewId(t.ctx, 'inbox'));
    const broken = { ...inbox, id: 'broken', filter: { field: 'gone', op: 'eq' as const, value: 'x' } };
    const counts = await viewCounts(t.ctx, await t.schema(), [inbox, broken]);
    expect(counts).toEqual({ [inbox.id]: { rest: 1, someday: 0 } });
  });

  it('[PROP-18] [FILT-18] a stored view whose SQL SQLite would refuse needs repair and runs no query; the others keep their counts (ADR 094)', async () => {
    await t.task({ title: 'Captured', inbox: true });
    const inbox = await getView(t.ctx, builtinViewId(t.ctx, 'inbox'));
    const broken = { ...inbox, id: 'broken', filter: { sql: 'title = 1 +' } }; // as sync or an older import could store it
    const schema = await t.schema();
    expect(viewNeedsRepair(schema, broken)).toBe(true);
    expect(await viewCounts(t.ctx, schema, [inbox, broken])).toEqual({ [inbox.id]: { rest: 1, someday: 0 } });
  });

  it('[UI-04] ADR 248 decision 1: the split every count makes is what the Someday view lists; a total is both halves', () => {
    expect(builtinSeedOf(t.ctx, builtinViewId(t.ctx, 'someday'))?.filter).toBe(SOMEDAY_FILTER);
    expect(countTotal({ rest: 2, someday: 3 })).toBe(5);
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
  it('[UI-04] ADR 248: the tasks and those in Someday, a part that is zero left out, "0 tasks" with both', () => {
    expect(viewCountParts({ rest: 1, someday: 8 })).toEqual(['1 task', '8 in Someday']);
    expect(viewCountParts({ rest: 12, someday: 0 })).toEqual(['12 tasks']);
    expect(viewCountParts({ rest: 0, someday: 8 })).toEqual(['8 in Someday']);
    expect(viewCountParts({ rest: 0, someday: 1 })).toEqual(['1 in Someday']);
    expect(viewCountParts({ rest: 0, someday: 0 })).toEqual(['0 tasks']);
    expect(viewCountText({ rest: 1, someday: 8 })).toBe('1 task · 8 in Someday');
  });

  it('[UI-59] ADR 248: while the quick filter narrows the view, the list on screen against all the view matches', () => {
    expect(shownCountText(3, { rest: 1, someday: 8 })).toBe('3 of 9 shown');
    expect(shownCountText(0, { rest: 12, someday: 0 })).toBe('0 of 12 shown');
  });

  it('[UI-04] [UI-49] the header’s date line: "N selected" from two tasks selected, none in the selection mode; as one text, its tooltip', () => {
    const [date, count] = ['Sunday, 27 September', ['23 tasks', '1 in Someday']];
    expect(headerLine(date, count)).toEqual({ date, count });
    expect(headerLine(date, count, 1)).toEqual({ date, count });
    expect(headerLine(date, count, 2)).toEqual({ date, count, selected: '2 selected' });
    expect(headerLine(date, count, 2, true)).toEqual({ date, count });
    expect(headerLineText(headerLine(date, count))).toBe('Sunday, 27 September · 23 tasks · 1 in Someday');
    expect(headerLineText(headerLine(date, count, 3))).toBe(
      'Sunday, 27 September · 23 tasks · 1 in Someday · 3 selected',
    );
  });
});

describe('[VIEW-22] what a parent’s chip shows in a view (ADR 262)', () => {
  it('[VIEW-22] progress only when it is stored; none, the open count, or any other stored value reads as the open count, never throwing', () => {
    const stored: unknown[] = [undefined, 'progress', 'open', true, 1, null, { kind: 'progress' }, ['progress'], 'bar'];
    expect(stored.map((below) => belowChoice(below === undefined ? {} : { below }))).toEqual([
      'open',
      'progress',
      'open',
      'open',
      'open',
      'open',
      'open',
      'open',
      'open',
    ]);
    const choices = ['open', 'progress'] as const;
    expect(choices.map((c) => belowChoice({ below: storedBelow(c) }))).toEqual(choices); // each reads back
  });
});
