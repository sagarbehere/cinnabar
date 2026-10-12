import { describe, expect, it } from 'vitest';
import { loadSchema, queryTasks } from './query';
import { quickFilterNote, readQuickFilter } from './quick-filter';
import { createTestCore } from './testing';

describe('quick filter', () => {
  it('[UI-59] text that parses is a filter; plain words search titles; half-typed filters keep the last one', async () => {
    const t = createTestCore();
    const s = await loadSchema(t.ctx);
    expect(readQuickFilter('', s.filter)).toEqual({ kind: 'empty' });
    expect(readQuickFilter('  ', s.filter)).toEqual({ kind: 'empty' });
    expect(readQuickFilter('#work', s.filter)).toEqual({ kind: 'filter', filter: { field: 'tags', op: 'contains', value: 'work' } });
    expect(readQuickFilter('open', s.filter)).toMatchObject({ kind: 'filter' });
    expect(readQuickFilter(' call mum ', s.filter)).toEqual({ kind: 'title', filter: { field: 'title', op: 'contains', value: 'call mum' }, words: 'call mum' });
    expect(readQuickFilter('today', s.filter)).toMatchObject({ kind: 'title', words: 'today' });
    for (const half of ['do <', 'mum & open', '#', '(open', 'title contains "a']) expect(readQuickFilter(half, s.filter), half).toMatchObject({ kind: 'incomplete' });
  });

  it('[UI-59] a title search ignores case', async () => {
    const t = createTestCore();
    await t.task({ title: 'Call Mum about Sunday' });
    await t.task({ title: 'Send invoice' });
    const s = await loadSchema(t.ctx);
    const r = readQuickFilter('call mum', s.filter);
    if (r.kind !== 'title') throw new Error(r.kind);
    expect((await queryTasks(t.ctx, s, { filter: r.filter })).map((x) => x.title)).toEqual(['Call Mum about Sunday']);
  });
});

describe('the quick filter’s note', () => {
  it('[UI-59] says when words search titles, and when text isn’t a filter yet; nothing for a filter', async () => {
    const s = await loadSchema(createTestCore().ctx);
    expect(quickFilterNote(readQuickFilter('call mum', s.filter))).toBe('Titles containing “call mum”');
    expect(quickFilterNote(readQuickFilter('priority >=', s.filter))).toBe('Not a filter yet');
    expect(quickFilterNote(readQuickFilter('#work', s.filter))).toBeNull();
    expect(quickFilterNote(readQuickFilter('', s.filter))).toBeNull();
  });
});
