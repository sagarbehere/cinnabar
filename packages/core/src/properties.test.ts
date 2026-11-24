import { asPropKey, parseFilter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { keyTakeoverText, newPropertyNames, previewTypeChange, propertyUsage } from './properties';
import { FLAGGED_KEY_TEXT, propertyByKey, getTask, queryTasks } from './query';
import {
  changePropertyType,
  createProperty,
  deleteProperty,
  renamePropertyKey,
  updateProperty,
} from './operations/properties';
import { formatValue, parseValue } from './values';
import { inTx } from './tx';
import {
  addMockProperties,
  createTestCore,
  optionId,
  storedRows,
  type TestCore,
  writtenElsewhere,
  runOp,
  propertyIdOf,
  renamedKey,
} from './testing';
import { revert } from './undo-rows';
import { viewChips } from './view-chips';
import { getView, loadViews, viewNeedsRepair, viewProblems } from './views';
import { createView } from './operations/views';

async function setup() {
  const t = createTestCore();
  await addMockProperties(t);
  const s = await t.schema();
  const p1 = optionId(s, 'priority', 'P1');
  const p2 = optionId(s, 'priority', 'P2');
  const p3 = optionId(s, 'priority', 'P3');
  const a = await t.task({ title: 'a', props: { priority: p1, estimate: 30 } });
  const b = await t.task({ title: 'b', props: { priority: p2, estimate: 90 } });
  const c = await t.task({ title: 'c', props: { priority: p3 } });
  return { t, a, b, c, p1, p2, p3 };
}
const parse = async (t: TestCore, text: string) => {
  const r = parseFilter(text, (await t.schema()).filter);
  if (!r.ok) throw new Error(r.error.message);
  return r.filter;
};
const titles = async (t: TestCore, text: string) =>
  (await queryTasks(t.ctx, await t.schema(), { filter: await parse(t, text) })).map((r) => r.title).sort();

describe('a sentence naming a key beside view names ([PROP-24], [PROP-08])', () => {
  it('[PROP-24] the key is its own part: a view name holding a backtick or a brace stays plain text', () => {
    expect(keyTakeoverText('estimate', ['Calm `ones`', '{keys:Enter}'])).toEqual({
      before: '2 views use ',
      code: 'estimate',
      after: ' and will start using this property: Calm `ones`, {keys:Enter}.',
    });
  });
});

describe('select options', () => {
  it('[PROP-01] option order defines comparison: priority >= P2 matches P1 and P2', async () => {
    const { t } = await setup();
    expect(await titles(t, 'priority >= P2')).toEqual(['a', 'b']);
    // Reordering the options changes the comparison, not the values.
    const s = await t.schema();
    const [o1, o2, o3, o4] = s.properties.find((p) => p.key === 'priority')!.options;
    await inTx(t.ctx, (tx) =>
      updateProperty(tx, t.ctx, s, {
        id: propertyByKey(s, 'priority', { flagged: true }).id,
        edit: { options: [o3!, o2!, o1!, o4!] },
      }),
    );
    expect(await titles(t, 'priority >= P2')).toEqual(['b', 'c']);
  });

  it('[DATA-12] options that aren’t JSON read as none and say why; the schema still loads; editing the options writes them again (ADR 124 decision 7)', async () => {
    const { t } = await setup();
    const id = await propertyIdOf(t, 'priority');
    await writtenElsewhere(t, 'property_def', id, { options: '[{' });
    const s = await t.schema(); // loadSchema used to throw here
    const p = s.properties.find((x) => x.id === id)!;
    expect(p).toMatchObject({ options: [], unreadable: 'Its options aren’t readable.' });
    expect(await titles(t, 'no priority')).not.toContain('a'); // its values name options it no longer reads: unknown, never empty ([DATA-12])
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id, edit: { options: [{ label: 'P1' }] } }));
    expect((await t.schema()).properties.find((x) => x.id === id)).not.toHaveProperty('unreadable');
  });

  it('[DATA-12] a default value that isn’t JSON reads as none, unmarked: nothing reads or edits it yet (ADR 124 decision 7, as built)', async () => {
    const { t } = await setup();
    const id = await propertyIdOf(t, 'priority');
    await writtenElsewhere(t, 'property_def', id, { default_value: '{' });
    const p = (await t.schema()).properties.find((x) => x.id === id)!;
    expect(p.default_value).toBeNull();
    expect(p).not.toHaveProperty('unreadable');
  });

  it('[PROP-02] renaming an option label changes no task value', async () => {
    const { t, a, p1 } = await setup();
    const s = await t.schema();
    const options = s.properties
      .find((p) => p.key === 'priority')!
      .options.map((o) => (o.id === p1 ? { ...o, label: 'Urgent' } : o));
    await inTx(t.ctx, (tx) =>
      updateProperty(tx, t.ctx, s, { id: propertyByKey(s, 'priority', { flagged: true }).id, edit: { options } }),
    );
    expect((await getTask(t.ctx, await t.schema(), a))!.priority).toBe(p1);
    expect(await titles(t, 'priority = Urgent')).toEqual(['a']);
  });

  it('refuses to remove an option that tasks use', async () => {
    const { t } = await setup();
    const s = await t.schema();
    const options = s.properties.find((p) => p.key === 'priority')!.options.slice(1);
    await expect(
      inTx(t.ctx, (tx) =>
        updateProperty(tx, t.ctx, s, { id: propertyByKey(s, 'priority', { flagged: true }).id, edit: { options } }),
      ),
    ).rejects.toThrow(/P1” is set on 1 task/);
  });
});

