import { propertyByKey } from './query';
import { fixtureOptionId } from '@cinnabar/filter/testing';
import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import type { QuickValues } from './quick-entry';
import { changedOwnValues, ownValues } from './own-values';
import { updateProperty } from './operations/properties';
import { changeOption } from './operations/task-lists';
import { editTaskInRow } from './operations/tasks';
import { createView } from './operations/views';
import { getView } from './views';
import { previewRowEdit, type RowEdit } from './row-edit';
import { inTx } from './tx';
import {
  addMockProperties,
  createdInView,
  optionId,
  PROPERTY_ON_STORAGE_MS,
  readTask,
  testCore,
  type TestCore,
} from './testing';
import { asChanged } from './changed';

describe('previewRowEdit', () => {
  const own: QuickValues = {
    tags: ['calls', 'home'],
    do_date: '2026-10-02',
    deadline: '2026-10-06',
    someday: true,
    props: { priority: fixtureOptionId('P1'), context: [fixtureOptionId('Laptop')], urgent: false },
  };

  it('[CMD-44] [DATA-46] a time typed with its date is the time; a date retyped alone keeps the own time (Q-N); a cleared date has none', () => {
    const timed = { tags: [], props: {}, due_date: '2026-10-01', due_time: '09:00' };
    const preview = (edit: Parameters<typeof previewRowEdit>[1]) =>
      previewRowEdit({ own: timed, inherited: {} }, edit, []).values;
    expect(preview({ values: { tags: [], props: {}, due_date: '2026-10-02', due_time: '17:00' } })).toMatchObject({
      due_date: '2026-10-02',
      due_time: '17:00',
    });
    expect(preview({ values: { tags: [], props: {}, due_date: '2026-10-05' } })).toMatchObject({
      due_date: '2026-10-05',
      due_time: '09:00',
    });
    expect(preview({ values: { tags: [], props: {} } })).toMatchObject({ due_date: '2026-10-01', due_time: '09:00' }); // untouched
    const cleared = preview({ clear: { tags: [], fields: ['due_date'] } });
    expect([cleared.due_date, cleared.due_time]).toEqual([undefined, undefined]);
    // What it previews is what the save writes: a typed time, never one kept.
    expect(changedOwnValues(timed, preview({ values: { tags: [], props: {}, due_date: '2026-10-05' } })).dates).toEqual(
      { due_date: '2026-10-05' },
    );
    expect(
      changedOwnValues(timed, preview({ values: { tags: [], props: {}, due_date: '2026-10-02', due_time: '17:00' } }))
        .dates,
    ).toEqual({ due_date: '2026-10-02', due_time: '17:00' });
  });

  it('[UI-98] [CMD-44] it names the dates whose time is the own one kept, not one typed (the zone the row shows follows it, R-391)', () => {
    const timed = { tags: [], props: {}, due_date: '2026-10-01', due_time: '09:00', deadline: '2026-10-03' };
    const kept = (edit: Parameters<typeof previewRowEdit>[1]) => [
      ...previewRowEdit({ own: timed, inherited: {} }, edit, []).ownTimes,
    ];
    expect(kept({ values: { tags: [], props: {} } })).toEqual(['due_date']); // untouched; the deadline has no time
    expect(kept({ values: { tags: [], props: {}, due_date: '2026-10-05' } })).toEqual(['due_date']); // a date alone keeps it (Q-N)
    expect(kept({ values: { tags: [], props: {}, due_date: '2026-10-02', due_time: '17:00' } })).toEqual([]); // typed
    expect(kept({ clear: { tags: [], fields: ['due_date'] } })).toEqual([]); // cleared
  });

  it('[CMD-44] [DATA-64] a typed value replaces its field; tags and multi-select options add up; a do date typed alone takes Someday away', () => {
    const preview = previewRowEdit(
      { own, inherited: {} },
      { values: { tags: ['work'], do_date: '2026-10-01', props: { context: [fixtureOptionId('Phone')] } } },
      [],
    );
    expect(preview.values).toEqual({
      tags: ['calls', 'home', 'work'],
      do_date: '2026-10-01',
      deadline: '2026-10-06',
      someday: false,
      props: {
        priority: fixtureOptionId('P1'),
        context: [fixtureOptionId('Laptop'), fixtureOptionId('Phone')],
        urgent: false,
      },
    });
    expect([...preview.replaced]).toEqual(['do_date']);
  });

  it('[UI-70] a removed tint’s field goes, and a value typed for it then stands alone', () => {
    const preview = previewRowEdit(
      { own, inherited: {} },
      {
        values: { tags: [], props: { context: [fixtureOptionId('Phone')], priority: fixtureOptionId('P2') } },
        clear: { tags: ['calls'], fields: ['deadline', 'someday', 'context'] },
      },
      [],
    );
    expect(preview.values).toEqual({
      tags: ['home'],
      do_date: '2026-10-02',
      props: { priority: fixtureOptionId('P2'), context: [fixtureOptionId('Phone')], urgent: false },
    });
    expect([...preview.replaced]).toEqual(['priority']); // a field that was removed isn't replaced
  });

  it('[CMD-44] a typed field the task doesn’t have replaces nothing', () => {
    expect([
      ...previewRowEdit(
        { own: { tags: [], props: {} }, inherited: {} },
        { values: { tags: [], due_date: '2026-10-09', someday: true, props: { priority: fixtureOptionId('P1') } } },
        [],
      ).replaced,
    ]).toEqual([]);
  });
});

