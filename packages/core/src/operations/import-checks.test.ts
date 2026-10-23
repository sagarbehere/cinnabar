import { describe, expect, it } from 'vitest';
import type { Row } from '@cinnabar/storage/adapter';
import { exportData, type ExportFile } from '../export';
import { settingId } from '../ids';
import { inTx } from '../tx';
import { createTestCore, liveTasks, storedRows, writtenElsewhere, runOp } from '../testing';
import { importData } from './import';
import { changePropertyType, createProperty } from './properties';
import { setInherited, setWeekStart } from './settings';
import { createSidebarGroup, createView } from './views';
import { refusalText, treeTask } from './import-checks';
import { MAX_DEPTH, TOO_DEEP } from '../tree';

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
  Array.from({ length: n }, (_, i) => ({ ...top, id: `level-${i + 1}`, parent_id: i === 0 ? String(top.id) : `level-${i}`, title: `Level ${i + 1}` }));

const first = (f: ExportFile, table: keyof ExportFile['tables']) => (f.tables[table] as Row[])[0]!;
const importing = async (f: ExportFile) => {
  const t = createTestCore();
  const result = inTx(t.ctx, async (tx) => void (await importData(tx, t.ctx, { text: JSON.stringify(f), mode: 'empty' })));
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
    ['[VIEW-19] a view with no name', (f) => void ((f.tables.view as Row[]).find((r) => r.name === 'Work')!.name = ''), 'View “”: A view needs a name.'],
    ['a view whose filter isn’t JSON', (f) => void ((f.tables.view as Row[]).find((r) => r.name === 'Work')!.filter = '{'), 'View “Work”: Its filter isn’t readable.'],
    ['a view whose filter is JSON but no filter (B-04)', (f) => void ((f.tables.view as Row[]).find((r) => r.name === 'Work')!.filter = 'null'), 'View “Work”: Its filter isn’t readable.'],
    ['a property whose options aren’t a list of options (B-04)', (f) => void (first(f, 'property_def').options = '"low, high"'), 'Property “Est”: Its options aren’t readable.'],
    ['[DATA-44] a sidebar group with no name', (f) => void (first(f, 'sidebar_group').name = ' '), 'Sidebar group “ ”: A group needs a name.'],
    ['[DATA-10] a do time that isn’t one', (f) => void (first(f, 'task').do_time = '25:00'), 'Task “Plan trip”: The do time needs a time (HH:MM).'],
    ['[DATA-31] an inherited field that isn’t yes or no', (f) => void (f.tables.setting as Row[]).push({ id: 'i1', key: 'inherited:do_date', value: JSON.stringify('often'), isDeleted: 0 }), 'Setting “inherited:do_date”: Whether do_date is inherited is yes or no.'],
    ['[DATA-40] an option row that names no option', (f) => void (f.tables.task_option as Row[]).push({ id: 'o1', task_id: String(first(f, 'task').id), property_id: 'p', option_id: null, isDeleted: 0 }), 'An option on “Plan trip”: It names no option.'],
    ['a property whose options aren’t readable', (f) => void (first(f, 'property_def').options = '[{'), 'Property “Est”: Its options aren’t readable.'],
    ['[DATA-12] an option of a colour this version doesn’t draw', (f) => void (first(f, 'property_def').options = JSON.stringify([{ id: 'o-1', label: 'Calm', color: 'teal' }])), 'Property “Est”: An option\'s colour must be one of red, star, acc, ok, mute; “Calm” has “teal”.'],
    ['[TREE-05] a task’s order key the library can’t read', (f) => void (first(f, 'task').order_key = 'a'), 'Task “Plan trip”: Its order key “a” can’t be read.'],
    ['[TREE-05] a view’s order key the library can’t read', (f) => void ((f.tables.view as Row[]).find((r) => r.name === 'Work')!.order_key = '!x'), 'View “Work”: Its order key “!x” can’t be read.'],
    ['[TREE-05] a sidebar group’s order key the library can’t read', (f) => void (first(f, 'sidebar_group').order_key = ''), 'Sidebar group “Projects”: Its order key “” can’t be read.'],
    ['[TREE-05] a property’s order key the library can’t read', (f) => void (first(f, 'property_def').order_key = 'a00'), 'Property “Est”: Its order key “a00” can’t be read.'],
    ['a task listed twice (ADR 157)', (f) => void (f.tables.task as Row[]).push({ ...first(f, 'task'), title: 'Plan the trip' }), 'Task “Plan the trip”: It is listed twice in the file.'],
    ['a tag row listed twice, one deleted (ADR 157)', (f) => void (f.tables.task_tag as Row[]).push({ ...first(f, 'task_tag'), isDeleted: 1 }), 'A row of task_tag ('],
    ['[VIEW-07] a view that isn’t a list', (f) => void ((f.tables.view as Row[]).find((r) => r.name === 'Work')!.layout = 'board'), 'View “Work”: Only the list layout is available for now; board and calendar come later.'],
    ['a value held twice under two ids (B-57)', (f) => void (f.tables.task_prop as Row[]).push({ ...first(f, 'task_prop'), id: 'second-value' }), 'Task “Plan trip”: its value of “Est” is listed twice in the file.'],
    ['a tag held twice under two ids (B-57)', (f) => void (f.tables.task_tag as Row[]).push({ ...first(f, 'task_tag'), id: 'second-tag' }), 'Task “Plan trip”: the tag #work is listed twice in the file.'],
    ['an option held twice under two ids (B-57)', (f) => void (f.tables.task_option as Row[]).push(...['o1', 'o2'].map((id) => ({ id, task_id: String(first(f, 'task').id), property_id: 'p', option_id: 'x', isDeleted: 0 }))), 'Task “Plan trip”: the option “x” of “a property” is listed twice in the file.'],
    ['[TREE-01] a task more than MAX_DEPTH tasks down (Q80)', (f) => void (f.tables.task as Row[]).push(...chainBelow(first(f, 'task'), MAX_DEPTH + 1)), `Task “Level ${MAX_DEPTH + 1}”: ${TOO_DEEP}`],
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

  it('[EXP-09] [EXP-05] B-57: a merge is checked over the rows it would leave: a value, a tag or an option a stored task already holds, under another id, is refused (review F1 of 0824cff)', async () => {
    const f = await file();
    const task = String(first(f, 'task').id);
    (f.tables.task_option as Row[]).push({ id: 'o1', task_id: task, property_id: 'p', option_id: 'x', isDeleted: 0 });
    const { t, result } = await importing(f);
    await result;
    const merge = (tables: ExportFile['tables']) => inTx(t.ctx, async (tx) => void (await importData(tx, t.ctx, { text: JSON.stringify({ ...f, tables }), mode: 'merge' })));
    await expect(merge({ task_prop: [{ ...first(f, 'task_prop'), id: 'another-value' }] })).rejects.toThrow('Task “Plan trip”: its value of “Est” is already in this account under another id.');
    await expect(merge({ task_tag: [{ ...first(f, 'task_tag'), id: 'another-tag' }] })).rejects.toThrow('Task “Plan trip”: the tag #work is already in this account under another id.');
    await expect(merge({ task_option: [{ id: 'o2', task_id: task, property_id: 'p', option_id: 'x', isDeleted: 0 }] })).rejects.toThrow('Task “Plan trip”: the option “x” of “a property” is already in this account under another id.');
    await merge(f.tables); // the same file again: the same ids, nothing held twice
  });

  it('[EXP-09] B-57: a value, a tag or an option held once alive and once deleted is no problem, imported or merged', async () => {
    const f = await file();
    const task = String(first(f, 'task').id);
    (f.tables.task_prop as Row[]).push({ ...first(f, 'task_prop'), id: 'old-value', isDeleted: 1 });
    (f.tables.task_tag as Row[]).push({ ...first(f, 'task_tag'), id: 'old-tag', isDeleted: 1 });
    (f.tables.task_option as Row[]).push(...([['o1', 0], ['o2', 1]] as const).map(([id, isDeleted]) => ({ id, task_id: task, property_id: 'p', option_id: 'x', isDeleted })));
    const { t, result } = await importing(f);
    await result;
    expect((await liveTasks(t)).map((r) => r.tags)).toEqual([['work']]);
    await inTx(t.ctx, async (tx) => void (await importData(tx, t.ctx, { text: JSON.stringify(f), mode: 'merge' })));
  });

  it('[EXP-09] B-57: a merge whose file lists a pair is refused, and one that deletes a stored row by a newer copy and adds the same under another id is not (review F1, F2 of e75114a)', async () => {
    const f = await file();
    const { t, result } = await importing(f);
    await result;
    const tag = first(f, 'task_tag');
    const merge = (tables: ExportFile['tables']) => inTx(t.ctx, async (tx) => void (await importData(tx, t.ctx, { text: JSON.stringify({ ...f, tables }), mode: 'merge' })));
    const home = (id: string) => ({ ...tag, id, tag: 'home' });
    await expect(merge({ task_tag: [home('h1'), home('h2')] })).rejects.toThrow('Task “Plan trip”: the tag #home is listed twice in the file.');
    const later = '2099-01-01T00:00:00.000Z'; // newer than the stored row, so the merge writes it
    await merge({ task_tag: [{ ...tag, isDeleted: 1, createdAt: later, updatedAt: later }, { ...tag, id: 'work-again' }] });
    expect((await liveTasks(t)).flatMap((r) => r.tags)).toEqual(['work']);
  });

  it('[EXP-09] B-57: a merge is judged by what it leaves: a stored pair the file lists is refused, one it updates is not, a deleted copy it revives beside a live one is (review F1, F3 of fa5fe64)', async () => {
    const f = await file();
    const { t, result } = await importing(f);
    await result;
    const tag = first(f, 'task_tag');
    const later = '2099-01-01T00:00:00.000Z'; // newer than the stored rows, so the merge writes it
    const merge = (tables: ExportFile['tables']) => inTx(t.ctx, async (tx) => void (await importData(tx, t.ctx, { text: JSON.stringify({ ...f, tables }), mode: 'merge' })));
    await writtenElsewhere(t, 'task_tag', 'second-work', { task_id: String(tag.task_id), tag: String(tag.tag), isDeleted: 0 }); // a pair, as an old import left it
    const second = (await storedRows(t, 'task_tag')).find((r) => r.id === 'second-work')!;
    await expect(merge({ task_tag: [tag, second] })).rejects.toThrow('Task “Plan trip”: the tag #work is listed twice in the file.');
    await merge({ task_tag: [{ ...tag, createdAt: later, updatedAt: later }] }); // updates one row of the pair: it adds none
    await writtenElsewhere(t, 'task_tag', 'second-work', { isDeleted: 1 }); // now one live #work, one deleted
    await expect(merge({ task_tag: [{ ...second, isDeleted: 0, createdAt: later, updatedAt: '2099-01-02T00:00:00.000Z' }] })).rejects.toThrow('Task “Plan trip”: the tag #work is already in this account under another id.');
  });

  it('[EXP-09] B-57: a merge that moves another task\'s tag row beside the same tag is refused, and a pair the file lists is one problem, not two (review F1, F3 of 55467da)', async () => {
    const f = await file();
    const { t, result } = await importing(f);
    await result;
    const tag = first(f, 'task_tag');
    const later = '2099-01-01T00:00:00.000Z';
    const merge = (tables: ExportFile['tables']) => inTx(t.ctx, async (tx) => void (await importData(tx, t.ctx, { text: JSON.stringify({ ...f, tables }), mode: 'merge' })));
    const other = { ...first(f, 'task'), id: 'other-task', title: 'Other task' };
    await merge({ task: [other], task_tag: [{ ...tag, id: 'other-work', task_id: 'other-task' }] });
    const moved = { ...tag, id: 'other-work', createdAt: later, updatedAt: later }; // the other task's row, now on Plan trip
    await expect(merge({ task_tag: [moved, { ...tag, id: 'other-home', task_id: 'other-task', tag: 'home' }] })).rejects.toThrow('Task “Plan trip”: the tag #work is already in this account under another id.');
    await expect(merge({ task_tag: [{ ...tag, id: 'w2' }, { ...tag, id: 'w3' }] })).rejects.toThrow('it has 1 problem.');
  });

  it('[EXP-09] B-57: a pair the account already held (an import from before the check) doesn\'t refuse a merge that touches its task but not the pair (review F1 of d66220a)', async () => {
    const f = await file();
    const { t, result } = await importing(f);
    await result;
    const tag = first(f, 'task_tag');
    await writtenElsewhere(t, 'task_tag', 'second-tag', { task_id: String(tag.task_id), tag: String(tag.tag), isDeleted: 0 });
    const home = { ...tag, id: 'home-tag', tag: 'home' }; // the same task, so its stored tags are read
    await inTx(t.ctx, async (tx) => void (await importData(tx, t.ctx, { text: JSON.stringify({ ...f, tables: { task_tag: [home] } }), mode: 'merge' })));
    expect((await liveTasks(t)).flatMap((r) => r.tags)).toContain('home');
  });

  it('[TREE-01] [EXP-05] a merge is checked over the tree it would leave: a file task under a stored chain at the limit is refused (R-217)', async () => {
    const f = await file();
    (f.tables.task as Row[]).push(...chainBelow(first(f, 'task'), MAX_DEPTH)); // "Level MAX_DEPTH" has MAX_DEPTH tasks above it: allowed
    const { t, result } = await importing(f);
    await result;
    const below = { ...first(f, 'task'), id: 'one-too-deep', parent_id: `level-${MAX_DEPTH}`, title: 'One too deep' };
    const merge = inTx(t.ctx, async (tx) => void (await importData(tx, t.ctx, { text: JSON.stringify({ ...f, tables: { task: [below] } }), mode: 'merge' })));
    await expect(merge).rejects.toThrow(`Task “One too deep”: ${TOO_DEEP}`);
    expect((await liveTasks(t)).some((r) => r.id === 'one-too-deep')).toBe(false);
  });

  it('[TREE-01] [EXP-05] a stored chain sync left deeper than the limit doesn\'t refuse a merge that doesn\'t deepen it (review F4 of 08ee85d)', async () => {
    const t = createTestCore();
    const chain: string[] = [];
    for (let i = 0; i <= MAX_DEPTH + 1; i++) chain.push(await t.task({ title: `Stored ${i}` }));
    await writtenElsewhere(t, chain.slice(1).map((id, i) => ({ table: 'task' as const, id, values: { parent_id: chain[i]! } }))); // as two devices' moves can leave it
    const f = await file();
    await inTx(t.ctx, async (tx) => void (await importData(tx, t.ctx, { text: JSON.stringify({ ...f, tables: { task: [first(f, 'task')] } }), mode: 'merge' })));
    expect((await liveTasks(t)).some((r) => r.id === first(f, 'task').id)).toBe(true);
  });

  it('[TREE-01] a task row reads into the depth check as core\'s decode reads it: a parent that isn\'t text is none (R-235)', () => {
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
    (f.tables.task_prop as Row[]).push({ id: 'v1', task_id: String(task.id), property_id: String(prio.id), value: JSON.stringify('removed-on-the-phone00'), isDeleted: 0 });
    (f.tables.property_def as Row[]).push({ ...prio, id: 'twin-of-prio' });
    (f.tables.view as Row[]).push({ ...(f.tables.view as Row[])[0]!, id: 'needs-repair', name: 'Old', chip_props: JSON.stringify(['gone_key']) });
    const { t: target, result } = await importing(f);
    await result;
    expect((await liveTasks(target)).map((r) => r.title)).toEqual(['Plan trip']);
  });

  it('[EXP-09] a setting no reader knows goes through: a field a later version lets inherit', async () => {
    const f = await file();
    (f.tables.setting as Row[]).push({ id: 'i2', key: 'inherited:mood', value: 'true', isDeleted: 0 });
    const { result } = await importing(f);
    await expect(result).resolves.toBeDefined();
  });

  it('[EXP-09] the message counts the problems, names the first three, and says nothing was imported', () => {
    expect(refusalText(['A.', 'B.', 'C.', 'D.', 'E.'])).toBe('This file can’t be imported: it has 5 problems. A. B. C. And 2 more problems. Nothing was imported.');
    expect(refusalText(['A.'])).toBe('This file can’t be imported: it has 1 problem. A. Nothing was imported.');
  });
});

describe('the writes refuse what the import refuses', () => {
  it('[PROP-08] a type change to a type no reader knows is refused', async () => {
    const t = createTestCore();
    const id = await runOp(t, createProperty, { key: 'x', name: 'X', type: 'text' });
    await expect(runOp(t, changePropertyType, { id, type: 'banana' as 'text', convert: true })).rejects.toThrow('“banana” isn’t a property type.');
  });

  it('[DATA-31] a field that can’t be inherited, and a week start out of range, are refused', async () => {
    const t = createTestCore();
    await expect(inTx(t.ctx, (tx) => setInherited(tx, t.ctx, { field: 'title', inherited: true }))).rejects.toThrow('title can’t be inherited.');
    for (const field of ['toString', 'constructor']) { // a prototype key is no field (R-149)
      await expect(inTx(t.ctx, (tx) => setInherited(tx, t.ctx, { field, inherited: true }))).rejects.toThrow(`${field} can’t be inherited.`);
    }
    await expect(inTx(t.ctx, (tx) => setWeekStart(tx, t.ctx, { day: 9 }))).rejects.toThrow('Week start is a day from 1 (Monday) to 7 (Sunday).');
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