describe('settings screen operations', () => {
  it('[PROP-03] properties can be created, edited and deleted', async () => {
    const t = createTestCore();
    let s = await t.schema();
    await inTx(
      t.ctx,
      async (tx) => void (await createProperty(tx, t.ctx, s, { key: 'waiting_on', name: 'Waiting on', type: 'text' })),
    );
    s = await t.schema();
    await inTx(t.ctx, (tx) =>
      updateProperty(tx, t.ctx, s, {
        id: propertyByKey(s, 'waiting_on', { flagged: true }).id,
        edit: { name: 'Waiting for', showAsChip: true },
      }),
    );
    s = await t.schema();
    expect(s.properties).toMatchObject([{ key: 'waiting_on', name: 'Waiting for', show_as_chip: true }]);
    await inTx(t.ctx, (tx) =>
      deleteProperty(tx, t.ctx, s, { id: propertyByKey(s, 'waiting_on', { flagged: true }).id }),
    );
    expect((await t.schema()).properties).toEqual([]);
  });

  it('[PROP-05] a key is set at creation and changes only through the rename migration', async () => {
    const { t } = await setup();
    const s = await t.schema();
    // updateProperty has no way to change the key; only renamePropertyKey does.
    await inTx(t.ctx, (tx) =>
      updateProperty(tx, t.ctx, s, {
        id: propertyByKey(s, 'estimate', { flagged: true }).id,
        edit: { name: 'Effort' },
      }),
    );
    expect((await t.schema()).properties.find((p) => p.name === 'Effort')!.key).toBe('estimate');
    await expect(renamedKey(t, s, 'estimate', 'Bad Key')).rejects.toThrow(/can’t be a property key/);
    await expect(renamedKey(t, s, 'estimate', 'priority')).rejects.toThrow(/already exists/);
  });
});

