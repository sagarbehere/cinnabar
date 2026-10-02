import { describe, expect, it } from 'vitest';
import { EXPORT_FORMAT } from './app-info';
import { exportData, importData, importToastText } from './export';
import { getTask, queryTasks } from './query';
import { setWeekStartTx } from './settings';
import { inTx } from './tasks';
import { addMockProperties, createTestCore, liveTasks, optionId, testClock } from './testing';
import { builtinViewId, ensureBuiltinViews, getView, updateViewTx } from './views';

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
