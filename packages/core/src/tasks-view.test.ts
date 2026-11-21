import {
  INHERITABLE_FIELDS,
  isIsoDate,
  literalProblem,
  parseFilter,
  PROPERTY_TYPES,
  ROW_FIELDS,
  TASKS_V_COLUMNS,
  type Filter,
} from '@cinnabar/filter';
import fc from 'fast-check';
import { SCHEMA, type Row } from '@cinnabar/storage';
import { beforeEach, describe, expect, it } from 'vitest';
import { createProperty } from './operations/properties';
import { inTx } from './tx';
import { queryTasks } from './query';
import { matchingIds } from './into-view';
import { MAX_DEPTH } from './tree';
import { maintenance } from './maintenance';
import { inheritedFieldNames } from './inherited-fields';
import { propertyUsage } from './properties';
import { storedValues } from './stored-values';
import {
  liveTasks,
  optionId,
  PROPERTY_ON_STORAGE_MS,
  storedRows,
  testCore,
  writtenElsewhere,
  type ElsewhereWrite,
  type TestCore,
  runOp,
} from './testing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';

// The tasks_v projection (ADR 059), on rows as a sync could leave them (written directly, as other
// devices' changes arrive, `writtenElsewhere`), read back through core's reads. Also on Evolu (`npm run test:evolu`).

let t: TestCore;
beforeEach(async () => {
  t = await testCore();
});

/** A task's id, in the storage's own format, from a readable name (its title). */
const id = (name: string) => t.storage.idFromString(`tasks-view ${name}`);
const task = (name: string, values: Row = {}): ElsewhereWrite => ({
  table: 'task',
  id: id(name),
  values: { title: name, status: 'open', order_key: 'a0', parent_id: null, ...values },
});
const byTitle = async () => Object.fromEntries((await liveTasks(t)).map((r) => [r.title, r]));
const titles = async () => (await liveTasks(t)).map((r) => r.title).sort();