describe('a key the app now reserves ([PROP-22], ADR 069)', () => {
  it('[PROP-22] [PROP-12] a def keyed like a column is left out of tasks_v and flagged, its views need repair, and a rename clears both', async () => {
    const t = createTestCore();
    const p = await runOp(t, createProperty, { key: 'removed_on', name: 'Removed on', type: 'text' });
    const a = await t.task({ title: 'a', props: { removed_on: 'Tuesday' } });
    const viewId = await runOp(t, createView, {
      pinned: true,
      name: 'Removed',
      filter: await parse(t, 'removed_on = Tuesday'),
      sort: { kind: 'manual' },
      group_by: null,
      chip_props: ['removed_on'],
      drop_rules: [],
    });
    // As an older device's rename would arrive by sync: the key and the view, written directly.
    const view = await getView(t.ctx, viewId);
    await writtenElsewhere(t, [
      { table: 'property_def', id: p, values: { key: 'deleted_at' } },
      {
        table: 'view',
        id: viewId,
        values: {
          filter: JSON.stringify({ field: 'deleted_at', op: 'eq', value: 'Tuesday' }),
          chip_props: JSON.stringify(['deleted_at']),
        },
      },
    ]);
    let s = await t.schema();
    expect(s.properties.map((x) => x.key)).not.toContain('deleted_at');
    expect(s.flagged).toEqual([
      expect.objectContaining({ key: 'deleted_at', problem: '“deleted_at” is a name the app uses.' }),
    ]);
    expect(FLAGGED_KEY_TEXT).toBe('The app now uses this key; give it a new one'); // what Settings says beside it
    expect((await getTask(t.ctx, s, a))?.deleted_at).toBeNull(); // the built-in column, not the property's value
    expect(viewProblems(s, await getView(t.ctx, viewId))).toContain(
      'Uses “deleted_at”, a key the app now reserves: rename it in Settings → Properties.',
    );

    await renamedKey(t, s, 'deleted_at', 'removed_on');
    s = await t.schema();
    expect(s.flagged).toEqual([]);
    expect((await getTask(t.ctx, s, a))?.removed_on).toBe('Tuesday'); // the value was kept all along
    expect(viewNeedsRepair(s, await getView(t.ctx, viewId))).toBe(false);
    expect(await getView(t.ctx, viewId)).toMatchObject({ chip_props: view.chip_props });
  });

  it('[PROP-22] a flagged property keyed like a built-in field: the name means the built-in, and renaming the property rewrites no view (Q65)', async () => {
    const t = createTestCore();
    const p = await runOp(t, createProperty, { key: 'heading', name: 'Heading', type: 'text' });
    const viewId = await runOp(t, createView, {
      pinned: true,
      name: 'By title',
      filter: await parse(t, 'title contains "trip" & sql:"title IS NOT NULL"'),
      sort: { kind: 'fields', fields: [{ field: 'title', dir: 'asc' }] },
      group_by: null,
      chip_props: ['title'],
      drop_rules: [],
    });
    await t.task({ title: 'Plan trip' });
    await writtenElsewhere(t, [{ table: 'property_def', id: p, values: { key: 'title' } }]); // as an older device could store it
    const views = await loadViews(t.ctx);
    const s = await t.schema();
    expect(s.flagged.map((x) => x.key)).toEqual(['title']);
    expect(await titles(t, 'title contains "trip"')).toEqual(['Plan trip']); // the built-in
    expect(viewNeedsRepair(s, await getView(t.ctx, viewId))).toBe(false); // nothing to repair: the name is the built-in's
    await runOp(t, renamePropertyKey, { id: p, key: 'heading', confirmed: true });
    expect((await t.schema()).flagged).toEqual([]);
    expect(await loadViews(t.ctx)).toEqual(views);
    expect((await getView(t.ctx, viewId)).sort).toEqual({ kind: 'fields', fields: [{ field: 'title', dir: 'asc' }] });
  });

  it('[DATA-26] creating or renaming onto a reserved key is refused with why', async () => {
    const { t } = await setup();
    await expect(runOp(t, createProperty, { key: 'due_soon', name: 'Due soon', type: 'text' })).rejects.toThrow(
      'Keys starting with “due_” are kept for the app’s own date columns.',
    );
    const s = await t.schema();
    await expect(
      inTx(
        t.ctx,
        async (tx) =>
          void (await renamePropertyKey(tx, t.ctx, s, {
            id: propertyByKey(s, 'estimate', { flagged: true }).id,
            key: 'now',
          })),
      ),
    ).rejects.toThrow('“now” is a name the app uses.');
  });
});

describe('yes/no as text (ADR 071)', () => {
  it('[PROP-15] [PROP-21] a yes/no becomes "yes"/"no" as text, and yes/no/true/false in any case read back', () => {
    const p = {
      id: 'u',
      key: 'urgent',
      name: 'Urgent',
      type: 'boolean' as const,
      options: [],
      default_value: null,
      show_as_chip: false,
      inherited: false,
      order_key: 'a0',
    };
    expect([formatValue(p, true), formatValue(p, false)]).toEqual(['yes', 'no']);
    for (const [text, v] of [
      ['yes', true],
      ['No', false],
      ['TRUE', true],
      ['false', false],
    ] as const)
      expect(parseValue({ type: 'boolean', options: [] }, text), text).toBe(v);
    expect(parseValue({ type: 'boolean', options: [] }, 'maybe')).toBeUndefined();
  });
});

