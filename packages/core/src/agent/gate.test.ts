import fc from 'fast-check';
import { filterArb } from '@cinnabar/filter/arbitraries';
import { describe, expect, it } from 'vitest';
import { SCHEMA } from '@cinnabar/storage';
import type { SqlValue } from '@cinnabar/storage/adapter';
import { dateValue } from '../date-group';
import { builtinViewId } from '../ids';
import { completeTasks } from '../operations/tasks';
import { restoreTask } from '../operations/trash';
import { storedBelow, storedCount } from '../view-counts';
import { recurrenceText } from '../recurrence';
import {
  addMockProperties,
  createTestCore,
  receivedFromNewer,
  storedAs,
  storedRows,
  writtenElsewhere,
} from '../testing';
import { inTx, type ChangeSet } from '../tx';
import { seedNewAccount } from '../views';
import { accountIsNewer, NEWER_VALUES, newerValuesIn } from './gate';

/**
 * Columns whose every stored value this version reads without loss (or nothing reads): no newer form of theirs could be
 * misread or lost by a rewrite. Each with its reason; a column added to the schema fails the guard below until decided.
 */
const READS_WITHOUT_LOSS: Readonly<Record<string, string>> = {
  'task.parent_id': 'an id: one that names nothing is an orphan, repaired',
  'task.order_key': 'any text orders, and a write replaces it with its own key',
  'task.title': 'text; a blank one reads as empty',
  'task.notes': 'text',
  'task.created_by': 'a device label, text',
  'task.updated_by': 'a device label, text',
  'task.inbox': 'a flag: SQLite booleans, and a type never changes ([DATA-23])',
  'task.someday': 'a flag, as above',
  'task.created_at': 'read as text',
  'task.purged_at': 'read only as present or not',
  'task.creation_undone': 'a flag, as above',
  'task.due_zone': 'any non-empty text reads, as its instant is what is shown ([DATA-46], [DATA-50])',
  'task.deadline_zone': 'as the due zone',
  'task.repeat_of': 'an id',
  'task.copy_of': 'an id',
  'task_prop.task_id': 'an id',
  'task_prop.property_id': 'an id',
  'task_prop.orphaned': 'nothing reads it but a done copy, which copies it as stored; replaced by design ([PROP-10])',
  'task_prop.creation_undone': 'a flag',
  'task_tag.task_id': 'an id',
  'task_tag.tag': 'read as stored',
  'task_tag.creation_undone': 'a flag',
  'task_option.task_id': 'an id',
  'task_option.property_id': 'an id',
  'task_option.creation_undone': 'a flag',
  'property_def.key': 'text; one the app reserves reads as "needs renaming" ([PROP-22])',
  'property_def.name': 'text',
  'property_def.default_value': 'nothing reads it, and its one writer stores none',
  'property_def.show_as_chip': 'a flag',
  'property_def.order_key': 'as the task’s',
  'property_def.inherited': 'a flag',
  'property_def.creation_undone': 'a flag',
  'view.name': 'text',
  'view.icon': 'text, drawn or not',
  'view.color': 'text, drawn or not',
  'view.pinned': 'a flag',
  'view.sidebar_group_id': 'an id: one that names nothing reads as no group',
  'view.order_key': 'as the task’s',
  'view.is_builtin': 'a flag',
  'view.creation_undone': 'a flag',
  'sidebar_group.name': 'text',
  'sidebar_group.order_key': 'as the task’s',
  'sidebar_group.creation_undone': 'a flag',
};

