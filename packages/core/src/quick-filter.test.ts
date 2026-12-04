import { describe, expect, it } from 'vitest';
import { loadSchema, queryTasks } from './query';
import { narrowed, quickFilterNote, readQuickFilter, savedQuickView, tagFilter } from './quick-filter';
import { builtinViewId } from './ids';
import { getView, seedNewAccount } from './views';
import { createDefaultRegistry } from './commands/defaults';
import { commandContext, testCore } from './testing';

describe('quick filter', () => {
  it('[UI-59] text that parses is a filter; plain words search titles; half-typed filters keep the last one', async () => {
    const t = await testCore();
    const s = await loadSchema(t.ctx);
    expect(readQuickFilter('', s.filter)).toEqual({ kind: 'empty' });
    expect(readQuickFilter('  ', s.filter)).toEqual({ kind: 'empty' });
    expect(readQuickFilter('#work', s.filter)).toEqual({
      kind: 'filter',
      filter: { field: 'tags', op: 'contains', value: 'work' },
    });
    expect(readQuickFilter('open', s.filter)).toMatchObject({ kind: 'filter' });
    expect(readQuickFilter(' call mum ', s.filter)).toEqual({
      kind: 'title',
      filter: { field: 'title', op: 'contains', value: 'call mum' },
      words: 'call mum',
      date: false,
    });
    expect(readQuickFilter('today', s.filter)).toMatchObject({ kind: 'title', words: 'today' });
    for (const half of ['do <', 'mum & open', '#', '(open', 'title contains "a'])
      expect(readQuickFilter(half, s.filter), half).toMatchObject({ kind: 'incomplete' });
  });

  it('[UI-59] [FILT-28] words that alone name a date search titles, and the note says how to filter by the date', async () => {
    const t = await testCore();
    const s = await loadSchema(t.ctx);
    for (const words of ['today', 'fri', 'this week'])
      expect(quickFilterNote(readQuickFilter(words, s.filter))?.text, words).toBe(
        `Titles containing “${words}”; for the do date, type do = ${words}`,
      );
    expect(quickFilterNote(readQuickFilter('call mum', s.filter))?.text).toBe('Titles containing “call mum”');
  });

  it('[UI-59] a title search ignores case', async () => {
    const t = await testCore();
    await t.task({ title: 'Call Mum about Sunday' });
    await t.task({ title: 'Send invoice' });
    const s = await loadSchema(t.ctx);
    const r = readQuickFilter('call mum', s.filter);
    if (r.kind !== 'title') throw new Error(r.kind);
    expect((await queryTasks(t.ctx, s, { filter: r.filter })).map((x) => x.title)).toEqual(['Call Mum about Sunday']);
  });
});

describe('the quick filter’s note', () => {
  it('[UI-59] says when words search titles, and when text isn’t a filter yet, offering *Syntax* with that note alone; nothing for a filter', async () => {
    const s = await loadSchema((await testCore()).ctx);
    expect(quickFilterNote(readQuickFilter('call mum', s.filter))).toEqual({
      text: 'Titles containing “call mum”',
      offersSyntax: false,
    });
    expect(quickFilterNote(readQuickFilter('priority >=', s.filter))).toEqual({
      text: expect.stringMatching(/^Not a filter yet: \S/), // the parser's message after it
      offersSyntax: true,
    });
    expect(quickFilterNote(readQuickFilter('colour = red', s.filter))).toEqual({
      text: 'Not a filter yet: Unknown field "colour".',
      offersSyntax: true,
    });
    expect(quickFilterNote(readQuickFilter('#work', s.filter))).toBeNull();
    expect(quickFilterNote(readQuickFilter('', s.filter))).toBeNull();
  });
});

describe('what the quick filter makes (R-137)', () => {
  it('[UI-59] the list is the view’s filter and the typed one; "Save as view" names the new view "<view> · <typed text>" and gives it no drop rules', async () => {
    const t = await testCore();
    await seedNewAccount(t.ctx);
    const today = await getView(t.ctx, builtinViewId(t.ctx, 'today'));
    const typed = { field: 'tags', op: 'contains', value: 'calls' } as const;
    expect(narrowed(today.filter, null)).toEqual(today.filter);
    expect(narrowed(today.filter, typed)).toEqual({ all: [today.filter, typed] });
    expect(savedQuickView(today, { text: '  #calls ', applied: typed })).toEqual({
      from: today,
      name: 'Today · #calls',
      filter: { all: [today.filter, typed] },
      drop_rules: [],
      pinned: true,
    });
  });

  it('[UI-66] a tag’s tasks are the tag as the quick filter holds it, normalised as the parser does', async () => {
    expect(tagFilter('work')).toEqual({ field: 'tags', op: 'contains', value: 'work' });
    const s = await loadSchema((await testCore()).ctx);
    const typed = readQuickFilter('#Work', s.filter); // as typed into the bar
    expect(typed.kind === 'filter' && typed.filter).toEqual(tagFilter('Work'));
  });

  it('[UI-59] the palette’s Save as view is offered only while the bar holds a filter, and opens the editor on what core composed (R-148, Q75)', async () => {
    const t = await testCore();
    await seedNewAccount(t.ctx);
    const today = await getView(t.ctx, builtinViewId(t.ctx, 'today'));
    const registry = createDefaultRegistry();
    const { ctx, calls } = commandContext(t);
    const offered = (over: object) =>
      registry.forPalette({ ...ctx, view: today, ...over }).some((c) => c.id === 'view.saveQuickFilter');
    const typed = { field: 'tags', op: 'contains', value: 'calls' } as const;
    expect([
      offered({}),
      offered({ quick: { text: 'cal', applied: null } }),
      offered({ quick: { text: '#calls', applied: typed } }),
    ]).toEqual([false, false, true]);
    await registry.run(
      'view.saveQuickFilter',
      { ...ctx, view: today, quick: { text: '#calls', applied: typed } },
      undefined,
    );
    expect(calls).toEqual([
      `new view Today · #calls ${JSON.stringify({ all: [today.filter, typed] })} from ${today.id}`,
    ]);
  });
});