describe('warnings about views (ADR 069, N6, N7)', () => {
  it('[PROP-24] a new property gets a key no property has and no view uses', async () => {
    const t = createTestCore();
    await inTx(t.ctx, async (tx) => {
      await createProperty(tx, t.ctx, await t.schema(), { key: 'property_1', name: 'Property 1', type: 'text' });
      await createProperty(tx, t.ctx, await t.schema(), { key: 'property_2', name: 'Property 2', type: 'text' });
    });
    await runOp(t, createView, {
      pinned: true,
      name: 'Old',
      filter: { sql: 'property_2 IS NOT NULL' },
      chip_props: [],
    });
    const before = await t.schema();
    await inTx(t.ctx, (tx) =>
      deleteProperty(tx, t.ctx, before, { id: propertyByKey(before, 'property_2', { flagged: true }).id }),
    );
    expect(await newPropertyNames(t.ctx, await t.schema())).toEqual({ key: 'property_3', name: 'Property 3' });
  });

  it('[PROP-08] [PROP-09] a type change that alters the stored form lists the views using the key in raw SQL; others list none', async () => {
    const { t } = await setup();
    const s = await t.schema();
    await inTx(t.ctx, async (tx) => {
      await createView(tx, t.ctx, s, {
        pinned: true,
        name: 'Raw P1',
        filter: { sql: 'priority__rank = 0' },
        chip_props: [],
      });
      await createView(tx, t.ctx, s, {
        pinned: true,
        name: 'Plain',
        filter: await parse(t, 'priority >= P2'),
        chip_props: [],
      }); // rechecked as usual, not listed
      await createView(tx, t.ctx, s, {
        pinned: true,
        name: 'Raw long',
        filter: { sql: 'estimate > 30' },
        chip_props: [],
      });
    });
    expect(
      (await previewTypeChange(t.ctx, s, propertyByKey(s, 'priority', { flagged: true }).id, 'multi_select'))?.rawSql,
    ).toEqual({ before: 'This view uses ', code: 'priority', after: ' in raw SQL and may need checking: Raw P1.' });
    expect(
      (await previewTypeChange(t.ctx, s, propertyByKey(s, 'estimate', { flagged: true }).id, 'number'))?.rawSql,
    ).toBeNull(); // duration → number: stored alike
    expect(
      (await previewTypeChange(t.ctx, s, propertyByKey(s, 'estimate', { flagged: true }).id, 'text'))?.rawSql,
    ).toEqual({ before: 'This view uses ', code: 'estimate', after: ' in raw SQL and may need checking: Raw long.' });
  });
});

