import { parseFilter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { EXPORT_FORMAT } from './app-info';
import { displayFilter } from './display';
import { exportData, importData, importToastText } from './export';
import { getTask, loadSchema, queryTasks } from './query';
import { getSetting, setWeekStartTx, weekStart } from './settings';
import { inTx, moveTaskTx, planListDrop } from './tasks';
import { addMockProperties, createTestCore, liveTasks, optionId, storedRows, testClock, type TestCore } from './testing';
import {
  blankTaskRow, builtinViewId, createSidebarGroupTx, createViewTx, dropRuleProblems, ensureBuiltinViews, getView, loadViews,
  pinTaskAsViewTx, updateViewTx, type View,
} from './views';

const parse = async (t: TestCore, text: string) => {
  const r = parseFilter(text, (await t.schema()).filter);
  if (!r.ok) throw new Error(r.error.message);
  return r.filter;
};

describe('views', () => {
  it('[VIEW-05] "Pin as view" makes an open-only view of the branch, named after the task, in the chosen group', async () => {
    const t = createTestCore();
    const project = await t.task({ title: 'Todo app' });
    await t.task({ title: 'Evolu spike', parentId: project });
    await t.task({ title: 'Pick a name', parentId: project, status: 'done' });
    let groupId = '';
    let viewId = '';
    await inTx(t.ctx, async (tx) => {
      groupId = await createSidebarGroupTx(tx, t.ctx, 'Projects');
    });
    const s = await t.schema();
    await inTx(t.ctx, async (tx) => {
      viewId = await pinTaskAsViewTx(tx, t.ctx, s, project, groupId);
    });
    const v = await getView(t.ctx, viewId);
    expect(v).toMatchObject({ name: 'Todo app', filter: { all: [await parse(t, 'open'), { under: project }] }, sidebar_group_id: groupId, is_builtin: false, pinned: true });
    expect((await queryTasks(t.ctx, s, { filter: v.filter })).map((r) => r.title)).toEqual(['Evolu spike']);
    // An ordinary filter: without `open`, the done task shows too.
    expect((await queryTasks(t.ctx, s, { filter: { under: project } })).map((r) => r.title).sort()).toEqual(['Evolu spike', 'Pick a name']);
  });

  it('[VIEW-07] only the list layout can be chosen in v1', async () => {
    const t = createTestCore();
    const s = await t.schema();
    await expect(inTx(t.ctx, async (tx) => void (await createViewTx(tx, t.ctx, s, { name: 'Board', filter: { all: [] }, layout: 'board', layout_opts: { column_prop: 'status' } })))).rejects.toThrow(/Only the list layout/);
    await ensureBuiltinViews(t.ctx);
    const today = await getView(t.ctx, builtinViewId(t.ctx, 'today'));
    await expect(inTx(t.ctx, (tx) => updateViewTx(tx, t.ctx, s, today.id, { ...today, layout: 'calendar', layout_opts: { date_field: 'do_date' } }))).rejects.toThrow(/Only the list layout/);
  });

  it('[VIEW-11] a view’s sort orders siblings (context) or all matches (flat); empty values last', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const p = (l: string) => optionId(s, 'priority', l);
    const parent = await t.task({ title: 'Parent' });
    await t.task({ title: 'b-P3', parentId: parent, props: { priority: p('P3') } });
    await t.task({ title: 'a-none', parentId: parent });
    await t.task({ title: 'c-P1', parentId: parent, props: { priority: p('P1') } });
    await t.task({ title: 'loose-P2', props: { priority: p('P2') } });
    const byPriority = { kind: 'fields' as const, fields: [{ field: 'priority', dir: 'asc' as const }] };
    const schema = await t.schema();
    const titles = (d: Awaited<ReturnType<typeof displayFilter>>) => d.items.map((i) => i.task.title);
    const context = await displayFilter(t.ctx, schema, { all: [] }, 'context', { sort: byPriority });
    // Roots: loose-P2 (P2) before Parent (no priority); Parent's children: P1, P3, then none.
    expect(titles(context)).toEqual(['loose-P2', 'Parent', 'c-P1', 'b-P3', 'a-none']);
    const flat = await displayFilter(t.ctx, schema, { all: [] }, 'flat', { sort: byPriority });
    expect(titles(flat)).toEqual(['c-P1', 'loose-P2', 'b-P3', 'Parent', 'a-none']);
    const manual = await displayFilter(t.ctx, schema, { all: [] }, 'context');
    expect(titles(manual)).toEqual(['Parent', 'b-P3', 'a-none', 'c-P1', 'loose-P2']);
    const desc = await displayFilter(t.ctx, schema, { all: [] }, 'flat', { sort: { kind: 'fields', fields: [{ field: 'priority', dir: 'desc' }] } });
    expect(titles(desc).slice(0, 3)).toEqual(['b-P3', 'loose-P2', 'c-P1']);
  });
});

