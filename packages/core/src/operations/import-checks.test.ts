import { describe, expect, it } from 'vitest';
import type { Row, TableName } from '@cinnabar/storage/adapter';
import { exportData, type ExportFile } from '../export';
import { formulaIdOf, ROW_FORMULAS, settingId } from '../ids';
import { inTx } from '../tx';
import {
  createTestCore,
  optionId,
  liveTasks,
  MANY_WRITES_MS,
  readTask,
  storedRows,
  writtenElsewhere,
  runOp,
} from '../testing';
import { importData } from './import';
import { changePropertyType, createProperty } from './properties';
import { setInherited, setWeekStart } from './settings';
import { createSidebarGroup, createView } from './views';
import { importProblems, refusalText, treeTask } from './import-checks';
import { MAX_DEPTH, TOO_DEEP } from '../tree';
import { recurrenceText } from '../recurrence';

// [EXP-09] An import goes through core's checks; a file with any problem is refused whole (ADR 088 decision 2).

/** An export with a task (tagged, with a number value), a property, a view, a group and the week start. */
async function file(): Promise<ExportFile> {
  const t = createTestCore();
  await runOp(t, createProperty, { key: 'est', name: 'Est', type: 'number' });
  await t.task({ title: 'Plan trip', tags: ['work'], props: { est: 5 } });
  await runOp(t, createView, { pinned: true, name: 'Work', filter: { all: [] } });
  await inTx(t.ctx, async (tx) => void (await createSidebarGroup(tx, t.ctx, { name: 'Projects' })));
  await writtenElsewhere(t, 'setting', settingId(t.ctx, 'week_start'), { key: 'week_start', value: '1', isDeleted: 0 });
  return exportData(t.ctx);
}

/** `n` task rows down one chain below `top`, like it: "Level 1" with one task above it, … "Level n". */
const chainBelow = (top: Row, n: number): Row[] =>
  Array.from({ length: n }, (_, i) => ({
    ...top,
    id: `level-${i + 1}`,
    parent_id: i === 0 ? String(top.id) : `level-${i}`,
    title: `Level ${i + 1}`,
  }));

const first = (f: ExportFile, table: keyof ExportFile['tables']) => (f.tables[table] as Row[])[0]!;
/** A row as the app would write it: under the id its formula gives it (R-248). */
const onFormula = (table: TableName, row: Row): Row => ({
  ...row,
  id: formulaIdOf(createTestCore().ctx, table, row) ?? null,
});
const importing = async (f: ExportFile) => {
  const t = createTestCore();
  const result = inTx(
    t.ctx,
    async (tx) => void (await importData(tx, t.ctx, { text: JSON.stringify(f), mode: 'empty' })),
  );
  return { t, result };
};