describe('rename migration', () => {
  it('[PROP-06] rewrites the key inside raw SQL too: column names only, quoting and suffix kept (ADR 069)', async () => {
    const { t } = await setup();
    const s = await t.schema();
    let id = '';
    const sql = `estimate > 30 AND "Estimate" < 90 AND priority__rank <= 1 AND title NOT LIKE '%estimate%'`;
    await inTx(t.ctx, async (tx) => {
      id = await createView(tx, t.ctx, s, { pinned: true, name: 'Raw', filter: { sql } });
    });
    const before = await queryTasks(t.ctx, s, { filter: { sql } });
    await renamedKey(t, s, 'estimate', 'effort');
    const v = await getView(t.ctx, id);
    expect(v.filter).toEqual({
      sql: `effort > 30 AND "effort" < 90 AND priority__rank <= 1 AND title NOT LIKE '%estimate%'`,
    });
    const after = await t.schema();
    expect(viewNeedsRepair(after, v)).toBe(false);
    expect((await queryTasks(t.ctx, after, { filter: v.filter })).map((r) => r.id)).toEqual(before.map((r) => r.id)); // the same tasks
  });

  it('[PROP-06] a fragment that already needed repair is rewritten, not a reason to refuse; only the changed columns are written (ADR 069, §4 rule 1)', async () => {
    const { t } = await setup();
    const s = await t.schema();
    let broken = '';
    let chips = '';
    await inTx(t.ctx, async (tx) => {
      broken = await createView(tx, t.ctx, s, { pinned: true, name: 'Broken', filter: { all: [] }, chip_props: [] });
      chips = await createView(tx, t.ctx, s, {
        pinned: true,
        name: 'Chips',
        filter: { all: [] },
        chips: 'chosen',
        chip_props: ['estimate'],
      });
    });
    // As an older device could have stored it: a fragment naming a column that doesn't exist.
    await writtenElsewhere(t, 'view', broken, { filter: JSON.stringify({ sql: 'estimate > 30 AND nope = 1' }) });
    const set = await renamedKey(t, s, 'estimate', 'effort');
    expect((await getView(t.ctx, broken)).filter).toEqual({ sql: 'effort > 30 AND nope = 1' });
    const viewWrites = set.forward.flatMap((op) =>
      op.type === 'update' && op.table === 'view' ? [[op.id, Object.keys(op.values)]] : [],
    );
    expect(viewWrites).toEqual(
      expect.arrayContaining([
        [broken, ['filter']],
        [chips, ['chip_props']],
      ]),
    );
  });

  it('[PROP-06] rewrites the key in every view that refers to it; values stay', async () => {
    const { t, a } = await setup();
    const s = await t.schema();
    let viewId = '';
    await inTx(t.ctx, async (tx) => {
      viewId = await createView(tx, t.ctx, s, {
        pinned: true,
        name: 'Quick wins',
        filter: await parse(t, 'open & estimate < 1h'), // its rule makes a new task match it (D99)
        sort: { kind: 'fields', fields: [{ field: 'estimate', dir: 'asc' }], subtasks: false },
        group_by: null,
        chip_props: ['estimate', 'priority'],
        drop_rules: [{ field: 'estimate', action: 'set', value: 15 }],
      });
    });
    await renamedKey(t, s, 'estimate', 'effort');
    const v = await getView(t.ctx, viewId);
    expect(JSON.stringify(v)).not.toContain('"estimate"');
    expect(v).toMatchObject({
      sort: { kind: 'fields', fields: [{ field: 'effort', dir: 'asc' }], subtasks: false }, // "Sort subtasks too" stays off (R-72)
      chip_props: ['effort', 'priority'],
      drop_rules: [{ field: 'effort', action: 'set', value: 15 }],
    });
    expect(JSON.stringify(v.filter)).toContain('"field":"effort"');
    expect((await getTask(t.ctx, await t.schema(), a))!.effort).toBe(30);
    expect(viewNeedsRepair(await t.schema(), v)).toBe(false);
  });

  it('[PROP-06] [VIEW-18] a rename keeps a grouping’s order: the renamed property’s, and a date’s in another view (review F1 of 90d51e0)', async () => {
    const { t } = await setup();
    const s = await t.schema();
    const ids: string[] = [];
    await inTx(t.ctx, async (tx) => {
      for (const field of [asPropKey('priority'), 'do_date' as const])
        ids.push(
          await createView(tx, t.ctx, s, {
            pinned: true,
            name: `By ${field}`,
            filter: { all: [] },
            group_by: { by: 'field', field, dir: 'desc', empty: 'first' },
          }),
        );
    });
    await renamedKey(t, s, 'priority', 'urgency');
    expect((await getView(t.ctx, ids[0]!)).group_by).toEqual({
      by: 'field',
      field: 'urgency',
      dir: 'desc',
      empty: 'first',
    });
    expect((await getView(t.ctx, ids[1]!)).group_by).toEqual({
      by: 'field',
      field: 'do_date',
      dir: 'desc',
      empty: 'first',
    });
  });

  it('[PROP-07] is atomic: if any write fails, nothing changes', async () => {
    const { t } = await setup();
    const s = await t.schema();
    await inTx(
      t.ctx,
      async (tx) =>
        void (await createView(tx, t.ctx, s, { pinned: true, name: 'Est', filter: await parse(t, 'estimate > 10m') })),
    );
    const failing = {
      ...t.ctx,
      storage: {
        ...t.storage,
        mutate: async () => {
          throw new Error('disk full');
        },
      },
    };
    await expect(
      inTx(
        failing,
        async (tx) =>
          void (await renamePropertyKey(tx, failing, s, {
            id: propertyByKey(s, 'estimate', { flagged: true }).id,
            key: 'effort',
            confirmed: true,
          })),
      ),
    ).rejects.toThrow('disk full');
    const after = await t.schema();
    expect(after.properties.map((p) => p.key)).toContain('estimate');
    expect(JSON.stringify((await loadViews(t.ctx)).find((v) => v.name === 'Est')!.filter)).toContain('"estimate"');
  });
});

