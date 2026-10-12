import { describe, expect, it } from 'vitest';
import type { Row } from '@cinnabar/storage/adapter';
import { exportData, type ExportFile } from '../export';
import { settingId } from '../ids';
import { inTx } from '../tasks';
import { createTestCore, liveTasks, storedRows } from '../testing';
import { importData } from './import';
import { createProperty } from './properties';
import { createSidebarGroup, createView } from './views';
import { refusalText } from './import-checks';

// [EXP-09] An import goes through core's checks; a file with any problem is refused whole (ADR 088 decision 2).

/** An export with a task (tagged, with a number value), a property, a view, a group and the week start. */
async function file(): Promise<ExportFile> {
  const t = createTestCore();
  await inTx(t.ctx, async (tx) => void (await createProperty(tx, t.ctx, await t.schema(), { key: 'est', name: 'Est', type: 'number' })));
  await t.task({ title: 'Plan trip', tags: ['work'], props: { est: 5 } });
  await inTx(t.ctx, async (tx) => void (await createView(tx, t.ctx, await t.schema(), { pinned: true, name: 'Work', filter: { all: [] } })));
  await inTx(t.ctx, async (tx) => void (await createSidebarGroup(tx, t.ctx, { name: 'Projects' })));
  await t.storage.mutate([{ type: 'upsert', table: 'setting', id: settingId(t.ctx, 'week_start'), values: { key: 'week_start', value: '1', isDeleted: 0 } }]);
  return exportData(t.ctx);
}

const first = (f: ExportFile, table: keyof ExportFile['tables']) => (f.tables[table] as Row[])[0]!;
const importing = async (f: ExportFile) => {
  const t = createTestCore();
  const result = inTx(t.ctx, async (tx) => void (await importData(tx, t.ctx, { file: f, mode: 'empty' })));
  return { t, result };
};

describe('an import goes through core’s checks ([EXP-09])', () => {
  const CASES: [string, (f: ExportFile) => void, string][] = [
    ['[DATA-05] an empty title', (f) => void (first(f, 'task').title = ''), 'Task “”: A task needs a title.'],
    ['a status that isn’t one', (f) => void (first(f, 'task').status = 'bogus'), 'Task “Plan trip”: Status must be open or done.'],
    ['a date that isn’t one', (f) => void (first(f, 'task').do_date = 'tomorrow'), 'Task “Plan trip”: do_date must be a date in YYYY-MM-DD form.'],
    ['[DATA-38] a two-word tag', (f) => void (first(f, 'task_tag').tag = 'deep work'), 'Tag “deep work” on “Plan trip”: A tag can’t contain a space.'],
    ['[DATA-08] a tag not stored lowercase', (f) => void (first(f, 'task_tag').tag = 'Work'), 'Tag “Work” on “Plan trip”: A tag is stored lowercase, without “#” (“work”).'],
    ['[DATA-12] a value of the wrong type', (f) => void (first(f, 'task_prop').value = JSON.stringify('abc')), 'A value on “Plan trip”: Est needs a number.'],
    ['a value that isn’t JSON', (f) => void (first(f, 'task_prop').value = 'abc'), 'A value on “Plan trip”: Its value isn’t readable.'],
    ['[DATA-27] a week start out of range', (f) => void ((f.tables.setting as Row[]).find((r) => r.key === 'week_start')!.value = '9'), 'Setting “week_start”: Week start is a day from 1 (Monday) to 7 (Sunday).'],
    ['a property with no name', (f) => void (first(f, 'property_def').name = ''), 'Property “”: A property needs a name.'],
    ['a property of no known type', (f) => void (first(f, 'property_def').type = 'banana'), 'Property “Est”: “banana” isn’t a property type.'],
    ['a view with no name', (f) => void ((f.tables.view as Row[]).find((r) => r.name === 'Work')!.name = ''), 'View “”: A view needs a name.'],
    ['a view whose filter isn’t JSON', (f) => void ((f.tables.view as Row[]).find((r) => r.name === 'Work')!.filter = '{'), 'View “Work”: Its filter isn’t readable.'],
    ['a sidebar group with no name', (f) => void (first(f, 'sidebar_group').name = ' '), 'Sidebar group “ ”: A group needs a name.'],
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

  it('[EXP-09] a task in the Trash is checked too', async () => {
    const f = await file();
    Object.assign(first(f, 'task'), { isDeleted: 1, deleted_at: '2026-10-01T09:00:00.000Z', status: 'bogus' });
    await expect((await importing(f)).result).rejects.toThrow('Status must be open or done.');
  });

  it('[EXP-09] what readers tolerate goes through: an unknown option, a view that needs repair, two properties with one key', async () => {
    const t = createTestCore();
    await inTx(t.ctx, async (tx) => void (await createProperty(tx, t.ctx, await t.schema(), { key: 'prio', name: 'Prio', type: 'select', options: [{ label: 'P1' }] })));
    await t.task({ title: 'Plan trip', props: {} });
    const f = await exportData(t.ctx);
    const prio = first(f, 'property_def');
    const task = first(f, 'task');
    (f.tables.task_prop as Row[]).push({ id: 'v1', task_id: String(task.id), property_id: String(prio.id), value: JSON.stringify('removed-on-the-phone00'), isDeleted: 0 });
    (f.tables.property_def as Row[]).push({ ...prio, id: 'twin-of-prio' });
    (f.tables.view as Row[]).push({ ...(f.tables.view as Row[])[0]!, id: 'needs-repair', name: 'Old', chip_props: JSON.stringify(['gone_key']) });
    const { t: target, result } = await importing(f);
    await result;
    expect((await liveTasks(target)).map((r) => r.title)).toEqual(['Plan trip']);
  });

  it('[EXP-09] the message counts the problems, names the first three, and says nothing was imported', () => {
    expect(refusalText(['A.', 'B.', 'C.', 'D.', 'E.'])).toBe('This file can’t be imported: it has 5 problems. A. B. C. And 2 more problems. Nothing was imported.');
    expect(refusalText(['A.'])).toBe('This file can’t be imported: it has 1 problem. A. Nothing was imported.');
  });
});

describe('creating a property checks its name and type, as an import does', () => {
  it('[DATA-11] a property needs a name and one of the property types', async () => {
    const t = createTestCore();
    const make = (name: string, type: string) => inTx(t.ctx, async (tx) => void (await createProperty(tx, t.ctx, await t.schema(), { key: 'x', name, type: type as 'text' })));
    await expect(make(' ', 'text')).rejects.toThrow('A property needs a name.');
    await expect(make('X', 'banana')).rejects.toThrow('“banana” isn’t a property type.');
  });
});