describe('drop rule validation', () => {
  it('[DROP-08] the effective rules must make a blank task and the sample tasks match the filter', async () => {
    const t = createTestCore();
    await ensureBuiltinViews(t.ctx);
    const s = await loadSchema(t.ctx);
    const done = { ...blankTaskRow(t.ctx), id: 'd', title: 'Finished thing', status: 'done' };
    const tagged = { ...blankTaskRow(t.ctx), id: 't', title: 'Tagged', tags: ['x'] };
    // Built-in views pass.
    for (const v of await loadViews(t.ctx)) expect(dropRuleProblems(t.ctx, s, v, [done, tagged]), v.name).toEqual([]);
    // A filter the rules can't satisfy is reported.
    const base = await getView(t.ctx, builtinViewId(t.ctx, 'inbox'));
    const broken: View = { ...base, filter: await parse(t, 'open & (#a | #b)'), drop_rules: [] };
    expect(dropRuleProblems(t.ctx, s, broken, [done])).toEqual([expect.stringMatching(/A new task: Several ways to match/)]);
    const fixed: View = { ...broken, drop_rules: [{ field: 'tags', action: 'add', value: 'a' }] };
    expect(dropRuleProblems(t.ctx, s, fixed, [done, tagged])).toEqual([]);
    const wrong: View = { ...broken, drop_rules: [{ field: 'tags', action: 'add', value: 'c' }] };
    expect(dropRuleProblems(t.ctx, s, wrong, [done])[0]).toMatch(/don’t make the task match/);
  });

  it('[DROP-08] a pinned task and the tasks above it are left out of the check: the tree keeps them out, not the rules', async () => {
    const t = createTestCore();
    await ensureBuiltinViews(t.ctx);
    const top = await t.task({ title: 'Home' });
    const pinned = await t.task({ title: 'Garden', parentId: top });
    const kid = await t.task({ title: 'Plant roses', parentId: pinned });
    const other = await t.task({ title: 'Elsewhere' });
    const s = await loadSchema(t.ctx);
    let id = '';
    await inTx(t.ctx, async (tx) => {
      id = await pinTaskAsViewTx(tx, t.ctx, s, pinned, null);
    });
    const v = await getView(t.ctx, id);
    const samples = await queryTasks(t.ctx, s, { ids: [top, pinned, kid, other] });
    expect(dropRuleProblems(t.ctx, s, v, samples)).toEqual([]);
    expect(dropRuleProblems(t.ctx, s, { ...v, filter: { all: [await parse(t, 'open'), { under: pinned }] } }, samples)).toEqual([]);
  });
});

describe('dragging in the list', () => {
  it('[TREE-06] reordering among siblings only with a manual sort; otherwise a drop only changes the parent', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a' });
    const b = await t.task({ title: 'b' });
    const c = await t.task({ title: 'c' });
    expect(await planListDrop(t.ctx, c, a, 'before', true)).toEqual({ parentId: null, position: { before: a } });
    expect(await planListDrop(t.ctx, c, a, 'before', false)).toEqual({ parentId: a, position: 'last' });
    expect(await planListDrop(t.ctx, c, b, 'inside', true)).toEqual({ parentId: b, position: 'last' });
    const plan = await planListDrop(t.ctx, c, a, 'before', true);
    await inTx(t.ctx, (tx) => moveTaskTx(tx, t.ctx, c, plan.parentId, plan.position));
    expect((await liveTasks(t)).map((r) => r.title)).toEqual(['c', 'a', 'b']);
  });
});