/** For each entry of `NEWER_VALUES`: stored values it refuses (a newer form, or damage), and ones it knows. */
const SAMPLES: Readonly<Record<string, { refused: readonly SqlValue[]; known: readonly SqlValue[] }>> = {
  'task.status': { refused: ['blocked', ''], known: [null, 'open', 'done'] },
  'task.kind': { refused: ['note', '', 'Reminder', 1], known: [null, 'task', 'reminder'] }, // [DATA-69]
  'task.do_date': { refused: ['soon', '2026-13-01'], known: [null, '2026-12-06'] },
  'task.due_date': { refused: ['soon'], known: [null, '2026-12-06'] },
  'task.deadline': { refused: ['soon'], known: [null, '2026-12-06'] },
  'task.repeat_date': { refused: ['soon'], known: [null, '2026-12-06'] },
  'task.do_time': { refused: ['9am', '25:00'], known: [null, '09:30'] },
  'task.due_time': { refused: ['9am'], known: [null, '09:30'] },
  'task.deadline_time': { refused: ['9am'], known: [null, '09:30'] },
  // an instant that doesn't fit its date is a known form (it reads as no time, [DATA-50])
  'task.due_at': {
    refused: ['2026-12-06 09:30', '1765000000'],
    known: [null, '2026-12-06T09:30:00.000Z', '1999-01-01T00:00:00.000Z'],
  },
  'task.deadline_at': { refused: ['tomorrow'], known: [null, '2026-12-06T09:30:00.000Z'] },
  'task.completed_at': { refused: ['yesterday'], known: [null, '2026-12-06T09:30:00.000Z'] },
  'task.deleted_at': { refused: ['yesterday'], known: [null, '2026-12-06T09:30:00.000Z'] },
  'task.recurrence': {
    refused: [
      'not json',
      JSON.stringify({ v: 2, rule: 'FREQ=DAILY', from: 'schedule', anchor: 'do' }),
      JSON.stringify({ ...JSON.parse(recurrenceText('FREQ=DAILY', 'schedule', 'do')), until: '2027-01-01' }),
    ],
    known: [null, recurrenceText('FREQ=DAILY', 'schedule', 'do')],
  },
  'task.repeat_done': { refused: [-1, 2.5, 'x'], known: [null, 0, 7] },
  'task_prop.value': {
    refused: [
      'not json',
      JSON.stringify({ rating: 4 }),
      JSON.stringify({ date: '2026-12-06', time: '09:30', zone: 'UTC', at: '2026-12-06T09:30:00.000Z', recurs: true }),
      JSON.stringify([1, 2]),
      JSON.stringify({ date: '2026-12-06', time: '09:30' }), // without its zone: not [PROP-27]'s whole form (ADR 251)
      'null', // JSON's own null is no value's form
    ],
    // a value of a property's old type is a known shape ([DATA-41]); a timed date without its instant, or in an unknown zone, too
    known: [
      null,
      '"P1"',
      '45',
      'true',
      '["a","b"]',
      '"2026-12-06"',
      JSON.stringify(dateValue('2026-12-06', '09:30', 'Europe/Stockholm')), // as its writer stores it
      JSON.stringify({ date: '2026-12-06', time: '09:30', zone: 'Mars/Base' }),
    ],
  },
  'task_option.option_id': { refused: [null, ''], known: ['o-1'] },
  'property_def.type': {
    refused: [null, 'rating'],
    known: ['text', 'number', 'select', 'multi_select', 'date', 'boolean'],
  },
  'property_def.options': {
    refused: ['not json', JSON.stringify([{ id: 'a', label: 'A', emoji: '🙂' }])],
    known: [
      null,
      '',
      '[]',
      JSON.stringify([
        { id: 'a', label: 'A', color: 'red' },
        { id: 'b', label: 'B' },
      ]),
    ],
  },
  'view.filter': {
    refused: [
      JSON.stringify({ field: 'status', op: 'eq', value: 'open', fuzzy: true }),
      JSON.stringify({ field: 'status', op: 'matches', value: 'open' }),
      JSON.stringify({ field: 'do_date', op: 'eq', value: { rel: 'next_quarter' } }),
      JSON.stringify({ field: 'do_date', op: 'within', value: { rel: { nextDays: 1.5 } } }),
    ],
    // a field that names a deleted property is a known form: the view reads as needing repair
    known: [null, JSON.stringify({ field: 'gone_property', op: 'eq', value: 'x' }), JSON.stringify({ all: [] })],
  },
  'view.sort': {
    refused: [
      JSON.stringify({ kind: 'random' }),
      JSON.stringify({ kind: 'manual', seed: 1 }),
      JSON.stringify({ kind: 'fields', fields: [{ field: 'title', dir: 'asc', nulls: 'last' }] }),
    ],
    known: [
      null,
      JSON.stringify({ kind: 'manual' }),
      JSON.stringify({ kind: 'manual', times: 'asc' }),
      JSON.stringify({ kind: 'fields', fields: [{ field: 'title', dir: 'desc' }], subtasks: false }),
    ],
  },
  'view.group_by': {
    refused: [JSON.stringify({ by: 'week' }), JSON.stringify({ by: 'field', field: 'priority', collapsed: true })],
    known: [
      null,
      'null',
      JSON.stringify({ by: 'root' }),
      JSON.stringify({ by: 'field', field: 'gone', dir: 'desc', empty: 'first' }),
    ],
  },
  'view.chip_props': { refused: [JSON.stringify([{ key: 'priority' }])], known: [null, '[]', '["priority","gone"]'] },
  'view.drop_rules': {
    refused: [
      JSON.stringify([{ field: 'status', action: 'toggle' }]),
      JSON.stringify([{ field: 'tags', action: 'add', value: 'home', only_if: 'empty' }]),
      JSON.stringify([{ field: 'do_date', action: 'set', value: { rel: 'next_quarter' } }]),
    ],
    known: [
      null,
      '[]',
      JSON.stringify([
        { field: 'gone', action: 'set', value: 'x' },
        { field: 'do_date', action: 'set', value: { rel: 'today' } },
        { field: 'tags', action: 'clear' },
      ]),
    ],
  },
  'view.layout_opts': {
    refused: [
      JSON.stringify({ density: 'compact' }),
      JSON.stringify({ count: 'only_open' }),
      JSON.stringify({ below: 'bar' }), // [VIEW-22] a choice of what a parent shows this version doesn't know
    ],
    known: [
      null,
      '{}',
      ...(['off', 'excluding', 'including'] as const).map((c) => JSON.stringify({ count: storedCount(c) })), // as its writer stores it
      ...(['open', 'progress'] as const).map((c) => JSON.stringify({ count: true, below: storedBelow(c) })), // [VIEW-22]
      JSON.stringify({ completed_children: 'hide', column_prop: 'status', date_field: 'do_date' }), // keys older builds wrote
    ],
  },
  'view.layout': { refused: ['grid'], known: [null, 'list', 'board', 'calendar'] },
  'view.hierarchy_mode': { refused: ['tree'], known: [null, 'context', 'flat'] },
  'view.chips': { refused: ['all'], known: [null, 'default', 'chosen'] },
};