describe('type changes', () => {
  it('[PROP-08] safe pairs change directly: text ↔ long_text, select ↔ multi_select, number ↔ duration', async () => {
    const { t, a, b, p1 } = await setup();
    let s = await t.schema();
    await inTx(
      t.ctx,
      async (tx) =>
        void (await changePropertyType(tx, t.ctx, s, {
          id: propertyByKey(s, 'priority', { flagged: true }).id,
          type: 'multi_select',
        })),
    );
    s = await t.schema();
    expect((await getTask(t.ctx, s, a))!.priority).toEqual([p1]);
    await inTx(
      t.ctx,
      async (tx) =>
        void (await changePropertyType(tx, t.ctx, s, {
          id: propertyByKey(s, 'priority', { flagged: true }).id,
          type: 'select',
        })),
    );
    s = await t.schema();
    expect((await getTask(t.ctx, s, a))!.priority).toBe(p1);
    await inTx(
      t.ctx,
      async (tx) =>
        void (await changePropertyType(tx, t.ctx, s, {
          id: propertyByKey(s, 'estimate', { flagged: true }).id,
          type: 'number',
        })),
    );
    expect((await getTask(t.ctx, await t.schema(), b))!.estimate).toBe(90);
  });

  it('[PROP-09] other changes need "convert values", with a preview of failures', async () => {
    const { t } = await setup();
    const s = await t.schema();
    await expect(
      inTx(
        t.ctx,
        async (tx) =>
          void (await changePropertyType(tx, t.ctx, s, {
            id: propertyByKey(s, 'priority', { flagged: true }).id,
            type: 'number',
          })),
      ),
    ).rejects.toThrow('needs “convert values”.');
    expect(await previewTypeChange(t.ctx, s, propertyByKey(s, 'priority', { flagged: true }).id, 'number')).toEqual({
      type: 'number',
      values: 3,
      failures: 3,
      safe: false,
      rawSql: null,
      grouped: null,
    });
    expect(await previewTypeChange(t.ctx, s, propertyByKey(s, 'priority', { flagged: true }).id, 'text')).toEqual({
      type: 'text',
      values: 3,
      failures: 0,
      safe: false,
      rawSql: null,
      grouped: null,
    });
    expect(await previewTypeChange(t.ctx, s, propertyByKey(s, 'priority', { flagged: true }).id, 'select')).toBeNull(); // the same type: nothing to preview
    expect(
      await previewTypeChange(t.ctx, s, propertyByKey(s, 'priority', { flagged: true }).id, 'multi_select'),
    ).toMatchObject({ safe: true, failures: 0 });
  });

  it('[PROP-15] conversion goes through the text form', async () => {
    const { t, a, b } = await setup();
    let s = await t.schema();
    await inTx(
      t.ctx,
      async (tx) =>
        void (await changePropertyType(tx, t.ctx, s, {
          id: propertyByKey(s, 'estimate', { flagged: true }).id,
          type: 'text',
          convert: true,
        })),
    );
    s = await t.schema();
    expect((await getTask(t.ctx, s, b))!.estimate).toBe('1h 30m');
    await inTx(
      t.ctx,
      async (tx) =>
        void (await changePropertyType(tx, t.ctx, s, {
          id: propertyByKey(s, 'estimate', { flagged: true }).id,
          type: 'duration',
          convert: true,
        })),
    );
    expect((await getTask(t.ctx, await t.schema(), a))!.estimate).toBe(30);
    expect(parseValue({ type: 'boolean', options: [] }, 'Yes')).toBe(true);
    expect(parseValue({ type: 'date', options: [] }, '2026-10-01')).toBe('2026-10-01');
    expect(parseValue({ type: 'select', options: [{ id: 'x', label: 'High' }] }, ' high ')).toBe('x');
    expect(parseValue({ type: 'number', options: [] }, 'twelve')).toBeUndefined();
  });

  it('[PROP-15] a select converted to text writes each value once: its option rows cleared, its value written (ADR 157)', async () => {
    const { t, a } = await setup();
    const s = await t.schema();
    const priority = propertyByKey(s, 'priority', { flagged: true }).id;
    const set = await inTx(
      t.ctx,
      async (tx) => void (await changePropertyType(tx, t.ctx, s, { id: priority, type: 'text', convert: true })),
    );
    const row = (await storedRows(t, 'task_prop', { task_id: a, property_id: priority }))[0]!;
    expect(
      set.forward
        .filter((op) => op.table === 'task_prop' && 'id' in op && op.id === row.id)
        .map((op) => op.values.value),
    ).toEqual([JSON.stringify('P1')]);
  });

  it('[PROP-10] values that fail to convert are kept in `orphaned`, never dropped', async () => {
    const { t, a, p1 } = await setup();
    const s = await t.schema();
    await inTx(
      t.ctx,
      async (tx) =>
        void (await changePropertyType(tx, t.ctx, s, {
          id: propertyByKey(s, 'priority', { flagged: true }).id,
          type: 'number',
          convert: true,
        })),
    );
    const rows = await storedRows(t, 'task_prop', {
      task_id: a,
      property_id: s.properties.find((p) => p.key === 'priority')!.id,
    });
    expect(rows.map((r) => [r.value, r.orphaned])).toEqual([[null, JSON.stringify(p1)]]);
  });
});