describe('editTaskInRow', () => {
  let t: TestCore;
  let opt: (key: string, label: string) => string;
  beforeAll(async () => {
    t = await testCore();
    await addMockProperties(t);
    const schema = await t.schema();
    opt = (key, label) => optionId(schema, key, label);
  });

  // Sets compare as sets: the order of tags and options isn't part of the rule.
  const sorted = (v: QuickValues) => ({
    ...v,
    tags: [...v.tags].sort(),
    props: Object.fromEntries(
      Object.entries(v.props).map(([k, x]) => [k, Array.isArray(x) ? [...(x as string[])].sort() : x]),
    ),
  });

  it('[CMD-44] a removed Someday or Inbox inherits again, also when the task’s own value was off', async () => {
    const schema = await t.schema();
    const id = await t.task({
      title: 'Pack',
      someday: false,
      inbox: true,
      due_date: '2026-10-05',
      tags: ['home'],
      props: { context: [opt('context', 'Laptop')] },
    });
    await inTx(t.ctx, (tx) =>
      editTaskInRow(tx, t.ctx, schema, {
        id,
        edit: asChanged({
          title: 'Pack bags',
          values: { tags: ['travel'], props: { context: [opt('context', 'Phone')] } },
          clear: { fields: ['someday', 'inbox', 'due_date'] },
        }),
      }),
    );
    expect(await readTask(t, id)).toMatchObject({
      title: 'Pack bags',
      someday__own: null,
      inbox__own: null,
      due_date__own: null,
      tags: ['home', 'travel'],
      context: [opt('context', 'Laptop'), opt('context', 'Phone')],
    });
  });

  it(
    '[CMD-44] [UI-70] what the row shows Enter will save is what Enter saves',
    async () => {
      const date = fc.option(fc.constantFrom('2026-10-01', '2026-10-02', '2026-10-09'), { nil: undefined });
      const flag = fc.option(fc.boolean(), { nil: undefined }); // own on or off; typed only as on
      const values = fc.record({
        builtins: fc.record({ do_date: date, due_date: date, deadline: date, inbox: flag, someday: flag }),
        tags: fc.subarray(['calls', 'home', 'work']),
        props: fc.record({
          priority: fc.option(fc.constantFrom('P1', 'P2'), { nil: undefined }),
          estimate: fc.option(fc.constantFrom(15, 60), { nil: undefined }),
          context: fc.option(fc.subarray(['Laptop', 'Phone', 'Errand'], { minLength: 1 }), { nil: undefined }),
          waiting_on: fc.option(fc.constantFrom('Ana', 'Bo'), { nil: undefined }),
          urgent: fc.option(fc.boolean(), { nil: undefined }),
        }),
      });
      type Values = typeof values extends fc.Arbitrary<infer V> ? V : never;
      const defined = <T extends object>(o: T) =>
        Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined));
      const stored = ({ props: p }: Values) =>
        defined({
          ...p,
          priority: p.priority && opt('priority', p.priority),
          context: p.context?.map((c) => opt('context', c)),
        });
      const fields = [
        'do_date',
        'due_date',
        'deadline',
        'inbox',
        'someday',
        'priority',
        'estimate',
        'context',
        'waiting_on',
        'urgent',
      ];
      const edit = fc.record({
        typed: values,
        clearTags: fc.subarray(['calls', 'home', 'work']),
        clearFields: fc.subarray(fields),
      });

      await fc.assert(
        fc.asyncProperty(values, edit, async (start, e) => {
          const schema = await t.schema();
          const id = await t.task({
            title: 'Plan trip',
            ...defined(start.builtins),
            tags: start.tags,
            props: stored(start),
          });
          const own = ownValues(await readTask(t, id), schema);
          // The row shows tints only for what the task has, so only those can be removed.
          const has = (f: string) => f in own.props || own[f as keyof QuickValues] !== undefined;
          const rowEdit: RowEdit = {
            title: 'Plan the trip',
            values: {
              ...defined({
                ...e.typed.builtins,
                inbox: e.typed.builtins.inbox || undefined,
                someday: e.typed.builtins.someday || undefined,
              }),
              tags: e.typed.tags,
              props: stored(e.typed),
            },
            clear: { tags: e.clearTags.filter((x) => own.tags.includes(x)), fields: e.clearFields.filter(has) },
          };
          const shown = previewRowEdit({ own, inherited: {} }, rowEdit, schema.properties).values;
          await inTx(t.ctx, (tx) => editTaskInRow(tx, t.ctx, schema, { id, edit: asChanged(rowEdit) }));
          expect(sorted(ownValues(await readTask(t, id), schema))).toEqual(sorted(shown));
        }),
        { numRuns: 100 },
      );
    },
    PROPERTY_ON_STORAGE_MS,
  );
});