describe('export and import', () => {
  async function populated() {
    const t = createTestCore();
    await ensureBuiltinViews(t.ctx);
    await addMockProperties(t);
    const s = await t.schema();
    const p = await t.task({ title: 'Project', tags: ['work'] });
    await t.task({ title: 'Child', parentId: p, props: { priority: optionId(s, 'priority', 'P1'), estimate: 45 } });
    const gone = await t.task({ title: 'Deleted one' });
    await t.storage.mutate([{ type: 'update', table: 'task', id: gone, values: { isDeleted: 1 } }]);
    await inTx(t.ctx, (tx) => setWeekStartTx(tx, t.ctx, 7));
    return t;
  }

  it('[EXP-01] exports every synced table as versioned JSON', async () => {
    const t = await populated();
    const file = await exportData(t.ctx);
    expect(file).toMatchObject({ format: EXPORT_FORMAT, version: 1 });
    expect(Object.keys(file.tables).sort()).toEqual(['property_def', 'setting', 'sidebar_group', 'task', 'task_prop', 'task_tag', 'view']);
    expect(file.tables.task?.map((r) => r.title).sort()).toEqual(['Child', 'Deleted one', 'Project']);
    expect(JSON.parse(JSON.stringify(file))).toEqual(file); // plain JSON
  });

  it('[EXP-02] importing into an empty account restores everything, keeping ids', async () => {
    const source = await populated();
    const file = await exportData(source.ctx);
    const target = createTestCore();
    const result = await importData(target.ctx, file, 'empty');
    expect(result.inserted).toBeGreaterThan(0);
    const again = await exportData(target.ctx);
    for (const table of Object.keys(file.tables) as (keyof typeof file.tables)[]) {
      expect(again.tables[table]?.map((r) => r.id).sort(), table).toEqual(file.tables[table]?.map((r) => r.id).sort());
    }
    const s = await target.schema();
    const child = (await queryTasks(target.ctx, s)).find((r) => r.title === 'Child')!;
    expect(child).toMatchObject({ estimate: 45, priority: optionId(s, 'priority', 'P1') });
    await expect(importData(target.ctx, file, 'empty')).rejects.toThrow(/already has tasks/);
    await expect(importData(target.ctx, { format: 'something-else' }, 'merge')).rejects.toThrow(/isn’t an export/);
    // [EXP-01] Exports made under the earlier format name still import (ADR 029).
    const legacy = createTestCore();
    expect((await importData(legacy.ctx, { ...file, format: 'codemastery-todos-export' }, 'empty')).inserted).toBeGreaterThan(0);
  });

  it('[EXP-02] [DATA-35] an import keeps when each task was made, also from a file exported before created_at existed', async () => {
    const source = createTestCore({ clock: testClock(Date.UTC(2026, 8, 20, 9, 0, 0)) });
    await source.task({ title: 'Old task' });
    const file = await exportData(source.ctx);
    const made = file.tables.task![0]!;
    expect(made.created_at).toMatch(/^2026-09-20T09:00/); // its own column ([DATA-35])

    // A week later, into a new account: the task still says when it was made.
    const created = async (f: unknown) => {
      const target = createTestCore({ clock: testClock(Date.UTC(2026, 8, 27, 9, 0, 0)) });
      await importData(target.ctx, f, 'empty');
      return (await queryTasks(target.ctx, await target.schema())).find((r) => r.title === 'Old task')!.created_at;
    };
    expect(await created(file)).toBe(made.created_at);
    // An older export has no created_at column, only Evolu's createdAt.
    const older = { ...file, tables: { ...file.tables, task: file.tables.task!.map(({ created_at: _, ...r }) => r) } };
    expect(older.tables.task[0]).not.toHaveProperty('created_at');
    expect(older.tables.task[0]!.createdAt).toMatch(/^2026-09-20T09:00/);
    expect(await created(older)).toBe(made.createdAt);
  });

  it('[EXP-02] importing into a new install restores edited built-in views over its fresh ones', async () => {
    const source = createTestCore({ clock: testClock(Date.UTC(2026, 8, 20, 9, 0, 0)) });
    await ensureBuiltinViews(source.ctx);
    const inbox = builtinViewId(source.ctx, 'inbox');
    const s = await source.schema();
    const view = (await getView(source.ctx, inbox))!;
    await inTx(source.ctx, (tx) => updateViewTx(tx, source.ctx, s, inbox, { ...view, name: 'Capture' }));
    await source.task({ title: 'Old task' });
    const file = await exportData(source.ctx);

    // A week later, a new install (its own fresh built-in views), then the import.
    const target = createTestCore({ clock: testClock(Date.UTC(2026, 8, 27, 9, 0, 0)) });
    await ensureBuiltinViews(target.ctx);
    await importData(target.ctx, file, 'empty');
    expect((await getView(target.ctx, inbox))?.name).toBe('Capture');
  });

  it('[EXP-06] the import toast counts tasks, views and properties, not the rows the new account made for itself', async () => {
    const source = await populated(); // 2 tasks and 1 deleted, the built-in views, the fixture's 5 properties
    const file = await exportData(source.ctx);
    const views = file.tables.view!.length;
    const target = createTestCore({ clock: testClock(Date.UTC(2026, 8, 28, 9, 0, 0)) }); // imports after the export
    await ensureBuiltinViews(target.ctx); // a new install's own views, replaced by the file's
    const result = await importData(target.ctx, file, 'empty');
    expect(result.updated).toBe(views);
    expect(importToastText(result)).toBe(`Imported 2 tasks, ${views} views and 5 properties`);
    // A merge of the same file changes nothing.
    const merge = await importData(target.ctx, file, 'merge');
    expect(importToastText(merge)).toBe(`Merged: 0 added, 0 updated, ${merge.skipped} already up to date`);
    // Kinds with none are left out, except tasks; one of a kind is singular.
    const r = { mode: 'empty' as const, inserted: 0, updated: 0, skipped: 0 };
    expect(importToastText({ ...r, counts: { tasks: 1, views: 0, properties: 0 } })).toBe('Imported 1 task');
    expect(importToastText({ ...r, counts: { tasks: 0, views: 1, properties: 1 } })).toBe('Imported 0 tasks, 1 view and 1 property');
  });

  it('[EXP-08] a file with a field this version doesn’t know is refused, and nothing is imported', async () => {
    const source = await populated();
    const file = await exportData(source.ctx);
    const task = file.tables.task![0]!;
    const newer = { ...file, tables: { ...file.tables, task: [{ ...task, colour: 'red' }, ...file.tables.task!.slice(1)] } };
    const target = createTestCore();
    await expect(importData(target.ctx, newer, 'empty')).rejects.toThrow('This file was exported by a newer version of Cinnabar (it has fields this version doesn’t know: task.colour). Update the app, then import again.');
    expect(await liveTasks(target)).toEqual([]);
  });

  it('[EXP-03] a merge import keeps ids and adds what is missing', async () => {
    const source = await populated();
    const file = await exportData(source.ctx);
    const target = createTestCore();
    const mine = await target.task({ title: 'Already here' });
    await importData(target.ctx, file, 'merge');
    const titles = (await queryTasks(target.ctx, await target.schema())).map((r) => r.title).sort();
    expect(titles).toEqual(['Already here', 'Child', 'Project']);
    expect((await getTask(target.ctx, await target.schema(), mine))!.title).toBe('Already here');
    expect((await exportData(target.ctx)).tables.task?.map((r) => r.id)).toEqual(expect.arrayContaining(file.tables.task!.map((r) => r.id)));
  });

  it('[EXP-04] export reads only the local database (works offline)', async () => {
    const t = await populated();
    const offline = { ...t.ctx, storage: { ...t.storage, subscribe: () => { throw new Error('no network'); } } };
    const file = await exportData(offline);
    expect(file.tables.task?.length).toBe(3);
  });

  it('[EXP-05] export includes deleted rows; merge only overwrites with newer rows', async () => {
    const source = await populated();
    const file = await exportData(source.ctx);
    expect(file.tables.task?.find((r) => r.title === 'Deleted one')?.isDeleted).toBe(1);
    const target = createTestCore({ clock: testClock(Date.UTC(2026, 8, 27, 12, 0, 0)) }); // imports after the export
    await importData(target.ctx, file, 'empty');
    const project = file.tables.task!.find((r) => r.title === 'Project')!;
    // A newer local edit wins over the (older) exported row.
    await target.storage.mutate([{ type: 'update', table: 'task', id: String(project.id), values: { title: 'Project (renamed later)' } }]);
    const merge = await importData(target.ctx, file, 'merge');
    expect(merge.updated).toBe(0);
    expect((await getTask(target.ctx, await target.schema(), String(project.id)))!.title).toBe('Project (renamed later)');
    // A newer exported row wins over an older local one.
    const newer = { ...file, tables: { ...file.tables, task: file.tables.task!.map((r) => (r.id === project.id ? { ...r, title: 'From export', updatedAt: '2099-01-01T00:00:00.000Z' } : r)) } };
    expect((await importData(target.ctx, newer, 'merge')).updated).toBe(1);
    expect((await getTask(target.ctx, await target.schema(), String(project.id)))!.title).toBe('From export');
  });
});