describe('deleting', () => {
  it('[PROP-11] shows how many tasks have a value and which views use it', async () => {
    const { t } = await setup();
    const s = await t.schema();
    await inTx(
      t.ctx,
      async (tx) =>
        void (await createView(tx, t.ctx, s, {
          pinned: true,
          name: 'Urgent',
          filter: await parse(t, 'priority >= P2'),
        })),
    );
    const usage = await propertyUsage(t.ctx, s, propertyByKey(s, 'priority', { flagged: true }).id);
    expect(usage.tasks).toBe(3);
    expect(usage.views.map((v) => v.name)).toEqual(['Urgent']);
  });

  it('[PROP-11] [PROP-12] a view that names the key only in raw SQL is listed; after the delete it needs repair (ADR 069)', async () => {
    const { t } = await setup();
    const s = await t.schema();
    let id = '';
    await inTx(t.ctx, async (tx) => {
      id = await createView(tx, t.ctx, s, {
        pinned: true,
        name: 'Long ones',
        filter: { sql: 'estimate > 30' },
        chip_props: [],
      });
      await createView(tx, t.ctx, s, {
        pinned: true,
        name: 'Says estimate',
        filter: { sql: "title LIKE '%estimate%'" },
        chip_props: [],
      }); // the word in a string isn't a use
    });
    expect(
      (await propertyUsage(t.ctx, s, propertyByKey(s, 'estimate', { flagged: true }).id)).views.map((v) => v.name),
    ).toEqual(['Long ones']);
    await inTx(t.ctx, (tx) => deleteProperty(tx, t.ctx, s, { id: propertyByKey(s, 'estimate', { flagged: true }).id }));
    expect(viewNeedsRepair(await t.schema(), await getView(t.ctx, id))).toBe(true);
  });

  it('[PROP-16] deleting clears the values too, in one undoable step', async () => {
    const { t, a } = await setup();
    const s = await t.schema();
    const set = await inTx(t.ctx, (tx) =>
      deleteProperty(tx, t.ctx, s, { id: propertyByKey(s, 'priority', { flagged: true }).id }),
    );
    expect((await t.schema()).properties.map((p) => p.key)).not.toContain('priority');
    const values = await storedRows(t, 'task_prop', {
      property_id: s.properties.find((p) => p.key === 'priority')!.id,
    });
    expect(values.filter((r) => r.isDeleted !== 1)).toEqual([]);
    await revert(t.ctx, set);
    const back = await t.schema();
    expect((await getTask(t.ctx, back, a))!.priority).toBe(optionId(back, 'priority', 'P1'));
  });

  it('[PROP-12] views that use a deleted property are flagged for repair, not changed', async () => {
    const { t } = await setup();
    const s = await t.schema();
    let id = '';
    await inTx(t.ctx, async (tx) => {
      id = await createView(tx, t.ctx, s, { pinned: true, name: 'Urgent', filter: await parse(t, 'priority >= P2') });
    });
    const before = await getView(t.ctx, id);
    await inTx(t.ctx, (tx) => deleteProperty(tx, t.ctx, s, { id: propertyByKey(s, 'priority', { flagged: true }).id }));
    const after = await getView(t.ctx, id);
    expect(after.filter).toEqual(before.filter);
    expect(viewNeedsRepair(await t.schema(), after)).toBe(true);
    expect(viewNeedsRepair(s, before)).toBe(false);
  });
});