describe('adding an option to an inherited multi-select ([CMD-44], [DATA-31], ADR 084)', () => {
  it('[CMD-44] a typed option adds to the inherited ones the task shows, never replacing them', () => {
    const preview = previewRowEdit(
      { own: { tags: [], props: {} }, inherited: { context: [fixtureOptionId('Laptop')] } },
      { values: { tags: [], props: { context: [fixtureOptionId('Phone')] } } },
      [],
    );
    expect(preview.values.props.context).toEqual([fixtureOptionId('Laptop'), fixtureOptionId('Phone')]);
  });

  it('[DATA-31] the row edit, a new subtask’s add rule and the picker all give inherited + new', async () => {
    const t = await testCore();
    await addMockProperties(t);
    let s = await t.schema();
    const context = s.properties.find((p) => p.key === 'context')!;
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: context.id, edit: { inherited: true } }));
    s = await t.schema();
    const [laptop, phone, errand] = ['Laptop', 'Phone', 'Errand'].map((l) => optionId(s, 'context', l)) as [
      string,
      string,
      string,
    ];
    const parent = await t.task({ title: 'Trip', props: { context: [laptop] } });
    const shown = async (id: string) => (await readTask(t, id)).context;

    const edited = await t.task({ title: 'Pack', parentId: parent });
    await inTx(t.ctx, (tx) =>
      editTaskInRow(tx, t.ctx, s, {
        id: edited,
        edit: asChanged({ title: 'Pack', values: { tags: [], props: { context: [phone] } } }),
      }),
    );
    expect(await shown(edited)).toEqual([laptop, phone]);

    let view = '';
    await inTx(
      t.ctx,
      async (tx) =>
        void (view = await createView(tx, t.ctx, s, {
          pinned: true,
          name: 'Calls',
          filter: { all: [] },
          drop_rules: [{ field: 'context', action: 'add', value: errand }],
        })),
    );
    const made = (await createdInView(t, await getView(t.ctx, view), { title: 'Call the hotel', parentId: parent })).id;
    expect(await shown(made)).toEqual([laptop, errand]);

    const picked = await t.task({ title: 'Book', parentId: parent });
    await inTx(t.ctx, (tx) =>
      changeOption(tx, t.ctx, s, {
        ids: [picked],
        id: propertyByKey(s, 'context', { flagged: false }).id,
        add: [phone],
      }),
    );
    expect(await shown(picked)).toEqual([laptop, phone]);
  });
});
