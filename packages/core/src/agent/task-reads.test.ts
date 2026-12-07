// ADR 250 decisions 12 and 13: what the agent's reads over tasks read: a view's list, a query's filter and matches, each
// listed task in brief.
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { createTestCore, sidebarView, writtenElsewhere, type TestCore } from '../testing';
import { builtinViewId } from '../ids';
import { seedNewAccount } from '../views';
import { explainQuery, listedItems, ONE_QUERY_FORM_TEXT, queryFilter, queryRun, viewRun } from './task-reads';

async function account(): Promise<TestCore> {
  const t = createTestCore();
  await seedNewAccount(t.ctx);
  return t;
}

describe('[AGENT-03] run_view’s read', () => {
  it('[AGENT-03] a view’s list as the app reads it, with its name and its header’s count', async () => {
    const t = await account();
    const a = await t.task({ title: 'Call the bank' });
    const b = await t.task({ title: 'Water plants' });
    const run = await viewRun(t.ctx, await t.schema(), builtinViewId(t.ctx, 'inbox'));
    expect(run).toMatchObject({ kind: 'list', name: 'Inbox', count: { rest: 2, someday: 0 }, groupingGone: null });
    if (run.kind !== 'list') return;
    expect(run.items.map((i) => i.id).sort()).toEqual([a, b].sort()); // in the Inbox's own sort
  });

  it('[AGENT-03] a view gone, and one whose list can’t be read, with why', async () => {
    const t = await account();
    expect(await viewRun(t.ctx, await t.schema(), 'no-such-view')).toEqual({ kind: 'gone' });
    const id = await sidebarView(t, 'Broken');
    await writtenElsewhere(t, 'view', id, { filter: JSON.stringify({ field: 'gone_prop', op: '=', value: 'x' }) });
    const run = await viewRun(t.ctx, await t.schema(), id);
    expect(run.kind).toBe('needsRepair');
    if (run.kind === 'needsRepair') expect(run.reasons.length).toBeGreaterThan(0);
  });
});

describe('[AGENT-05] query’s filter', () => {
  it('[AGENT-05] exactly one of text, tree or a WHERE expression', async () => {
    const s = await (await account()).schema();
    expect(queryFilter(s, {})).toEqual({ problem: ONE_QUERY_FORM_TEXT });
    expect(queryFilter(s, { filter: 'open', sql_where: '1' })).toEqual({ problem: ONE_QUERY_FORM_TEXT });
    expect(queryFilter(s, { filter: 'open' })).toHaveProperty('filter');
    expect(queryFilter(s, { ast: { all: [] } })).toEqual({ filter: { all: [] } });
    expect(queryFilter(s, { sql_where: "title = 'x'" })).toEqual({ filter: { sql: "title = 'x'" } });
  });

  it('[AGENT-05] text that doesn’t parse names its place; a tree that isn’t a filter is refused', async () => {
    const s = await (await account()).schema();
    const bad = queryFilter(s, { filter: 'open & (due <' });
    expect(bad).toHaveProperty('problem');
    expect((bad as { problem: string }).problem).toMatch(/\(line 1, column \d+\)$/);
    expect(queryFilter(s, { ast: { flavour: 'mint' } })).toHaveProperty('problem');
  });

  it('[AGENT-05] [FILT-18] a WHERE expression goes through the raw sql node’s check, as a view’s does', async () => {
    const s = await (await account()).schema();
    for (const sql_where of ['1); DROP TABLE task; --', 'SELECT * FROM task', 'no_such_column = 1'])
      expect(queryFilter(s, { sql_where })).toHaveProperty('problem');
  });

  it('[AGENT-05] explain: the filter as the language writes it, and what it matches as a view counts it', async () => {
    const t = await account();
    await t.task({ title: 'Call the bank' });
    await t.task({ title: 'Plan the trip', someday: true });
    const s = await t.schema();
    const asked = queryFilter(s, { filter: 'open' });
    if (!('filter' in asked)) throw new Error(asked.problem);
    expect(await explainQuery(t.ctx, s, asked.filter)).toEqual({ filter: 'open', count: { rest: 1, someday: 1 } });
  });
});

describe('[AGENT-03] a listed task', () => {
  it('[AGENT-03] [FILT-15] a query’s matches flat, each a task in brief: dates shown, flags, tags, notes or none', async () => {
    const t = await account();
    const parent = await t.task({ title: 'Trip' });
    const child = await t.task({
      title: 'Book the train',
      parentId: parent,
      tags: ['travel'],
      notes: 'Window seat',
      do_date: FIXTURE_TODAY,
    });
    const s = await t.schema();
    const asked = queryFilter(s, { filter: '#travel' });
    if (!('filter' in asked)) throw new Error(asked.problem);
    const run = await queryRun(t.ctx, s, asked.filter);
    const [item] = await listedItems(t.ctx, s, run.items, run.shownBelow);
    expect(run.items).toHaveLength(1);
    expect(item).toMatchObject({
      depth: 0,
      context: false,
      openBelow: 0,
      task: {
        id: child,
        title: 'Book the train',
        status: 'open',
        parent: { id: parent, title: 'Trip' },
        dates: { do_date: { date: FIXTURE_TODAY, time: null } },
        tags: ['travel'],
        repeat: null,
        hasNotes: true,
      },
    });
    expect(Object.keys(item!.task.dates)).toEqual(['do_date']); // the dates it doesn't show are left out
    expect(item!.task.flags).toMatchObject({ inbox: false, someday: false });
  });

  it('[AGENT-03] [FILT-14] a view’s context row: shown for the tasks below it, with how many open below it match', async () => {
    const t = await account();
    const parent = await t.task({ title: 'Trip' });
    await t.task({ title: 'Book the train', parentId: parent, tags: ['travel'] });
    const view = await sidebarView(t, 'Travel');
    const travel = queryFilter(await t.schema(), { filter: '#travel' });
    if (!('filter' in travel)) throw new Error(travel.problem);
    await writtenElsewhere(t, 'view', view, { filter: JSON.stringify(travel.filter) });
    const s = await t.schema();
    const run = await viewRun(t.ctx, s, view);
    if (run.kind !== 'list') throw new Error(run.kind);
    const items = await listedItems(t.ctx, s, run.items, run.shownBelow);
    expect(items.map((i) => [i.task.title, i.depth, i.context, i.openBelow])).toEqual([
      ['Trip', 0, true, 1],
      ['Book the train', 1, false, 0],
    ]);
  });
});