describe('tasks_v', () => {
  it('[DATA-04] excludes soft-deleted rows everywhere', async () => {
    await writtenElsewhere(t, [task('a'), task('b', { parent_id: id('a') }), task('gone', { parent_id: id('a') })]);
    await writtenElsewhere(t, [{ table: 'task', id: id('gone'), values: { isDeleted: 1 } }]);
    await writtenElsewhere(t, [{ table: 'task_tag', values: { task_id: id('a'), tag: 'old', isDeleted: 1 } }]);
    expect(await titles()).toEqual(['a', 'b']);
    expect((await byTitle()).a).toMatchObject({ child_count: 1, tags: [] });
  });

  it('[DATA-14] exposes every task column with spec names, plus tags as a sorted JSON array', async () => {
    await writtenElsewhere(t, [
      task('a', { do_date: FIXTURE_TODAY, created_by: 'mac-studio', created_at: '2026-09-20T09:00:00.000Z' }),
    ]);
    await writtenElsewhere(
      t,
      ['work', 'calls'].map((tag) => ({ table: 'task_tag', values: { task_id: id('a'), tag } }) as ElsewhereWrite),
    );
    const [row] = await liveTasks(t);
    for (const column of Object.keys(SCHEMA.task)) expect(row).toHaveProperty(column);
    expect(row).toMatchObject({
      title: 'a',
      do_date: FIXTURE_TODAY,
      created_by: 'mac-studio',
      created_at: '2026-09-20T09:00:00.000Z',
      tags: ['calls', 'work'],
    }); // [DATA-35] its own column
  });

  it('[DATA-31] every inheritable field in the catalogue has its own value and its source as columns', async () => {
    await writtenElsewhere(t, [task('a')]);
    const [row] = await liveTasks(t);
    for (const f of INHERITABLE_FIELDS) {
      expect(row).toHaveProperty(`${f}__own`);
      expect(row).toHaveProperty(`${f}__from`);
    }
  });

  it('[DATA-31] a child carries exactly `inheritedFieldNames`’ fields from its parent, for every choice of inherited fields (R-131)', async () => {
    await runOp(t, createProperty, { key: 'waiting_on', name: 'Waiting on', type: 'text' });
    await runOp(t, createProperty, { key: 'urgent', name: 'Urgent', type: 'boolean' });
    const s = await t.schema();
    await writtenElsewhere(t, [
      task('parent', {
        do_date: FIXTURE_TODAY,
        due_date: FIXTURE_TODAY,
        deadline: FIXTURE_TODAY,
        inbox: 1,
        someday: 1,
      }),
      task('child', { parent_id: id('parent') }),
    ]);
    await writtenElsewhere(
      t,
      s.properties.map((p): ElsewhereWrite => ({
        table: 'task_prop',
        values: {
          task_id: id('parent'),
          property_id: p.id,
          value: JSON.stringify(p.type === 'boolean' ? true : 'Ana'),
        },
      })),
    );
    const fields = [...INHERITABLE_FIELDS, ...s.properties.map((p) => p.key)];
    const subsets = <T>(items: readonly T[]): T[][] =>
      items.reduce<T[][]>((all, x) => [...all, ...all.map((a) => [...a, x])], [[]]);
    for (const inherited of subsets(INHERITABLE_FIELDS)) {
      for (const props of subsets(s.properties.map((p) => p.key))) {
        const schema = {
          ...s,
          inherited,
          properties: s.properties.map((p) => ({ ...p, inherited: props.includes(p.key) })),
        };
        const child = (await queryTasks(t.ctx, schema)).find((r) => r.title === 'child');
        const carried = fields.filter((f) => child?.[`${f}__from`] === id('parent'));
        expect(carried, JSON.stringify({ inherited, props })).toEqual([...inherited, ...props]); // the choice itself, not the owner's answer
        expect(inheritedFieldNames(schema)).toEqual(carried);
      }
    }
  });

  it('[DATA-26] the projection’s columns are exactly the catalogue’s plus each property’s, so a column added unlisted fails here (ADR 069)', async () => {
    await inTx(t.ctx, async (tx) => {
      await createProperty(tx, t.ctx, await t.schema(), { key: 'estimate', name: 'Estimate', type: 'duration' });
      await createProperty(tx, t.ctx, await t.schema(), {
        key: 'priority',
        name: 'Priority',
        type: 'select',
        options: [{ label: 'P1' }],
      });
    });
    await writtenElsewhere(t, [task('a')]);
    const [row] = await queryTasks(t.ctx, await t.schema());
    const property = [
      'estimate',
      'estimate__own',
      'estimate__from',
      'priority',
      'priority__own',
      'priority__from',
      'priority__rank',
    ];
    expect(
      Object.keys(row ?? {})
        .filter((c) => !ROW_FIELDS.includes(c))
        .sort(),
    ).toEqual([...TASKS_V_COLUMNS, ...property].sort());
  });

  it('[DATA-31] [FILT-16] a custom yes/no never set reads as no, in tasks_v and in filters; its own value stays unset (ADR 071)', async () => {
    await runOp(t, createProperty, { key: 'urgent', name: 'Urgent', type: 'boolean' });
    await writtenElsewhere(t, [task('a')]);
    const s = await t.schema();
    const [row] = await queryTasks(t.ctx, s);
    expect(row).toMatchObject({ urgent: false, urgent__own: null });
    expect(
      (await queryTasks(t.ctx, s, { filter: { not: { field: 'urgent', op: 'eq', value: true } } })).map((r) => r.title),
    ).toEqual(['a']);
    expect(await queryTasks(t.ctx, s, { filter: { field: 'urgent', op: 'eq', value: false } })).toHaveLength(1);
  });

  it('[DATA-06] a stored status neither open nor done reads as open: in the row, in filters and in the open-subtask count (ADR 113)', async () => {
    await writtenElsewhere(t, [
      task('parent'),
      task('stray', { parent_id: id('parent'), status: 'cancelled' }),
      task('unset', { parent_id: id('parent'), status: null }),
      task('finished', { parent_id: id('parent'), status: 'done' }),
    ]);
    const s = await t.schema();
    const rows = Object.fromEntries((await queryTasks(t.ctx, s)).map((r) => [r.title, r]));
    expect([rows.stray?.status, rows.unset?.status, rows.finished?.status]).toEqual(['open', 'open', 'done']);
    expect(rows.parent).toMatchObject({ open_child_count: 2, open_descendant_count: 2 });
    const open = await queryTasks(t.ctx, s, { filter: { field: 'status', op: 'eq', value: 'open' } });
    expect(open.map((r) => r.title).sort()).toEqual(['parent', 'stray', 'unset']);
    const done = await queryTasks(t.ctx, s, { filter: { field: 'status', op: 'eq', value: 'done' } });
    expect(done.map((r) => r.title)).toEqual(['finished']);
  });

  it('[DATA-15] exposes one typed column per property, with a rank for selects', async () => {
    await runOp(t, createProperty, {
      key: 'priority',
      name: 'Priority',
      type: 'select',
      options: [{ label: 'P1' }, { label: 'P2' }],
    });
    await runOp(t, createProperty, {
      key: 'context',
      name: 'Context',
      type: 'multi_select',
      options: [{ label: 'laptop' }],
    });
    const schema = await t.schema();
    const prop = (key: string) => {
      const found = schema.properties.find((p) => p.key === key);
      if (!found) throw new Error(`no property ${key}`);
      return found.id;
    };
    await writtenElsewhere(t, [task('a'), task('b')]);
    await writtenElsewhere(t, [
      {
        table: 'task_prop',
        values: {
          task_id: id('a'),
          property_id: prop('priority'),
          value: JSON.stringify(optionId(schema, 'priority', 'P2')),
        },
      },
      {
        table: 'task_option',
        values: { task_id: id('a'), property_id: prop('context'), option_id: optionId(schema, 'context', 'laptop') },
      }, // [DATA-40]
      {
        table: 'task_prop',
        values: {
          task_id: id('b'),
          property_id: prop('priority'),
          value: JSON.stringify(optionId(schema, 'priority', 'P1')),
          isDeleted: 1,
        },
      },
    ]);
    const rows = await byTitle();
    expect(rows.a).toMatchObject({
      priority: optionId(schema, 'priority', 'P2'),
      priority__rank: 1,
      context: [optionId(schema, 'context', 'laptop')],
    });
    expect(rows.b).toMatchObject({ priority: null, priority__rank: null, context: null });
  });

  it('[DATA-12] a select whose every option was removed on another device still reads: its value kept, ranked nothing (found by sync-repair.spec.ts:24)', async () => {
    await runOp(t, createProperty, { key: 'priority', name: 'Priority', type: 'select', options: [{ label: 'P1' }] });
    const schema = await t.schema();
    const p1 = optionId(schema, 'priority', 'P1');
    const def = schema.properties.find((p) => p.key === 'priority');
    if (!def) throw new Error('no priority');
    await writtenElsewhere(t, [task('a')]);
    await writtenElsewhere(t, [
      { table: 'task_prop', values: { task_id: id('a'), property_id: def.id, value: JSON.stringify(p1) } },
    ]);
    await writtenElsewhere(t, [{ table: 'property_def', id: def.id, values: { options: '[]' } }]); // as another device's write arrives
    const rows = await byTitle();
    expect(rows.a).toMatchObject({ priority: p1, priority__rank: null });
    expect(
      (await queryTasks(t.ctx, await t.schema(), { filter: { field: 'priority', op: 'not_empty' } })).map(
        (r) => r.title,
      ),
    ).toEqual(['a']);
  });

  it('[DATA-15] a stored value that isn’t JSON reads as not set: every task query still runs, an inherited value shows through, usage and maintenance skip it (ADR 124 decision 5)', async () => {
    const zone = await runOp(t, createProperty, { key: 'zone', name: 'Zone', type: 'text' });
    await writtenElsewhere(t, [{ table: 'property_def', id: zone, values: { inherited: 1 } }]);
    await writtenElsewhere(t, [task('parent'), task('child', { parent_id: id('parent') }), task('alone')]);
    await writtenElsewhere(t, [
      { table: 'task_prop', values: { task_id: id('parent'), property_id: zone, value: JSON.stringify('north') } },
      { table: 'task_prop', values: { task_id: id('child'), property_id: zone, value: 'north' } }, // not JSON: another version's, or a bug's
      { table: 'task_prop', values: { task_id: id('alone'), property_id: zone, value: '{' } },
    ]);
    const rows = await byTitle();
    expect(rows.child).toMatchObject({ zone: 'north', zone__own: null, zone__from: id('parent') });
    expect(rows.alone).toMatchObject({ zone: null, zone__own: null });
    expect(
      (await queryTasks(t.ctx, await t.schema(), { filter: { field: 'zone', op: 'is_empty' } })).map((r) => r.title),
    ).toEqual(['alone']);
    expect((await propertyUsage(t.ctx, await t.schema(), zone)).tasks).toBe(1);
    await maintenance(t.ctx); // the old-type repair reads values too: it runs, and leaves the row
    expect((await storedRows(t, 'task_prop')).filter((r) => r.task_id === id('alone')).map((r) => r.value)).toEqual([
      '{',
    ]);
  });

  it('[DATA-43] a stored date or do time that isn’t one reads as not set: an inherited date shows through, filters see none, and the row is left (OQ-25)', async () => {
    await writtenElsewhere(t, [
      task('parent', { due_date: '2026-10-20' }),
      task('child', { parent_id: id('parent'), due_date: '2026-02-30' }), // no such day
      task('soon', { do_date: 'soon', deadline: '', do_time: '9:00' }),
      task('dated', { do_date: '2026-10-05', do_time: '09:00' }),
    ]);
    const rows = await byTitle();
    expect(rows.child).toMatchObject({ due_date: '2026-10-20', due_date__own: null, due_date__from: id('parent') });
    expect(rows.soon).toMatchObject({ do_date: null, do_date__own: null, deadline: null, do_time: null });
    expect(rows.dated).toMatchObject({ do_date: '2026-10-05', do_time: '09:00' });
    const titles = async (filter: Filter) =>
      (await queryTasks(t.ctx, await t.schema(), { filter })).map((r) => r.title).sort();
    expect(await titles({ field: 'do_date', op: 'lte', value: '2026-10-05' })).toEqual(['dated']); // as text, "" was before every date
    expect(await titles({ field: 'do_date', op: 'gt', value: '2026-10-05' })).toEqual([]); // and "soon" after
    expect(await titles({ field: 'do_date', op: 'is_empty' })).toEqual(['child', 'parent', 'soon']);
    expect((await storedRows(t, 'task')).find((r) => r.id === id('soon'))).toMatchObject({
      do_date: 'soon',
      do_time: '9:00',
    });
  });

  it(
    '[DATA-43] [DATA-45] the projection keeps exactly the dates and times the write checks take (isIsoDate, HH:MM), near misses included (review F4); a time only with its date',
    async () => {
      const digits = (n: number) => fc.integer({ min: 0, max: 10 ** n - 1 }).map((v) => String(v).padStart(n, '0'));
      const date = fc.oneof(
        fc.tuple(digits(4), digits(2), digits(2)).map(([y, m, d]) => `${y}-${m}-${d}`), // any month and day, 0000–9999
        fc
          .tuple(fc.integer({ min: 0, max: 200 }), fc.integer({ min: 1, max: 12 }), fc.integer({ min: 28, max: 31 }))
          .map(([y, m, d]) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${d}`),
        fc.constantFrom(
          '2026-02-29',
          '2028-02-29',
          '2026-02-30',
          '2026-1-05',
          '2026-10-05 ',
          '2026-10-05T00:00',
          '',
          'soon',
        ),
      );
      const time = fc.oneof(
        fc.tuple(digits(2), digits(2)).map(([h, m]) => `${h}:${m}`),
        fc.constantFrom('9:00', '24:00', '23:59', '00:00', '12:60', '12:5', ''),
      );
      await writtenElsewhere(t, [task('one')]);
      await fc.assert(
        fc.asyncProperty(date, time, async (d, tm) => {
          await writtenElsewhere(t, [{ table: 'task', id: id('one'), values: { do_date: d, do_time: tm } }]);
          const row = (await byTitle()).one;
          expect([row?.do_date, row?.do_time]).toEqual([
            isIsoDate(d) ? d : null,
            isIsoDate(d) && literalProblem('time', tm) === null ? tm : null,
          ]);
        }),
        { numRuns: 300 },
      );
    },
    PROPERTY_ON_STORAGE_MS,
  );

  it('[DATA-12] the projection runs with a property of every type and no options (the class of the test above: SQL built from a list that can be empty)', async () => {
    for (const type of PROPERTY_TYPES) {
      await runOp(t, createProperty, { key: `p_${type}`, name: `P ${type}`, type });
    }
    await writtenElsewhere(t, [task('a')]);
    expect((await liveTasks(t)).map((r) => r.title)).toEqual(['a']);
  });

  it('[DATA-14] [DATA-40] a multi-select is its live task_option rows, in the options’ order, over a list not yet moved; none inherits', async () => {
    await runOp(t, createProperty, {
      key: 'context',
      name: 'Context',
      type: 'multi_select',
      options: [{ label: 'laptop' }, { label: 'phone' }, { label: 'errand' }],
    });
    let schema = await t.schema();
    const p = schema.properties.find((x) => x.key === 'context')!;
    await writtenElsewhere(t, [{ table: 'property_def', id: p.id, values: { inherited: 1 } }]);
    schema = await t.schema();
    const [laptop, phone, errand] = ['laptop', 'phone', 'errand'].map((l) => optionId(schema, 'context', l)) as [
      string,
      string,
      string,
    ];
    const option = (task: string, o: string, isDeleted = 0): ElsewhereWrite => ({
      table: 'task_option',
      values: { task_id: id(task), property_id: p.id, option_id: o, isDeleted },
    });
    await writtenElsewhere(t, [task('a'), task('b', { parent_id: id('a') }), task('c')]);
    await writtenElsewhere(t, [option('a', errand), option('a', laptop), option('a', phone, 1), option('c', phone)]);
    await writtenElsewhere(t, [
      { table: 'task_prop', values: { task_id: id('c'), property_id: p.id, value: JSON.stringify([errand]) } },
    ]);
    const rows = await byTitle();
    expect(rows.a).toMatchObject({ context: [laptop, errand], context__own: [laptop, errand], context__from: id('a') });
    expect(rows.b).toMatchObject({ context: [laptop, errand], context__own: null, context__from: id('a') }); // no live row: inherited
    expect(rows.c).toMatchObject({ context: [phone] }); // rows over a list not yet moved
  });

  it('[DATA-16] computes depth, root, ancestors and child counts', async () => {
    await writtenElsewhere(t, [
      task('r'),
      task('c1', { parent_id: id('r') }),
      task('c2', { parent_id: id('r'), status: 'done' }),
      task('g', { parent_id: id('c1') }),
    ]);
    const rows = await byTitle();
    expect(rows.r).toMatchObject({
      depth: 0,
      root_id: id('r'),
      ancestor_ids: [],
      child_count: 2,
      open_child_count: 1,
      is_leaf: 0,
    });
    expect(rows.c1).toMatchObject({ depth: 1, root_id: id('r'), ancestor_ids: [id('r')], child_count: 1 });
    expect(rows.g).toMatchObject({
      depth: 2,
      root_id: id('r'),
      ancestor_ids: [id('c1'), id('r')],
      child_count: 0,
      is_leaf: 1,
    });
  });

  it('[DATA-31] [TREE-08] B-51: tasks_v for some tasks gives exactly their rows of the whole projection, on any tree: loops, deleted, purged and missing parents, every field inherited', async () => {
    await runOp(t, createProperty, { key: 'zone', name: 'Zone', type: 'text' });
    await runOp(t, createProperty, {
      key: 'level',
      name: 'Level',
      type: 'select',
      options: [{ label: 'low' }, { label: 'high' }],
    });
    await runOp(t, createProperty, {
      key: 'places',
      name: 'Places',
      type: 'multi_select',
      options: [{ label: 'home' }, { label: 'desk' }],
    });
    const base = await t.schema();
    const schema = {
      ...base,
      inherited: [...INHERITABLE_FIELDS],
      properties: base.properties.map((p) => ({ ...p, inherited: true })),
    };
    const prop = (key: string) => schema.properties.find((p) => p.key === key)!.id;
    const option = (key: string, label: string) => optionId(schema, key, label);
    let run = 0;
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            parent: fc.option(fc.nat(12), { nil: null }), // any task, itself included (loops), or one that doesn't exist
            life: fc.constantFrom('live', 'live', 'deleted', 'purged'),
            date: fc.option(fc.constant(FIXTURE_TODAY), { nil: null }),
            inbox: fc.constantFrom(null, 0, 1),
            zone: fc.option(fc.constantFrom('north', 'south'), { nil: null }),
            level: fc.option(fc.constantFrom('low', 'high'), { nil: null }),
            places: fc.subarray(['home', 'desk']),
          }),
          { minLength: 1, maxLength: 10 },
        ),
        fc.array(fc.nat(9), { maxLength: 6 }),
        async (tasks, picked) => {
          const name = (i: number) => `r${run} ${i}`;
          run++;
          await writtenElsewhere(
            t,
            tasks.map((x, i) =>
              task(name(i), {
                parent_id:
                  x.parent === null ? null : id(x.parent < tasks.length ? name(x.parent) : `missing ${x.parent}`),
                do_date: x.date,
                inbox: x.inbox,
                isDeleted: x.life === 'live' ? null : 1,
                purged_at: x.life === 'purged' ? '2026-09-01T00:00:00.000Z' : null,
              }),
            ),
          );
          const values = tasks.flatMap((x, i): ElsewhereWrite[] => [
            ...(x.zone === null
              ? []
              : [
                  {
                    table: 'task_prop' as const,
                    values: { task_id: id(name(i)), property_id: prop('zone'), value: JSON.stringify(x.zone) },
                  },
                ]),
            ...(x.level === null
              ? []
              : [
                  {
                    table: 'task_prop' as const,
                    values: {
                      task_id: id(name(i)),
                      property_id: prop('level'),
                      value: JSON.stringify(option('level', x.level)),
                    },
                  },
                ]),
            ...x.places.map((p): ElsewhereWrite => ({
              table: 'task_option',
              values: { task_id: id(name(i)), property_id: prop('places'), option_id: option('places', p) },
            })),
          ]);
          if (values.length) await writtenElsewhere(t, values);
          const ids = [...new Set(picked.map((i) => id(name(i % tasks.length))))];
          const whole = (await queryTasks(t.ctx, schema)).filter((r) => ids.includes(r.id));
          expect(await queryTasks(t.ctx, schema, { ids })).toEqual(whole);
        },
      ),
      { numRuns: 30 },
    );
  });

  it('[FILT-18] B-51: a filter whose raw SQL reads tasks_v as a table finds every task there, though only some are read (review F1 of 3f52bce)', async () => {
    await writtenElsewhere(t, [task('p'), task('c', { parent_id: id('p') })]);
    const s = await t.schema();
    const parsed = parseFilter('sql:"id IN (SELECT parent_id FROM tasks_v AS q WHERE q.depth > 0)"', s.filter);
    if (!parsed.ok) throw new Error(parsed.error.message);
    expect((await queryTasks(t.ctx, s, { filter: parsed.filter })).map((r) => r.title)).toEqual(['p']);
    expect((await queryTasks(t.ctx, s, { filter: parsed.filter, ids: [id('p')] })).map((r) => r.title)).toEqual(['p']);
    expect([...(await matchingIds(t.ctx, s, parsed.filter, [id('p')]))]).toEqual([id('p')]);
  });

  it('[TREE-08] B-51: tasks_v for some tasks agrees with the whole projection past MAX_DEPTH: the deepest have no depth either way', async () => {
    const chain = Array.from({ length: MAX_DEPTH + 3 }, (_, i) =>
      task(`deep ${i}`, { parent_id: i === 0 ? null : id(`deep ${i - 1}`) }),
    );
    await writtenElsewhere(t, chain);
    const s = await t.schema();
    const ids = [0, MAX_DEPTH - 1, MAX_DEPTH, MAX_DEPTH + 1, MAX_DEPTH + 2].map((i) => id(`deep ${i}`));
    const whole = (await queryTasks(t.ctx, s)).filter((r) => ids.includes(r.id));
    expect(ids.map((i) => whole.find((r) => r.id === i)?.depth)).toEqual([0, MAX_DEPTH - 1, MAX_DEPTH, null, null]);
    expect(await queryTasks(t.ctx, s, { ids })).toEqual(whole);
  });

  it("[DATA-15] R-246: two live values of one property on one task (a file can hold them) read as the lowest id's, in tasks_v and in storedValues", async () => {
    const zone = await runOp(t, createProperty, { key: 'zone', name: 'Zone', type: 'text' });
    await writtenElsewhere(t, [task('a')]);
    const [low, high] = [t.storage.idFromString('two values 1'), t.storage.idFromString('two values 2')].sort() as [
      string,
      string,
    ];
    await writtenElsewhere(t, [
      { table: 'task_prop', id: high, values: { task_id: id('a'), property_id: zone, value: JSON.stringify('high') } },
      { table: 'task_prop', id: low, values: { task_id: id('a'), property_id: zone, value: JSON.stringify('low') } },
    ]);
    expect((await byTitle()).a?.zone).toBe('low');
    const s = await t.schema();
    expect(
      await storedValues(
        t.ctx,
        s.properties.find((p) => p.id === zone)!,
      ),
    ).toEqual([{ task: id('a'), value: 'low' }]);
  });

  it('[TREE-08] a parent cycle neither loops nor errors; its members have no depth', async () => {
    await writtenElsewhere(t, [
      task('x', { parent_id: id('y') }),
      task('y', { parent_id: id('x') }),
      task('z', { parent_id: id('x') }),
      task('ok'),
    ]);
    const rows = await byTitle();
    expect(await titles()).toEqual(['ok', 'x', 'y', 'z']);
    expect(rows.x).toMatchObject({ depth: null, root_id: null, ancestor_ids: undefined });
    expect(rows.z).toMatchObject({ depth: null }); // below a cycle, so unreachable from a root too
    expect(rows.ok).toMatchObject({ depth: 0 });
  });

  it('treats a task whose parent was deleted as top level', async () => {
    await writtenElsewhere(t, [task('p'), task('c', { parent_id: id('p') })]);
    await writtenElsewhere(t, [{ table: 'task', id: id('p'), values: { isDeleted: 1 } }]);
    expect(await liveTasks(t)).toMatchObject([{ title: 'c', depth: 0, root_id: id('c') }]);
  });
});