describe('an import goes through core’s checks ([EXP-09])', () => {
  const CASES: [string, (f: ExportFile) => void, string][] = [
    ['[DATA-05] an empty title', (f) => void (first(f, 'task').title = ''), 'Task “”: A task needs a title.'],
    [
      'a status that isn’t one',
      (f) => void (first(f, 'task').status = 'bogus'),
      'Task “Plan trip”: Status must be open or done.',
    ],
    [
      'a date that isn’t one',
      (f) => void (first(f, 'task').do_date = 'tomorrow'),
      'Task “Plan trip”: The do date needs a date (YYYY-MM-DD).',
    ],
    [
      '[DATA-38] a two-word tag',
      (f) => void (first(f, 'task_tag').tag = 'deep work'),
      'Tag “deep work” on “Plan trip”: A tag can’t contain a space.',
    ],
    [
      '[DATA-08] a tag not stored lowercase',
      (f) => void (first(f, 'task_tag').tag = 'Work'),
      'Tag “Work” on “Plan trip”: A tag is stored lowercase, without “#” (“work”).',
    ],
    [
      '[DATA-12] a value of the wrong type',
      (f) => void (first(f, 'task_prop').value = JSON.stringify('abc')),
      'A value on “Plan trip”: Est needs a number.',
    ],
    [
      'a value that isn’t JSON',
      (f) => void (first(f, 'task_prop').value = 'abc'),
      'A value on “Plan trip”: Its value isn’t readable.',
    ],
    [
      '[DATA-27] a week start out of range',
      (f) => void ((f.tables.setting as Row[]).find((r) => r.key === 'week_start')!.value = '9'),
      'Setting “week_start”: Week start is a day from 1 (Monday) to 7 (Sunday).',
    ],
    [
      'a property with no name',
      (f) => void (first(f, 'property_def').name = ''),
      'Property “”: A property needs a name.',
    ],
    [
      'a property of no known type',
      (f) => void (first(f, 'property_def').type = 'banana'),
      'Property “Est”: “banana” isn’t a property type.',
    ],
    [
      '[VIEW-19] a view with no name',
      (f) => void ((f.tables.view as Row[]).find((r) => r.name === 'Work')!.name = ''),
      'View “”: A view needs a name.',
    ],
    [
      'a view whose filter isn’t JSON',
      (f) => void ((f.tables.view as Row[]).find((r) => r.name === 'Work')!.filter = '{'),
      'View “Work”: Its filter isn’t readable.',
    ],
    [
      'a view whose filter is JSON but no filter (B-04)',
      (f) => void ((f.tables.view as Row[]).find((r) => r.name === 'Work')!.filter = 'null'),
      'View “Work”: Its filter isn’t readable.',
    ],
    [
      'a property whose options aren’t a list of options (B-04)',
      (f) => void (first(f, 'property_def').options = '"low, high"'),
      'Property “Est”: Its options aren’t readable.',
    ],
    [
      '[DATA-44] a sidebar group with no name',
      (f) => void (first(f, 'sidebar_group').name = ' '),
      'Sidebar group “”: A group needs a name.',
    ],
    [
      '[DATA-10] a do time that isn’t one',
      (f) => void (first(f, 'task').do_time = '25:00'),
      'Task “Plan trip”: The do time needs a time (HH:MM).',
    ],
    [
      '[EXP-11] a due time that isn’t one',
      (f) => void Object.assign(first(f, 'task'), { due_date: '2026-11-09', due_time: '5pm', due_zone: 'UTC' }),
      'Task “Plan trip”: The due time needs a time (HH:MM).',
    ],
    [
      '[EXP-11] a deadline time that isn’t one',
      (f) =>
        void Object.assign(first(f, 'task'), { deadline: '2026-11-09', deadline_time: '25:00', deadline_zone: 'UTC' }),
      'Task “Plan trip”: The deadline time needs a time (HH:MM).',
    ],
    [
      '[EXP-11] [DATA-51] a repeat that can’t be read',
      (f) => void Object.assign(first(f, 'task'), { recurrence: recurrenceText('FREQ=HOURLY', 'schedule', 'do') }),
      'Task “Plan trip”: Its repeat can’t be read.',
    ],
    [
      '[EXP-11] [DATA-51] a count of repeats that isn’t a whole number',
      (f) => void Object.assign(first(f, 'task'), { recurrence: null, repeat_done: -1 }),
      'Task “Plan trip”: Its count of repeats isn’t a whole number of 0 or more.',
    ],
    [
      '[EXP-11] a do time without its date',
      (f) => void Object.assign(first(f, 'task'), { do_date: null, do_time: '09:30' }),
      'Task “Plan trip”: The do time needs its date.',
    ],
    [
      '[EXP-11] a deadline time without its date',
      (f) => void Object.assign(first(f, 'task'), { deadline: null, deadline_time: '17:00', deadline_zone: 'UTC' }),
      'Task “Plan trip”: The deadline time needs its date.',
    ],
    [
      '[EXP-11] a due time with no zone',
      (f) => void Object.assign(first(f, 'task'), { due_date: '2026-11-09', due_time: '17:00', due_zone: null }),
      'Task “Plan trip”: The due time needs its zone.',
    ],
    [
      '[EXP-11] a due time in a zone the app doesn’t know',
      (f) =>
        void Object.assign(first(f, 'task'), { due_date: '2026-11-09', due_time: '17:00', due_zone: 'Mars/Olympus' }),
      'Task “Plan trip”: The due time’s zone “Mars/Olympus” isn’t one this app knows.',
    ],
    [
      '[DATA-31] an inherited field that isn’t yes or no',
      (f) =>
        void (f.tables.setting as Row[]).push(
          onFormula('setting', { key: 'inherited:do_date', value: JSON.stringify('often'), isDeleted: 0 }),
        ),
      'Setting “inherited:do_date”: Whether do_date is inherited is yes or no.',
    ],
    [
      '[DATA-40] an option row that names no option',
      (f) =>
        void (f.tables.task_option as Row[]).push(
          onFormula('task_option', {
            task_id: String(first(f, 'task').id),
            property_id: 'p',
            option_id: null,
            isDeleted: 0,
          }),
        ),
      'An option on “Plan trip”: It names no option.',
    ],
    [
      'a property whose options aren’t readable',
      (f) => void (first(f, 'property_def').options = '[{'),
      'Property “Est”: Its options aren’t readable.',
    ],
    [
      '[DATA-12] an option of a colour this version doesn’t draw',
      (f) => void (first(f, 'property_def').options = JSON.stringify([{ id: 'o-1', label: 'Calm', color: 'teal' }])),
      "Property “Est”: An option's color must be one of red, star, acc, ok, mute; “Calm” has “teal”.",
    ],
    [
      '[TREE-05] a task’s order key the library can’t read',
      (f) => void (first(f, 'task').order_key = 'a'),
      'Task “Plan trip”: Its order key “a” can’t be read.',
    ],
    [
      '[TREE-05] a view’s order key the library can’t read',
      (f) => void ((f.tables.view as Row[]).find((r) => r.name === 'Work')!.order_key = '!x'),
      'View “Work”: Its order key “!x” can’t be read.',
    ],
    [
      '[TREE-05] a sidebar group’s order key the library can’t read',
      (f) => void (first(f, 'sidebar_group').order_key = ''),
      'Sidebar group “Projects”: Its order key “” can’t be read.',
    ],
    [
      '[TREE-05] a property’s order key the library can’t read',
      (f) => void (first(f, 'property_def').order_key = 'a00'),
      'Property “Est”: Its order key “a00” can’t be read.',
    ],
    [
      'a task listed twice (ADR 157)',
      (f) => void (f.tables.task as Row[]).push({ ...first(f, 'task'), title: 'Plan the trip' }),
      'Task “Plan the trip”: It is listed twice in the file.',
    ],
    [
      'a tag row listed twice, one deleted (ADR 157)',
      (f) => void (f.tables.task_tag as Row[]).push({ ...first(f, 'task_tag'), isDeleted: 1 }),
      'A row of task_tag (',
    ],
    [
      '[VIEW-07] a view that isn’t a list',
      (f) => void ((f.tables.view as Row[]).find((r) => r.name === 'Work')!.layout = 'board'),
      'View “Work”: A view is shown as a list; this one names another layout.',
    ],
    [
      'a value under an id this app doesn’t give it (R-248)',
      (f) => void (first(f, 'task_prop').id = 'another-value'),
      'Task “Plan trip”: its value of “Est” isn’t under the id this app gives it.',
    ],
    [
      'a tag under an id this app doesn’t give it (R-248)',
      (f) => void (first(f, 'task_tag').id = 'another-tag'),
      'Task “Plan trip”: the tag #work isn’t under the id this app gives it.',
    ],
    [
      'an option under an id this app doesn’t give it (R-248)',
      (f) =>
        void (f.tables.task_option as Row[]).push({
          id: 'o1',
          task_id: String(first(f, 'task').id),
          property_id: 'p',
          option_id: 'x',
          isDeleted: 0,
        }),
      'Task “Plan trip”: the option “x” of “a property” isn’t under the id this app gives it.',
    ],
    [
      'a setting under an id this app doesn’t give it (R-248)',
      (f) => void ((f.tables.setting as Row[]).find((r) => r.key === 'week_start')!.id = 'another-setting'),
      'Setting “week_start” isn’t under the id this app gives it.',
    ],
    [
      'a value listed twice for one task (R-248: under its id, once)',
      (f) => void (f.tables.task_prop as Row[]).push({ ...first(f, 'task_prop'), value: '6' }),
      'A row of task_prop (',
    ],
    [
      '[TREE-01] a task more than MAX_DEPTH tasks down (Q80)',
      (f) => void (f.tables.task as Row[]).push(...chainBelow(first(f, 'task'), MAX_DEPTH + 1)),
      `Task “Level ${MAX_DEPTH + 1}”: ${TOO_DEEP}`,
    ],
  ];
  for (const [name, edit, problem] of CASES) {
    it(`[EXP-09] refuses ${name}, naming it, and imports nothing`, async () => {
      const f = await file();
      edit(f);
      const { t, result } = await importing(f);
      await expect(result).rejects.toThrow(problem);
      expect(await liveTasks(t)).toEqual([]);
      expect(await storedRows(t, 'property_def')).toEqual([]);
    });
  }

  it('[EXP-09] R-248: every table kept one row per key by an id formula has its rows checked against it', async () => {
    for (const table of Object.keys(ROW_FORMULAS) as TableName[]) {
      const f = await file();
      const task = String(first(f, 'task').id);
      const rows = (f.tables[table] ??= []) as Row[];
      if (table === 'task')
        rows.push({
          ...first(f, 'task'),
          id: 'not-its-id',
          status: 'done',
          repeat_of: task,
          repeat_date: '2026-09-20',
        }); // [DATA-57] only a done copy has one
      else {
        if (!rows.some((r) => r.isDeleted !== 1))
          rows.push(onFormula(table, { task_id: task, property_id: 'p', option_id: 'x', isDeleted: 0 }));
        rows.find((r) => r.isDeleted !== 1)!.id = 'not-its-id';
      }
      const { result } = await importing(f);
      await expect(result, table).rejects.toThrow('isn’t under the id this app gives it.');
    }
  });

  it('[EXP-09] [DATA-57] [DATA-56] a done copy is kept one per series and date: one under another id is refused, naming it; a subtask’s copy by its series, date and subtask; a task that isn’t a copy has no formula', async () => {
    const f = await file();
    const series = first(f, 'task');
    const copy = { ...series, status: 'done', repeat_of: String(series.id), repeat_date: '2026-09-20' };
    const tasks = f.tables.task as Row[];
    tasks.push({ ...copy, id: 'not-its-id' });
    await expect((await importing(f)).result).rejects.toThrow(
      `The done copy “${String(series.title)}” of 2026-09-20 isn’t under the id this app gives it.`,
    );
    tasks.pop();
    tasks.push(onFormula('task', copy));
    const subCopy = { ...copy, copy_of: 'a-subtask', parent_id: String(tasks.at(-1)!.id) }; // [DATA-56] a subtask's copy: its own formula
    tasks.push({ ...subCopy, id: 'not-its-id' });
    await expect((await importing(f)).result).rejects.toThrow('isn’t under the id this app gives it.');
    tasks.pop();
    tasks.push(onFormula('task', subCopy));
    await (
      await importing(f)
    ).result;
  });

  it('[EXP-09] [EXP-05] R-248: in a merge, a row for a key the account holds is that row, updated by id; a deleted row under another id is no problem', async () => {
    const f = await file();
    const task = String(first(f, 'task').id);
    (f.tables.task_prop as Row[]).push({ ...first(f, 'task_prop'), id: 'old-value', isDeleted: 1 }); // deleted rows aren't checked: no write addresses them
    const { t, result } = await importing(f);
    await result;
    const later = '2099-01-01T00:00:00.000Z'; // newer than the stored row, so the merge writes it
    const merge = (tables: ExportFile['tables']) =>
      inTx(
        t.ctx,
        async (tx) => void (await importData(tx, t.ctx, { text: JSON.stringify({ ...f, tables }), mode: 'merge' })),
      );
    await merge({ task_tag: [{ ...first(f, 'task_tag'), tag: 'work', createdAt: later, updatedAt: later }] });
    await merge({ task_tag: [onFormula('task_tag', { task_id: task, tag: 'home', isDeleted: 0 })] });
    expect((await liveTasks(t)).flatMap((r) => r.tags).sort()).toEqual(['home', 'work']);
    await expect(merge({ task_tag: [{ ...first(f, 'task_tag'), id: 'another-tag' }] })).rejects.toThrow(
      'Task “Plan trip”: the tag #work isn’t under the id this app gives it.',
    );
    expect((await storedRows(t, 'task_tag')).filter((r) => r.isDeleted !== 1)).toHaveLength(2); // one row each, as the app writes
  });

  it('[TREE-01] [EXP-05] a merge is checked over the tree it would leave: a file task under a stored chain at the limit is refused (R-217)', async () => {
    const f = await file();
    (f.tables.task as Row[]).push(...chainBelow(first(f, 'task'), MAX_DEPTH)); // "Level MAX_DEPTH" has MAX_DEPTH tasks above it: allowed
    const { t, result } = await importing(f);
    await result;
    const below = { ...first(f, 'task'), id: 'one-too-deep', parent_id: `level-${MAX_DEPTH}`, title: 'One too deep' };
    const merge = inTx(
      t.ctx,
      async (tx) =>
        void (await importData(tx, t.ctx, {
          text: JSON.stringify({ ...f, tables: { task: [below] } }),
          mode: 'merge',
        })),
    );
    await expect(merge).rejects.toThrow(`Task “One too deep”: ${TOO_DEEP}`);
    expect((await liveTasks(t)).some((r) => r.id === 'one-too-deep')).toBe(false);
  });

  it(
    "[TREE-01] [EXP-05] a stored chain sync left deeper than the limit doesn't refuse a merge that doesn't deepen it (review F4 of 08ee85d)",
    async () => {
      const t = createTestCore();
      const chain: string[] = [];
      for (let i = 0; i <= MAX_DEPTH + 1; i++) chain.push(await t.task({ title: `Stored ${i}` }));
      await writtenElsewhere(
        t,
        chain.slice(1).map((id, i) => ({ table: 'task' as const, id, values: { parent_id: chain[i]! } })),
      ); // as two devices' moves can leave it
      const f = await file();
      await inTx(
        t.ctx,
        async (tx) =>
          void (await importData(tx, t.ctx, {
            text: JSON.stringify({ ...f, tables: { task: [first(f, 'task')] } }),
            mode: 'merge',
          })),
      );
      expect((await liveTasks(t)).some((r) => r.id === first(f, 'task').id)).toBe(true);
    },
    MANY_WRITES_MS,
  ); // B-73: a chain written row by row

  it("[TREE-01] a task row reads into the depth check as core's decode reads it: a parent that isn't text is none (R-235)", () => {
    expect(treeTask({ id: 'a', parent_id: 5, title: null })).toEqual({ id: 'a', parent_id: null, title: '' });
    expect(treeTask({ id: 'b', parent_id: 'a', title: 'Child' })).toEqual({ id: 'b', parent_id: 'a', title: 'Child' });
  });

  it('[EXP-09] a task in the Trash is checked too', async () => {
    const f = await file();
    Object.assign(first(f, 'task'), { isDeleted: 1, deleted_at: '2026-10-01T09:00:00.000Z', status: 'bogus' });
    await expect((await importing(f)).result).rejects.toThrow('Status must be open or done.');
  });

  it('[EXP-09] what readers tolerate goes through: an unknown option, a view that needs repair, two properties with one key', async () => {
    const t = createTestCore();
    await runOp(t, createProperty, { key: 'prio', name: 'Prio', type: 'select', options: [{ label: 'P1' }] });
    await t.task({ title: 'Plan trip', props: {} });
    const f = await exportData(t.ctx);
    const prio = first(f, 'property_def');
    const task = first(f, 'task');
    (f.tables.task_prop as Row[]).push(
      onFormula('task_prop', {
        task_id: String(task.id),
        property_id: String(prio.id),
        value: JSON.stringify('removed-on-the-phone00'),
        isDeleted: 0,
      }),
    );
    (f.tables.property_def as Row[]).push({ ...prio, id: 'twin-of-prio' });
    (f.tables.view as Row[]).push({
      ...(f.tables.view as Row[])[0]!,
      id: 'needs-repair',
      name: 'Old',
      chip_props: JSON.stringify(['gone_key']),
    });
    const { t: target, result } = await importing(f);
    await result;
    expect((await liveTasks(target)).map((r) => r.title)).toEqual(['Plan trip']);
  });

  it('[EXP-09] a setting no reader knows goes through: a field a later version lets inherit', async () => {
    const f = await file();
    (f.tables.setting as Row[]).push(onFormula('setting', { key: 'inherited:mood', value: 'true', isDeleted: 0 }));
    const { result } = await importing(f);
    await expect(result).resolves.toBeDefined();
  });

  it('[EXP-11] a fixed time whose instant doesn’t fit, or has none, goes through: it reads as no time, or the repair fills it in', async () => {
    const f = await file();
    Object.assign(first(f, 'task'), {
      due_date: '2026-11-09',
      due_time: '17:00',
      due_zone: 'UTC',
      due_at: '2026-11-07T17:00:00.000Z',
      deadline: '2026-11-10',
      deadline_time: '08:00',
      deadline_zone: 'UTC',
      deadline_at: null,
    });
    const { result } = await importing(f);
    await expect(result).resolves.toBeDefined();
  });

  it('[EXP-11] [DATA-51] a repeat that reads, with its count, goes through, and so does a task with no count; nothing moves forward', async () => {
    const f = await file();
    const recurrence = recurrenceText('FREQ=WEEKLY;WKST=MO;BYDAY=MO', 'schedule', 'do');
    Object.assign(first(f, 'task'), { do_date: '2026-09-07', recurrence, repeat_done: 3 });
    const { t, result } = await importing(f);
    await expect(result).resolves.toBeDefined();
    expect(await readTask(t, String(first(f, 'task').id))).toMatchObject({
      do_date: '2026-09-07',
      repeat_done: 3,
      status: 'open',
    });
    Object.assign(first(f, 'task'), { recurrence: null, repeat_done: null });
    await expect((await importing(f)).result).resolves.toBeDefined();
  });

  it('[EXP-09] the message counts the problems, names the first three, and says nothing was imported', () => {
    expect(refusalText(['A.', 'B.', 'C.', 'D.', 'E.'])).toBe(
      'This file can’t be imported: it has 5 problems. A. B. C. And 2 more problems. Nothing was imported.',
    );
    expect(refusalText(['A.'])).toBe('This file can’t be imported: it has 1 problem. A. Nothing was imported.');
  });
});

