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
    const d = await displayFilter(t.ctx, schema, filter, 'context');
    expect(d.items.map((i) => `${'  '.repeat(i.depth)}${i.task.title}${i.dimmed ? ' (dimmed)' : ''}`)).toEqual([
      'Todo app (dimmed)',
      '  Evolu spike (dimmed)',
      '    Raw SQL WHERE',
      '  Relay',
      'Call electrician',
    ]);
    expect(d.count).toBe(3);
  });

  it('[FILT-15] flat mode shows only matches, each with a breadcrumb', async () => {
    const { t, schema, filter } = await setup();
    const d = await displayFilter(t.ctx, schema, filter, 'flat');
    expect(d.items.map((i) => [i.task.title, i.breadcrumb, i.depth, i.dimmed])).toEqual([
      ['Raw SQL WHERE', ['Todo app', 'Evolu spike'], 0, false],
      ['Relay', ['Todo app'], 0, false],
      ['Call electrician', [], 0, false],
    ]);
    expect(d.count).toBe(3);
  });
});
