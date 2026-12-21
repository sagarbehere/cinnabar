import { FIXTURE_PROPERTIES, FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { LOCAL_SCHEMA } from '@cinnabar/storage';
import type { LocalTableName } from '@cinnabar/storage/adapter';
import { describe, expect, it } from 'vitest';
import { EXPORT_FORMAT } from './app-info';
import { createDefaultRegistry } from './commands/defaults';
import { UndoStack } from './commands/undo';
import type { CoreContext } from './context';
import { exportData, exportFileName, importToastText, type ImportResult } from './export';
import { getTask, loadSchema, queryTasks } from './query';
import { setWeekStart } from './operations/settings';
import { inTx } from './tx';
import { addTagTx } from './task-tags';
import { revert } from './undo-rows';
import {
  commandContext,
  addMockProperties,
  createTestCore,
  liveTasks,
  optionId,
  storedLocally,
  storedRows,
  testClock,
  writtenElsewhere,
} from './testing';
import { seedNewAccount, getView, viewInputOf } from './views';
import { builtinViewId, taskPropId } from './ids';
import { maintenance } from './maintenance';
import { updateView } from './operations/views';
import { asChanged } from './changed';

/** Noon on the fixture's day: an import at this time is later than the export, made from 9:00. */
const NOON = Date.parse(`${FIXTURE_TODAY}T12:00:00.000Z`);

const registry = createDefaultRegistry();
/** Imports through the `data.import` command, the one write path (ADR 063); resolves to what it reports. */
async function importText(
  ctx: CoreContext,
  text: string,
  mode: 'empty' | 'merge',
  undo = new UndoStack(),
): Promise<ImportResult> {
  const events = await registry.run('data.import', commandContext({ ctx }, { undo }).ctx, { text, mode });
  const imported = events.find((e) => e.type === 'imported');
  if (imported?.type !== 'imported') throw new Error('the import reported nothing');
  return imported;
}
/** Imports `file` as the app hands it over: the file's text ([EXP-08], R-74). */
const importData = (ctx: CoreContext, file: unknown, mode: 'empty' | 'merge', undo = new UndoStack()) =>
  importText(ctx, JSON.stringify(file), mode, undo);
const undoOn = (ctx: CoreContext, undo: UndoStack, id: 'edit.undo' | 'edit.redo') =>
  registry.run(id, commandContext({ ctx }, { undo }).ctx, undefined);
const tasksIn = async (ctx: CoreContext) => (await queryTasks(ctx, await loadSchema(ctx))).map((r) => r.title).sort();

/** The agent's local tables, from the catalogue: every one stays out of an export. */
const AGENT_TABLES = Object.keys(LOCAL_SCHEMA).filter((n): n is Exclude<LocalTableName, '_ui'> => n !== '_ui');
describe('export and import', () => {
  async function populated() {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    await addMockProperties(t);
    const s = await t.schema();
    const p = await t.task({ title: 'Project', tags: ['work'] });
    await t.task({ title: 'Child', parentId: p, props: { priority: optionId(s, 'priority', 'P1'), estimate: 45 } });
    const gone = await t.task({ title: 'Deleted one' });
    await writtenElsewhere(t, 'task', gone, { isDeleted: 1 });
    await inTx(t.ctx, (tx) => setWeekStart(tx, t.ctx, { day: 7 }));
    return t;
  }

  it('[EXP-01] [DATA-13] exports every synced table as versioned JSON, and no local one', async () => {
    const t = await populated();
    for (const table of AGENT_TABLES) await storedLocally(t, table, t.storage.createId(), { token: 't' }); // a row in each
    const file = await exportData(t.ctx);
    expect(file).toMatchObject({ format: EXPORT_FORMAT, version: 1 });
    expect(Object.keys(file.tables).sort()).toEqual([
      'property_def',
      'setting',
      'sidebar_group',
      'task',
      'task_option',
      'task_prop',
      'task_tag',
      'view',
    ]);
    expect(file.tables.task?.map((r) => r.title).sort()).toEqual(['Child', 'Deleted one', 'Project']);
    expect(JSON.parse(JSON.stringify(file))).toEqual(file); // plain JSON
  });

  it('[EXP-01] the file is named by its format and the day', () => {
    expect(exportFileName(FIXTURE_TODAY)).toBe(`cinnabar-export-${FIXTURE_TODAY}.json`);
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
    await expect(importData(target.ctx, file, 'empty')).rejects.toThrow(
      'This account already has tasks; use merge instead.',
    );
    await expect(importData(target.ctx, { format: 'something-else' }, 'merge')).rejects.toThrow(/isn’t an export/);
    await expect(
      importData(createTestCore().ctx, { ...file, format: 'codemastery-todos-export' }, 'empty'),
    ).rejects.toThrow(/isn’t an export/); // the name before ADR 029 (ADR 090)
  });

  it('[EXP-02] [DATA-35] an import keeps when each task was made; a task row without the time is refused (ADR 090)', async () => {
    const source = createTestCore({ clock: testClock(Date.UTC(2026, 8, 20, 9, 0, 0)) });
    await source.task({ title: 'Old task' });
    const file = await exportData(source.ctx);
    const made = file.tables.task![0]!;
    expect(made.created_at).toMatch(/^2026-09-20T09:00/); // its own column ([DATA-35])

    // A week later, into a new account: the task still says when it was made.
    const created = async (f: unknown) => {
      const target = createTestCore({ clock: testClock() });
      await importData(target.ctx, f, 'empty');
      return (await queryTasks(target.ctx, await target.schema())).find((r) => r.title === 'Old task')!.created_at;
    };
    expect(await created(file)).toBe(made.created_at);
    const without = {
      ...file,
      tables: { ...file.tables, task: file.tables.task!.map(({ created_at: _, ...r }) => r) },
    };
    await expect(created(without)).rejects.toThrow('Task “Old task”: It has no creation time.');
  });

  it('[EXP-02] importing into a new install restores edited built-in views over its fresh ones', async () => {
    const source = createTestCore({ clock: testClock(Date.UTC(2026, 8, 20, 9, 0, 0)) });
    await seedNewAccount(source.ctx);
    const inbox = builtinViewId(source.ctx, 'inbox');
    const s = await source.schema();
    const view = (await getView(source.ctx, inbox))!;
    await inTx(source.ctx, (tx) =>
      updateView(tx, source.ctx, s, {
        id: inbox,
        view: asChanged({ ...viewInputOf(view, s.filter), name: 'Capture' }),
      }),
    );
    await source.task({ title: 'Old task' });
    const file = await exportData(source.ctx);

    // A week later, a new install (its own fresh built-in views), then the import.
    const target = createTestCore({ clock: testClock() });
    await seedNewAccount(target.ctx);
    await importData(target.ctx, file, 'empty');
    expect((await getView(target.ctx, inbox))?.name).toBe('Capture');
  });

  it('[EXP-06] the import toast counts tasks, views and properties, not the rows the new account made for itself', async () => {
    const source = await populated(); // 2 tasks and 1 deleted, the built-in views, the fixture's properties
    const file = await exportData(source.ctx);
    const views = file.tables.view!.length;
    const target = createTestCore({ clock: testClock(Date.UTC(2026, 8, 28, 9, 0, 0)) }); // imports after the export
    await seedNewAccount(target.ctx); // a new install's own views, replaced by the file's
    const result = await importData(target.ctx, file, 'empty');
    expect(result.updated).toBe(views + 1); // and the home time zone the new account started with, the file's ([DATA-42])
    expect(importToastText(result)).toBe(
      `Imported 2 tasks, ${views} views and ${FIXTURE_PROPERTIES.length} properties`,
    );
    // A merge of the same file changes nothing.
    const merge = await importData(target.ctx, file, 'merge');
    expect(importToastText(merge)).toBe(`Merged: 0 added, 0 updated, ${merge.skipped} already up to date`);
    // Kinds with none are left out, except tasks; one of a kind is singular.
    const r = { mode: 'empty' as const, inserted: 0, updated: 0, skipped: 0, renamed: [] };
    expect(importToastText({ ...r, counts: { tasks: 1, views: 0, properties: 0 } })).toBe('Imported 1 task');
    expect(importToastText({ ...r, counts: { tasks: 0, views: 1, properties: 1 } })).toBe(
      'Imported 0 tasks, 1 view and 1 property',
    );
  });

  it('[EXP-08] text that isn’t JSON is no export: refused in core’s words, and nothing is imported (R-74)', async () => {
    const target = createTestCore();
    await expect(importText(target.ctx, '{"format": "cinnabar', 'merge')).rejects.toThrow(
      'This isn’t an export from this app (or it’s from a newer version).',
    );
    expect(await liveTasks(target)).toEqual([]);
  });

  it('[EXP-08] a file with a table this version doesn’t know is refused, naming it, and nothing is imported (R-173)', async () => {
    const source = await populated();
    const file = await exportData(source.ctx);
    const newer = { ...file, tables: { ...file.tables, task_link: [{ id: 'l1', from_id: 'a', to_id: 'b' }] } };
    const target = createTestCore();
    await expect(importData(target.ctx, newer, 'empty')).rejects.toThrow(
      'This file was exported by a newer version of Cinnabar (it has tables this version doesn’t know: task_link). Update the app, then import again.',
    );
    expect(await liveTasks(target)).toEqual([]);
  });

  it('[EXP-08] a table that isn’t a list of rows is no export: refused in core’s words, and nothing is imported (R-173)', async () => {
    const file = await exportData((await populated()).ctx);
    for (const task of [{ id: 't' }, ['not a row'], null]) {
      const target = createTestCore();
      await expect(
        importData(target.ctx, { ...file, tables: { ...file.tables, task: task as never } }, 'empty'),
      ).rejects.toThrow('This isn’t an export from this app (or it’s from a newer version).');
      expect(await liveTasks(target)).toEqual([]);
    }
  });

  it('[EXP-08] a file with a field this version doesn’t know is refused, and nothing is imported', async () => {
    const source = await populated();
    const file = await exportData(source.ctx);
    const task = file.tables.task![0]!;
    const newer = {
      ...file,
      tables: { ...file.tables, task: [{ ...task, colour: 'red' }, ...file.tables.task!.slice(1)] },
    };
    const target = createTestCore();
    await expect(importData(target.ctx, newer, 'empty')).rejects.toThrow(
      'This file was exported by a newer version of Cinnabar (it has fields this version doesn’t know: task.colour). Update the app, then import again.',
    );
    expect(await liveTasks(target)).toEqual([]);
  });

  it('[EXP-08] [DATA-23] a field this version doesn’t know, null in every row, holds nothing: left out, and the rest imported', async () => {
    const file = await exportData((await populated()).ctx);
    const blank = {
      ...file,
      tables: { ...file.tables, task: file.tables.task!.map((r) => ({ ...r, flavour: null })) },
    };
    const target = createTestCore();
    await importData(target.ctx, blank, 'empty');
    expect(await tasksIn(target.ctx)).toEqual(['Child', 'Project']);
    const held = { ...blank, tables: { ...blank.tables, task: [{ ...blank.tables.task![0]!, flavour: 'mint' }] } };
    const other = createTestCore();
    await expect(importData(other.ctx, held, 'empty')).rejects.toThrow(
      'This file was exported by a newer version of Cinnabar (it has fields this version doesn’t know: task.flavour). Update the app, then import again.',
    );
    expect(await liveTasks(other)).toEqual([]);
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
    expect((await exportData(target.ctx)).tables.task?.map((r) => r.id)).toEqual(
      expect.arrayContaining(file.tables.task!.map((r) => r.id)),
    );
  });

  it('[EXP-02] [DATA-40] a file from before multi-select rows (lists in task_prop, no task_option table) is imported, then moved to rows', async () => {
    const source = createTestCore();
    await addMockProperties(source);
    const s = await source.schema();
    const p = s.properties.find((x) => x.key === 'context')!;
    const [laptop, phone] = [optionId(s, 'context', 'Laptop'), optionId(s, 'context', 'Phone')];
    const task = await source.task({ title: 'Plan trip' });
    const file = await exportData(source.ctx);
    // The older file: no task_option table, the list in the task's task_prop row.
    delete (file.tables as Record<string, unknown>).task_option;
    file.tables.task_prop = [
      ...(file.tables.task_prop ?? []),
      {
        id: taskPropId(source.ctx, task, p.id),
        task_id: task,
        property_id: p.id,
        value: JSON.stringify([phone, laptop]),
        isDeleted: 0,
      },
    ];
    const target = createTestCore();
    await importData(target.ctx, file, 'empty');
    await maintenance(target.ctx); // as the app runs it after the import's change
    const [row] = await queryTasks(target.ctx, await loadSchema(target.ctx), { ids: [task] });
    expect(row?.context).toEqual([laptop, phone]);
    expect(
      (await storedRows(target, 'task_option', { task_id: task }))
        .filter((r) => r.isDeleted !== 1)
        .map((r) => r.option_id)
        .sort(),
    ).toEqual([laptop, phone].sort());
    expect((await storedRows(target, 'task_prop', { task_id: task, property_id: p.id }))[0]?.value).toBeNull();
  });

  it('[EXP-04] export reads only the local database (works offline)', async () => {
    const t = await populated();
    const offline = {
      ...t.ctx,
      storage: {
        ...t.storage,
        onChange: () => {
          throw new Error('no network');
        },
      },
    };
    const file = await exportData(offline);
    expect(file.tables.task?.length).toBe(3);
  });

  it('[EXP-05] export includes deleted rows; merge only overwrites with newer rows', async () => {
    const source = await populated();
    const file = await exportData(source.ctx);
    expect(file.tables.task?.find((r) => r.title === 'Deleted one')?.isDeleted).toBe(1);
    const target = createTestCore({ clock: testClock(NOON) }); // imports after the export
    await importData(target.ctx, file, 'empty');
    const project = file.tables.task!.find((r) => r.title === 'Project')!;
    // A newer local edit wins over the (older) exported row.
    await writtenElsewhere(target, 'task', String(project.id), { title: 'Project (renamed later)' });
    const merge = await importData(target.ctx, file, 'merge');
    expect(merge.updated).toBe(0);
    expect((await getTask(target.ctx, await target.schema(), String(project.id)))!.title).toBe(
      'Project (renamed later)',
    );
    // A newer exported row wins over an older local one.
    const newer = {
      ...file,
      tables: {
        ...file.tables,
        task: file.tables.task!.map((r) =>
          r.id === project.id ? { ...r, title: 'From export', updatedAt: '2099-01-01T00:00:00.000Z' } : r,
        ),
      },
    };
    expect((await importData(target.ctx, newer, 'merge')).updated).toBe(1);
    expect((await getTask(target.ctx, await target.schema(), String(project.id)))!.title).toBe('From export');
  });

  it('[EXP-07] an import is one undo step: Undo removes what it added and puts back what it replaced; Redo imports it again', async () => {
    const source = await populated();
    const file = await exportData(source.ctx);
    const target = createTestCore();
    await seedNewAccount(target.ctx);
    const before = await exportData(target.ctx);
    const undo = new UndoStack();
    await importData(target.ctx, file, 'empty', undo);
    expect(undo.nextUndo).toBe(`Imported 2 tasks, 7 views and ${FIXTURE_PROPERTIES.length} properties`); // [EXP-06]'s text is the undo label
    expect(await tasksIn(target.ctx)).toEqual(['Child', 'Project']);
    await undoOn(target.ctx, undo, 'edit.undo');
    expect(await tasksIn(target.ctx)).toEqual([]);
    const live = (f: typeof file) =>
      Object.fromEntries(
        Object.entries(f.tables).map(([k, rows]) => [
          k,
          (rows ?? [])
            .filter((r) => r.isDeleted !== 1)
            .map((r) => r.id)
            .sort(),
        ]),
      );
    expect(live(await exportData(target.ctx))).toEqual(live(before)); // the built-in views it replaced are back
    await undoOn(target.ctx, undo, 'edit.redo');
    expect(await tasksIn(target.ctx)).toEqual(['Child', 'Project']);
  });

  it('[EXP-07] [CMD-16] an edit, then a merge over the same task, then Undo twice: first the task as before the import, then as before the edit', async () => {
    const source = await populated();
    const file = await exportData(source.ctx);
    const target = createTestCore({ clock: testClock(NOON) });
    const undo = new UndoStack();
    await importData(target.ctx, file, 'empty', undo);
    const project = String(file.tables.task!.find((r) => r.title === 'Project')!.id);
    await registry.run('task.rename', commandContext(target, { undo, selection: [project] }).ctx, {
      title: 'Renamed here',
    });
    const newer = {
      ...file,
      tables: {
        ...file.tables,
        task: file.tables.task!.map((r) =>
          r.id === project ? { ...r, title: 'From the file', updatedAt: '2099-01-01T00:00:00.000Z' } : r,
        ),
      },
    };
    await importData(target.ctx, newer, 'merge', undo);
    const title = async () => (await getTask(target.ctx, await target.schema(), project))!.title;
    expect(await title()).toBe('From the file');
    await undoOn(target.ctx, undo, 'edit.undo');
    expect(await title()).toBe('Renamed here');
    await undoOn(target.ctx, undo, 'edit.undo');
    expect(await title()).toBe('Project');
  });

  it('[EXP-02] [EXP-07] after undoing an import into an empty account, the same import into it works again', async () => {
    const source = await populated();
    const file = await exportData(source.ctx);
    const target = createTestCore();
    const undo = new UndoStack();
    await importData(target.ctx, file, 'empty', undo);
    await undoOn(target.ctx, undo, 'edit.undo');
    await importData(target.ctx, file, 'empty', undo); // its rows are deleted now: the account counts as empty
    expect(await tasksIn(target.ctx)).toEqual(['Child', 'Project']);
  });

  it('[EXP-05] [EXP-07] merging a file again after undoing its merge brings its rows back: a row whose creation was undone counts as missing (ADR 080 decision 7)', async () => {
    const source = await populated();
    const file = await exportData(source.ctx);
    const target = createTestCore({ clock: testClock(NOON) }); // later than the file: the undone rows are newer
    await seedNewAccount(target.ctx);
    await target.task({ title: 'Mine' });
    const undo = new UndoStack();
    await importData(target.ctx, file, 'merge', undo);
    await undoOn(target.ctx, undo, 'edit.undo');
    expect(await tasksIn(target.ctx)).toEqual(['Mine']);
    const again = await importData(target.ctx, file, 'merge', undo);
    expect(await tasksIn(target.ctx)).toEqual(['Child', 'Mine', 'Project']);
    expect(again.inserted).toBeGreaterThanOrEqual(2 + FIXTURE_PROPERTIES.length); // the tasks and the properties, missing again
    expect((await loadSchema(target.ctx)).properties.map((p) => p.key).sort()).toEqual(
      FIXTURE_PROPERTIES.map((p) => p.key).sort(),
    );
    const marked = (await storedRows(target, 'task')).filter((r) => r.creation_undone === 1);
    expect(marked).toEqual([]);
    // That merge revived stored rows; undoing it removes them again, and a third merge brings them back (review F3).
    await undoOn(target.ctx, undo, 'edit.undo');
    expect(await tasksIn(target.ctx)).toEqual(['Mine']);
    await importData(target.ctx, file, 'merge', undo);
    expect(await tasksIn(target.ctx)).toEqual(['Child', 'Mine', 'Project']);
  });

  it('[EXP-05] a row brought back after its creation was undone is like any other: an older file’s merge doesn’t overwrite it (ADR 089)', async () => {
    const t = createTestCore();
    const task = await t.task({ title: 'Plan trip' });
    const step = await inTx(t.ctx, (tx) => addTagTx(tx, t.ctx, task, 'work'));
    await revert(t.ctx, step);
    const file = await exportData(t.ctx); // the tag's row: deleted, its creation undone
    await inTx(t.ctx, (tx) => addTagTx(tx, t.ctx, task, 'work'));
    await importData(t.ctx, file, 'merge');
    expect((await queryTasks(t.ctx, await loadSchema(t.ctx), { ids: [task] }))[0]?.tags).toEqual(['work']);
  });

  it('[CMD-17] redo clears the mark an undone creation leaves, and undo sets it (ADR 080 decision 7)', async () => {
    const t = createTestCore();
    const undo = new UndoStack();
    await registry.run('task.new', commandContext(t, { undo }).ctx, { title: 'Call mum' });
    const [created] = await liveTasks(t);
    const mark = async () => (await storedRows(t, 'task', { id: created!.id }))[0]!.creation_undone;
    await undoOn(t.ctx, undo, 'edit.undo');
    expect(await mark()).toBe(1);
    await undoOn(t.ctx, undo, 'edit.redo');
    expect(await mark()).toBeNull();
  });

  it('[EXP-06] [EXP-07] a merge that changes nothing still says so, and records no undo step', async () => {
    const source = await populated();
    const file = await exportData(source.ctx);
    const target = createTestCore({ clock: testClock(NOON) }); // imports after the export
    const undo = new UndoStack();
    await importData(target.ctx, file, 'empty', undo);
    const steps = undo.version;
    const again = await importData(target.ctx, file, 'merge', undo);
    expect(again).toMatchObject({ inserted: 0, updated: 0 });
    expect(importToastText(again)).toMatch(/^Merged: 0 added, 0 updated, \d+ already up to date$/);
    expect(undo.version).toBe(steps);
  });

  // The lowest and the highest ids an id can be, in the order (`ordinal`) that picks which twin keeps the key: `-` is the
  // first of the id alphabet and `z` the last, so an account's random id falls between them (an id starting with `-`
  // sorts below '000…', 1 in 64 of them, which made the all-zero id a flaky "lowest").
  const LOWEST_ID = '-'.repeat(22);
  const HIGHEST_ID = 'z'.repeat(22);

  /** An account with the fixture's properties, and a file of another's `priority` alone, under `id`. */
  async function twinPriority(id: string) {
    const account = createTestCore();
    await addMockProperties(account);
    const elsewhere = createTestCore();
    await addMockProperties(elsewhere);
    const file = await exportData(elsewhere.ctx);
    const priority = file.tables.property_def!.find((r) => r.key === 'priority')!;
    const tables = { property_def: [{ ...priority, id }] };
    return { account, text: JSON.stringify({ ...file, tables }) };
  }
  const properties = async (ctx: CoreContext) =>
    (await loadSchema(ctx)).properties
      .filter((p) => p.key.startsWith('priority'))
      .map((p) => [p.id, p.key, p.name])
      .sort();

  it('[DATA-39] [EXP-06] [EXP-07] a merge bringing a property the account has: the file’s, with the higher id, renamed in the import’s own step; one toast says so; Undo reverts both', async () => {
    const { account, text } = await twinPriority(HIGHEST_ID);
    const ours = (await properties(account.ctx))[0]![0]!;
    const undo = new UndoStack();
    const result = await importText(account.ctx, text, 'merge', undo);
    expect(await properties(account.ctx)).toEqual([
      [ours, 'priority', 'Priority'],
      [HIGHEST_ID, 'priority_2', 'Priority (2)'],
    ]);
    expect(importToastText(result)).toBe(
      'Merged: 1 added, 0 updated, 0 already up to date. “Priority” was already here: the file’s is now “Priority (2)”.',
    );
    expect((await maintenance(account.ctx)).keys).toEqual([]); // nothing left for the repair, so no second toast
    await undoOn(account.ctx, undo, 'edit.undo');
    expect(await properties(account.ctx)).toEqual([[ours, 'priority', 'Priority']]);
  });

  it('[DATA-39] [EXP-06] [EXP-07] when the account’s own has the higher id, it is the one renamed, in the same step, and the toast says “this account’s”; Undo gives its key back', async () => {
    const { account, text } = await twinPriority(LOWEST_ID);
    const ours = (await properties(account.ctx))[0]![0]!;
    const undo = new UndoStack();
    const result = await importText(account.ctx, text, 'merge', undo);
    expect(await properties(account.ctx)).toEqual([
      [LOWEST_ID, 'priority', 'Priority'],
      [ours, 'priority_2', 'Priority (2)'],
    ]);
    expect(importToastText(result)).toMatch(/“Priority” was already here: this account’s is now “Priority \(2\)”\.$/);
    await undoOn(account.ctx, undo, 'edit.undo');
    expect(await properties(account.ctx)).toEqual([[ours, 'priority', 'Priority']]);
  });

  it('[DATA-39] [EXP-05] a file holding an older copy of the account’s own twin: that copy is skipped, so the account’s row is the one renamed', async () => {
    const { account, text } = await twinPriority(LOWEST_ID);
    const ours = (await properties(account.ctx))[0]![0]!;
    const own = (await exportData(account.ctx)).tables.property_def!.find((r) => r.id === ours)!; // as old as the stored row
    const file = JSON.parse(text) as { tables: { property_def: unknown[] } };
    file.tables.property_def.push(own);
    const result = await importText(account.ctx, JSON.stringify(file), 'merge');
    expect(await properties(account.ctx)).toEqual([
      [LOWEST_ID, 'priority', 'Priority'],
      [ours, 'priority_2', 'Priority (2)'],
    ]);
    expect(importToastText(result)).toMatch(/“Priority” was already here: this account’s is now “Priority \(2\)”\.$/);
    expect((await maintenance(account.ctx)).keys).toEqual([]);
  });

  it('[DATA-39] [EXP-06] a file that holds a key twice itself: the toast says so, not that it was already here', async () => {
    const { text } = await twinPriority(LOWEST_ID);
    const file = JSON.parse(text) as { tables: { property_def: Record<string, unknown>[] } };
    file.tables.property_def.push({ ...file.tables.property_def[0], id: HIGHEST_ID });
    const empty = createTestCore();
    const result = await importText(empty.ctx, JSON.stringify(file), 'merge');
    expect(importToastText(result)).toMatch(
      /The file has “Priority” more than once: the file’s other is now “Priority \(2\)”\.$/,
    );
  });
});