const synced = Object.entries(SCHEMA)
  .filter(([table]) => table !== 'setting')
  .flatMap(([table, columns]) => Object.keys(columns).map((c) => `${table}.${c}`));

describe('the version gate (ADR 250 decision 11)', () => {
  it('(a) an account holding nothing newer is not newer; one a newer device’s change reached is, naming it', async () => {
    const t = createTestCore();
    expect(await accountIsNewer(t.ctx)).toEqual([]);
    receivedFromNewer(t, { table: 'task', id: await t.task({ title: 'Plan trip' }), column: 'flavour', value: 'mint' });
    expect(await accountIsNewer(t.ctx)).toEqual(['task.flavour']);
  });

  it('(b) every synced column is decided: gated by its owner’s strict reading, or read without loss, never both', () => {
    const gated = Object.keys(NEWER_VALUES);
    const lossless = Object.keys(READS_WITHOUT_LOSS);
    expect([...gated, ...lossless].sort()).toEqual([...synced].sort());
    expect(gated.filter((c) => lossless.includes(c))).toEqual([]);
  });

  it.each(Object.keys(NEWER_VALUES))(
    '(b) %s: a newer or damaged form is unreadable, every known one reads',
    (column) => {
      const samples = SAMPLES[column];
      expect(samples, `samples for ${column}`).toBeDefined();
      for (const v of samples!.refused) expect(NEWER_VALUES[column]!(v), String(v)).toBe(true);
      for (const v of samples!.known) expect(NEWER_VALUES[column]!(v), String(v)).toBe(false);
    },
  );

  it('(b) every filter the language makes reads as known', () => {
    fc.assert(fc.property(filterArb, (f) => !NEWER_VALUES['view.filter']!(JSON.stringify(f))));
  });

  it('(b) a step touching a row with a value it can’t read is named, even where the step writes that column', async () => {
    const t = createTestCore();
    const blocked = await storedAs(t, { status: 'blocked' });
    const plain = await t.task({ title: 'Call Sam' });
    const s = await t.schema();
    const set = await inTx(t.ctx, async (tx) => void (await completeTasks(tx, t.ctx, s, { ids: [blocked, plain] })));
    expect(await newerValuesIn(t.ctx, set)).toEqual([{ table: 'task', id: blocked, column: 'status' }]);
  });

  it('(b) a step touching only rows it reads is let through; a row it creates is checked only where storage holds it', async () => {
    const t = createTestCore();
    const plain = await t.task({ title: 'Call Sam' });
    const s = await t.schema();
    const set = await inTx(t.ctx, async (tx) => void (await completeTasks(tx, t.ctx, s, { ids: [plain] })));
    expect(await newerValuesIn(t.ctx, set)).toEqual([]);
    const trashed = await storedAs(t, { status: 'blocked', isDeleted: 1, deleted_at: '2026-12-01T00:00:00.000Z' });
    const restored = await inTx(t.ctx, (tx) => restoreTask(tx, t.ctx, { id: trashed }));
    expect(await newerValuesIn(t.ctx, restored)).toEqual([{ table: 'task', id: trashed, column: 'status' }]);
    // insurance, no flow today: a row a step remembers as new though storage holds it (a read ahead that kept live rows
    // alone) is read from storage
    const rememberedNew: ChangeSet = {
      forward: [],
      completions: [],
      rows: [{ table: 'task', id: trashed, created: true, after: { isDeleted: 0 }, original: {} }],
    };
    expect(await newerValuesIn(t.ctx, rememberedNew)).toEqual([{ table: 'task', id: trashed, column: 'status' }]);
  });

  it('(b) an account as this version writes it gives nothing to name, whatever a step touches', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    await addMockProperties(t);
    const priority = (await t.schema()).properties.find((p) => p.key === 'priority')!;
    const repeat = recurrenceText('FREQ=DAILY', 'schedule', 'do');
    await storedAs(t, { do_date: '2026-12-06', recurrence: repeat, repeat_done: 0 }); // the writer's forms ([DATA-51])
    const dated = await t.task({ title: 'Review' });
    const date = { id: t.storage.createId() };
    await writtenElsewhere(t, 'property_def', date.id, {
      key: 'review',
      name: 'Review',
      type: 'date',
      order_key: 'a9',
    });
    const timed = JSON.stringify(dateValue('2026-12-06', '09:30', 'Europe/Stockholm')); // [PROP-27], as its writer stores it
    await writtenElsewhere(t, 'task_prop', t.storage.createId(), {
      task_id: dated,
      property_id: date.id,
      value: timed,
      isDeleted: 0,
    });
    await writtenElsewhere(t, 'view', builtinViewId(t.ctx, 'all'), {
      sort: JSON.stringify({ kind: 'fields', fields: [{ field: 'title', dir: 'asc' }], subtasks: false }),
      group_by: JSON.stringify({ by: 'field', field: 'do_date', dir: 'desc', empty: 'last' }),
      drop_rules: JSON.stringify([
        { field: 'do_date', action: 'set', value: { rel: 'today' } },
        { field: 'tags', action: 'clear' },
      ]),
    }); // a sorted, grouped view with drop rules, in the forms the editor's save writes
    await t.task({ title: 'Plan trip', tags: ['home'], props: { priority: priority.options[0]!.id, estimate: 45 } });
    const tables = ['task', 'task_prop', 'task_tag', 'task_option', 'property_def', 'view', 'sidebar_group'] as const;
    const touched = await Promise.all(
      tables.map(async (table) =>
        (await storedRows(t, table)).map((row) => ({
          table,
          id: String(row.id),
          created: false,
          after: {},
          original: row,
        })),
      ),
    );
    expect(await newerValuesIn(t.ctx, { forward: [], completions: [], rows: touched.flat() })).toEqual([]);
  });

  it('(b) a value of a property whose type is newer is named through its property, though the value is cleared', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    const property = t.storage.createId();
    await writtenElsewhere(t, 'property_def', property, {
      key: 'stars',
      name: 'Stars',
      type: 'rating',
      order_key: 'a0',
    });
    const task = await t.task({ title: 'Plan trip' });
    const value = t.storage.createId();
    await writtenElsewhere(t, 'task_prop', value, { task_id: task, property_id: property, value: '4', isDeleted: 0 });
    const [stored] = await storedRows(t, 'task_prop', { id: value });
    const clearing: ChangeSet = {
      forward: [],
      completions: [],
      rows: [{ table: 'task_prop', id: value, created: false, after: { value: null }, original: stored! }],
    };
    expect(await newerValuesIn(t.ctx, clearing)).toEqual([{ table: 'property_def', id: property, column: 'type' }]);
  });
});
