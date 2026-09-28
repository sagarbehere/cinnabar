import { parseFilter } from '@cmtodo/filter';
import { describe, expect, it } from 'vitest';
import { displayFilter } from './display';
import { createTestCore } from './testing';

async function setup() {
  const t = createTestCore();
  const app = await t.task({ title: 'Todo app' });
  const spike = await t.task({ title: 'Evolu spike', parentId: app });
  await t.task({ title: 'Raw SQL WHERE', parentId: spike, do_date: '2026-09-27' });
  await t.task({ title: 'Vue wrapper', parentId: spike, status: 'done', do_date: '2026-09-27' });
  await t.task({ title: 'Relay', parentId: app, do_date: '2026-09-27' });
  await t.task({ title: 'Later', parentId: app, do_date: '2026-10-10' });
  await t.task({ title: 'Call electrician', do_date: '2026-09-26' });
  const schema = await t.schema();
  const r = parseFilter('open & do <= today', schema.filter);
  if (!r.ok) throw new Error(r.error.message);
  return { t, schema, filter: r.filter };
}

describe('hierarchy display', () => {
  it('[FILT-14] context mode shows matches under their ancestors; non-matching ancestors are dimmed and not counted', async () => {
    const { t, schema, filter } = await setup();
    const d = await displayFilter(t.ctx, schema, filter, 'context', { completedChildren: 'hidden' });
    expect(d.items.map((i) => `${'  '.repeat(i.depth)}${i.task.title}${i.dimmed ? ' (dimmed)' : ''}`)).toEqual([
      'Todo app (dimmed)',
      '  Evolu spike (dimmed)',
      '    Raw SQL WHERE',
      '  Relay',
      'Call electrician',
    ]);
    expect(d.count).toBe(3);
  });

  it('[FILT-14] grouped by a date, context applies within each group: a parent repeats in every group with its subtasks', async () => {
    const { t, schema } = await setup();
    const dated = parseFilter('open & do >= 2026-09-01', schema.filter);
    if (!dated.ok) throw new Error(dated.error.message);
    const d = await displayFilter(t.ctx, schema, dated.filter, 'context', { groupField: 'do_date' });
    expect(d.items.map((i) => `${i.groupValue} ${'  '.repeat(i.depth)}${i.task.title}${i.dimmed ? ' (dimmed)' : ''}`)).toEqual([
      '2026-09-26 Call electrician',
      '2026-09-27 Todo app (dimmed)',
      '2026-09-27   Evolu spike (dimmed)',
      '2026-09-27     Raw SQL WHERE',
      '2026-09-27   Relay',
      '2026-10-10 Todo app (dimmed)',
      '2026-10-10   Later',
    ]); // and no "Show N completed" rows in date groups
    expect(d.count).toBe(4);
    // A parent that matches in its own group is a normal row there, and dimmed elsewhere.
    const trip = await t.task({ title: 'Plan trip', do_date: '2026-10-10' });
    await t.task({ title: 'Book flights', parentId: trip, do_date: '2026-09-27' });
    const again = await displayFilter(t.ctx, schema, dated.filter, 'context', { groupField: 'do_date' });
    expect(again.items.filter((i) => i.task.title === 'Plan trip').map((i) => [i.groupValue, i.dimmed])).toEqual([['2026-09-27', true], ['2026-10-10', false]]);
  });

  it('[FILT-15] flat mode shows only matches; each knows its ancestors (for the parent hint)', async () => {
    const { t, schema, filter } = await setup();
    const d = await displayFilter(t.ctx, schema, filter, 'flat');
    expect(d.items.map((i) => [i.task.title, i.breadcrumb, i.depth, i.dimmed])).toEqual([
      ['Raw SQL WHERE', ['Todo app', 'Evolu spike'], 0, false],
      ['Relay', ['Todo app'], 0, false],
      ['Call electrician', [], 0, false],
    ]);
    expect(d.count).toBe(3);
  });

  const lines = (d: Awaited<ReturnType<typeof displayFilter>>) =>
    d.items.map((i) => `${'  '.repeat(i.depth)}${i.kind === 'completed-toggle' ? `Show ${i.count} completed${i.expanded ? ' ▾' : ''}` : `${i.task.title}${i.completed ? ' (struck)' : ''}`}`);

  it('[UI-14] context mode groups completed children of shown tasks behind "Show N completed", collapsed by default', async () => {
    const { t, schema, filter } = await setup();
    const d = await displayFilter(t.ctx, schema, filter, 'context');
    expect(lines(d)).toEqual(['Todo app', '  Evolu spike', '    Raw SQL WHERE', '    Show 1 completed', '  Relay', 'Call electrician']);
    const expanded = await displayFilter(t.ctx, schema, filter, 'context', { expanded: new Set([d.items[1]!.id]) });
    expect(lines(expanded)).toEqual(['Todo app', '  Evolu spike', '    Raw SQL WHERE', '    Show 1 completed ▾', '    Vue wrapper (struck)', '  Relay', 'Call electrician']);
    expect(d.count).toBe(3);
    // Children that match the filter themselves (as in the Logbook) are ordinary matches.
    const logbook = parseFilter('done | cancelled', schema.filter);
    if (!logbook.ok) throw new Error();
    const lb = await displayFilter(t.ctx, schema, logbook.filter, 'context');
    expect(lines(lb)).toEqual(['Todo app', '  Evolu spike', '    Vue wrapper']);
  });

  it('[UI-16] completed_children "hidden" omits the completed row entirely', async () => {
    const { t, schema, filter } = await setup();
    const d = await displayFilter(t.ctx, schema, filter, 'context', { completedChildren: 'hidden' });
    expect(d.items.some((i) => i.kind === 'completed-toggle')).toBe(false);
  });

  it('[UI-17] a task completed during this visit stays visible, struck through, and stops counting', async () => {
    const { t, schema, filter } = await setup();
    const relay = (await displayFilter(t.ctx, schema, filter, 'context')).items.find((i) => i.task.title === 'Relay')!.id;
    await t.storage.mutate([{ type: 'update', table: 'task', id: relay, values: { status: 'done' } }]);
    const gone = await displayFilter(t.ctx, schema, filter, 'context', { completedChildren: 'hidden' });
    expect(gone.items.map((i) => i.task.title)).not.toContain('Relay');
    const stays = await displayFilter(t.ctx, schema, filter, 'context', { completedChildren: 'hidden', lingering: new Set([relay]) });
    expect(lines(stays)).toContain('  Relay (struck)');
    expect(stays.count).toBe(2);
  });
});