describe('chips', () => {
  const keys = (ps: readonly { key: string }[]) => ps.map((p) => p.key);

  it('[PROP-13] a new view uses the default chips, and a property marked later shows in it; no view is written', async () => {
    const { t } = await setup(); // priority and estimate are chips; energy and context aren't
    const id = await runOp(t, createView, { pinned: true, name: 'All', filter: { all: [] } });
    const view = await getView(t.ctx, id);
    expect(view.chips).toBe('default');
    expect(keys(viewChips(view, (await t.schema()).properties, (await t.schema()).builtinChips))).toEqual([
      'notes',
      'repeats',
      'priority',
      'estimate',
      'due_date',
      'deadline',
    ]); // ADR 190: Notes, a default chip, first; ADR 204: Repeats after it; ADR 201: Due and Deadline last
    const before = await storedRows(t, 'view');
    const energy = propertyByKey(await t.schema(), 'energy', { flagged: true });
    await runOp(t, updateProperty, { id: energy.id, edit: { showAsChip: true } });
    expect(
      keys(viewChips(await getView(t.ctx, id), (await t.schema()).properties, (await t.schema()).builtinChips)),
    ).toEqual(['notes', 'repeats', 'priority', 'energy', 'estimate', 'due_date', 'deadline']); // Settings order
    expect(await storedRows(t, 'view')).toEqual(before);
  });

  it('[PROP-14] chips chosen for a view are its own, in its order, and may be none', async () => {
    const { t } = await setup();
    const s = await t.schema();
    let a = '';
    let b = '';
    await inTx(t.ctx, async (tx) => {
      a = await createView(tx, t.ctx, s, {
        pinned: true,
        name: 'A',
        filter: { all: [] },
        chips: 'chosen',
        chip_props: ['energy', 'priority'],
      });
      b = await createView(tx, t.ctx, s, {
        pinned: true,
        name: 'B',
        filter: { all: [] },
        chips: 'chosen',
        chip_props: [],
      });
    });
    expect(keys(viewChips(await getView(t.ctx, a), s.properties, s.builtinChips))).toEqual(['energy', 'priority']);
    expect(viewChips(await getView(t.ctx, b), s.properties, s.builtinChips)).toEqual([]);
  });

  it('[PROP-14] ADR 190: a view may choose Notes among its chips: saved, read back and shown, and no problem (review F2 of 82d00c3)', async () => {
    const { t } = await setup();
    const s = await t.schema();
    let id = '';
    await inTx(t.ctx, async (tx) => {
      id = await createView(tx, t.ctx, s, {
        pinned: true,
        name: 'With notes',
        filter: { all: [] },
        chips: 'chosen',
        chip_props: ['estimate', 'notes'],
      });
    });
    const view = await getView(t.ctx, id);
    expect(view.chip_props).toEqual(['estimate', 'notes']);
    expect(viewProblems(s, view)).toEqual([]);
    expect(keys(viewChips(view, s.properties, s.builtinChips))).toEqual(['estimate', 'notes']);
  });

  it('[PROP-14] [PROP-06] a view on the default chips: its kept list needs no repair and isn’t a use, but follows a rename', async () => {
    const { t } = await setup();
    const id = await runOp(t, createView, {
      pinned: true,
      name: 'Kept',
      filter: { all: [] },
      chips: 'default',
      chip_props: ['energy', 'estimate'],
    });
    const s = await t.schema();
    expect(viewNeedsRepair(s, await getView(t.ctx, id))).toBe(false);
    expect(
      (await propertyUsage(t.ctx, s, propertyByKey(s, 'energy', { flagged: true }).id)).views.map((v) => v.id),
    ).not.toContain(id);
    await renamedKey(t, s, 'estimate', 'effort');
    expect((await getView(t.ctx, id)).chip_props).toEqual(['energy', 'effort']);
    await runOp(t, deleteProperty, { id: propertyByKey(await t.schema(), 'energy', { flagged: true }).id });
    expect(viewNeedsRepair(await t.schema(), await getView(t.ctx, id))).toBe(false);
  });

  it('[PROP-22] a key typed where a person names a property finds only valid ones: a flagged property is found only when the caller says it counts (ADR 125)', async () => {
    const t = createTestCore();
    const id = await runOp(t, createProperty, { key: 'removed_on', name: 'Removed on', type: 'text' }).then(() =>
      propertyIdOf(t, 'removed_on'),
    );
    await writtenElsewhere(t, 'property_def', id, { key: 'deleted_at' }); // a key the app now reserves, as an older device's rename leaves it
    const s = await t.schema();
    expect(() => propertyByKey(s, 'deleted_at', { flagged: false })).toThrow(/no property "deleted_at"/);
    expect(propertyByKey(s, 'deleted_at', { flagged: true }).id).toBe(id);
  });
});