describe('settings', () => {
  it('[DATA-27] week start is a synced setting that filters use; its row id comes from the key', async () => {
    const t = createTestCore();
    expect(await weekStart(t.ctx)).toBe(1);
    await t.task({ title: 'sunday', do_date: '2026-09-27' });
    const thisWeek = await parse(t, 'do in this_week');
    expect((await queryTasks(t.ctx, await t.schema(), { filter: thisWeek })).map((r) => r.title)).toEqual(['sunday']); // Mon 21 – Sun 27
    await inTx(t.ctx, (tx) => setWeekStartTx(tx, t.ctx, 7));
    expect(await getSetting(t.ctx, 'week_start')).toBe(7);
    expect((await storedRows(t, 'setting')).map((r) => r.id)).toEqual([t.storage.idFromString('setting:week_start')]);
    // Weeks now start on Sunday 27, so Sunday is still in this week; Saturday 26 no longer is.
    await t.task({ title: 'saturday', do_date: '2026-09-26' });
    expect((await queryTasks(t.ctx, await t.schema(), { filter: thisWeek })).map((r) => r.title)).toEqual(['sunday']);
    await expect(inTx(t.ctx, (tx) => setWeekStartTx(tx, t.ctx, 9))).rejects.toThrow(/1 \(Monday\) to 7 \(Sunday\)/);
  });
});