describe('the writes refuse what the import refuses', () => {
  it('[PROP-08] a type change to a type no reader knows is refused', async () => {
    const t = createTestCore();
    const id = await runOp(t, createProperty, { key: 'x', name: 'X', type: 'text' });
    await expect(runOp(t, changePropertyType, { id, type: 'banana' as 'text', convert: true })).rejects.toThrow(
      '“banana” isn’t a property type.',
    );
  });

  it('[DATA-31] a field that can’t be inherited, and a week start out of range, are refused', async () => {
    const t = createTestCore();
    await expect(inTx(t.ctx, (tx) => setInherited(tx, t.ctx, { field: 'title', inherited: true }))).rejects.toThrow(
      'title can’t be inherited.',
    );
    for (const field of ['toString', 'constructor']) {
      // a prototype key is no field (R-149)
      await expect(inTx(t.ctx, (tx) => setInherited(tx, t.ctx, { field, inherited: true }))).rejects.toThrow(
        `${field} can’t be inherited.`,
      );
    }
    await expect(inTx(t.ctx, (tx) => setWeekStart(tx, t.ctx, { day: 9 }))).rejects.toThrow(
      'Week start is a day from 1 (Monday) to 7 (Sunday).',
    );
  });
});

describe('a refusal shows names as every reader does', () => {
  it('[DATA-68] [EXP-09] a property’s, a view’s, a group’s and an option’s name stored with a line break is named on one line', async () => {
    const t = createTestCore();
    await runOp(t, createProperty, { key: 'kind', name: 'Kind', type: 'multi_select', options: [{ label: 'Home' }] });
    await t.task({ title: 'Plan trip', props: { kind: [optionId(await t.schema(), 'kind', 'Home')] } });
    const f = await exportData(t.ctx);
    const def = first(f, 'property_def');
    def.name = 'Kind\nof task';
    def.options = JSON.stringify(JSON.parse(String(def.options)).map((o: Row) => ({ ...o, label: 'Ho\r\nme' })));
    def.order_key = '!';
    (f.tables.view as Row[]).push({ id: 'v', name: 'Wo\nrk', layout: 'bogus', isDeleted: 0 });
    (f.tables.sidebar_group as Row[]).push({ id: 'g', name: 'Pro\tjects', order_key: '!', isDeleted: 0 });
    const option = first(f, 'task_option');
    const problems = importProblems(f, [], ['property_def', 'view', 'sidebar_group', 'task_option'], {
      idOf: (table, row) => (table === 'task_option' && row.id === option.id ? 'elsewhere' : undefined),
    });
    expect(problems.map((p) => p.split(':')[0])).toEqual([
      'Property “Kind of task”',
      'View “Wo rk”',
      'Sidebar group “Pro jects”',
      'Task “Plan trip”',
    ]);
    expect(problems.at(-1)).toContain('the option “Ho me” of “Kind of task”');
  });
});

describe('creating a property checks its name and type, as an import does', () => {
  it('[DATA-11] a property needs a name and one of the property types', async () => {
    const t = createTestCore();
    const make = (name: string, type: string) => runOp(t, createProperty, { key: 'x', name, type: type as 'text' });
    await expect(make(' ', 'text')).rejects.toThrow('A property needs a name.');
    await expect(make('X', 'banana')).rejects.toThrow('“banana” isn’t a property type.');
  });
});
