import { parseFilter, type Filter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { createDefaultRegistry } from './commands/defaults';
import type { CommandContext, CommandEvent } from './commands/registry';
import { UndoStack } from './commands/undo';
import { loadSchema } from './query';
import { deleteTagTx, renameTagTx, splitTags, tagUsage, viewsMentioningTag } from './tags';
import { addTagTx, deleteTaskTx, inTx, tagProblem, tagsOf, taskTagId } from './tasks';
import { createTestCore, type TestCore } from './testing';
import { createViewTx, ensureBuiltinViews } from './views';

/** A tag made before [DATA-38], written the way the app used to write it. */
const legacyTag = (t: TestCore, taskId: string, tag: string) =>
  inTx(t.ctx, (tx) => tx.upsert('task_tag', taskTagId(t.ctx, taskId, tag), { task_id: taskId, tag, isDeleted: 0 }));

function commands(t: TestCore) {
  const registry = createDefaultRegistry();
  const events: CommandEvent[] = [];
  const undo = new UndoStack();
  const ctx = (selection: string[] = []): CommandContext => ({
    core: t.ctx, undo, selection, editing: false, schema: () => loadSchema(t.ctx),
  });
  const labels = () => events.flatMap((e) => (e.type === 'undoable' ? [e.label] : []));
  const run = async (id: string, args: unknown, selection?: string[]) => events.push(...(await registry.run(id, ctx(selection), args)));
  return { run, undo, labels };
}

describe('what a tag may contain', () => {
  it('[DATA-38] a tag is one word: no space, comma, bracket, & | ! # or quote', async () => {
    expect(tagProblem('work')).toBeNull();
    expect(tagProblem('#Deep-Work')).toBeNull();
    expect(tagProblem('a.b/c:d_é')).toBeNull();
    expect(tagProblem('deep work')).toBe('a space');
    for (const c of [',', '(', ')', '&', '|', '!', '#', '[', ']', '"']) expect(tagProblem(`a${c}b`)).toBe(`“${c}”`);

    const t = createTestCore();
    const id = await t.task({ title: 'x' });
    await expect(inTx(t.ctx, (tx) => addTagTx(tx, t.ctx, id, 'deep work'))).rejects.toThrow('A tag can’t contain a space.');
    await expect(inTx(t.ctx, (tx) => addTagTx(tx, t.ctx, id, 'a&b'))).rejects.toThrow('A tag can’t contain “&”.');
    await expect(t.task({ title: 'y', tags: ['calls, email'] })).rejects.toThrow('A tag can’t contain “,”.');
    await inTx(t.ctx, (tx) => addTagTx(tx, t.ctx, id, '##Work'));
    expect(await tagsOf(t.ctx, id)).toEqual(['work']);
  });

  it('[DATA-38] a tag made before the rule keeps working while some task has it', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a' });
    const b = await t.task({ title: 'b' });
    await legacyTag(t, a, 'deep work');
    await inTx(t.ctx, (tx) => addTagTx(tx, t.ctx, b, 'deep work'));
    expect(await tagsOf(t.ctx, b)).toEqual(['deep work']);
  });
});

describe('the tag picker', () => {
  it('[CMD-34] a space or a comma separates tags; a leading # is dropped', () => {
    expect(splitTags('work home')).toEqual(['work', 'home']);
    expect(splitTags('#Work, #home,,calls ')).toEqual(['work', 'home', 'calls']);
    expect(splitTags('  ')).toEqual([]);
  });

  it('[CMD-34] several tags typed at once are added to every selected task, never removed', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a', tags: ['work'] });
    const b = await t.task({ title: 'b' });
    const c = commands(t);
    await c.run('task.setTags', { add: ['work', 'home'] }, [a, b]);
    expect(await tagsOf(t.ctx, a)).toEqual(['home', 'work']);
    expect(await tagsOf(t.ctx, b)).toEqual(['home', 'work']);
    await c.undo.undo(t.storage);
    expect(await tagsOf(t.ctx, a)).toEqual(['work']);
    expect(await tagsOf(t.ctx, b)).toEqual([]);
  });
});

describe('Settings → Tags', () => {
  it('[UI-65] lists every tag of a task outside the Trash, with how many tasks have it and how many are done', async () => {
    const t = createTestCore();
    await t.task({ title: 'a', tags: ['work', 'calls'] });
    await t.task({ title: 'b', tags: ['work'], status: 'done' });
    const gone = await t.task({ title: 'c', tags: ['work', 'old'] });
    await inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, gone));
    expect(await tagUsage(t.ctx)).toEqual([
      { tag: 'calls', tasks: 1, done: 0 },
      { tag: 'work', tasks: 2, done: 1 },
    ]);
  });

  it('[UI-65] renaming a tag renames it on every task, the Trash included; the toast names it', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a', tags: ['wrk', 'calls'] });
    const b = await t.task({ title: 'b', tags: ['wrk'] });
    const trashed = await t.task({ title: 'c', tags: ['wrk'] });
    await inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, trashed));
    const c = commands(t);
    await c.run('tag.rename', { from: 'wrk', to: '#Work' });
    expect(await tagsOf(t.ctx, a)).toEqual(['calls', 'work']);
    expect(await tagsOf(t.ctx, b)).toEqual(['work']);
    expect(await tagsOf(t.ctx, trashed)).toEqual(['work']);
    expect(c.labels()).toEqual(['Renamed #wrk to #work · 2 tasks']);
    await c.undo.undo(t.storage);
    expect(await tagsOf(t.ctx, a)).toEqual(['calls', 'wrk']);
    expect(await tagsOf(t.ctx, trashed)).toEqual(['wrk']);
  });

  it('[UI-65] renaming into an existing tag merges them: each task has it once', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a', tags: ['wrk', 'work'] });
    const b = await t.task({ title: 'b', tags: ['wrk'] });
    await inTx(t.ctx, (tx) => renameTagTx(tx, t.ctx, 'wrk', 'work'));
    expect(await tagsOf(t.ctx, a)).toEqual(['work']);
    expect(await tagsOf(t.ctx, b)).toEqual(['work']);
    expect(await tagUsage(t.ctx)).toEqual([{ tag: 'work', tasks: 2, done: 0 }]);
  });

  it('[UI-65] a new name is checked ([DATA-38]); a tag made before the rule can be renamed to one that follows it', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a', tags: ['work'] });
    await legacyTag(t, a, 'deep work');
    await expect(inTx(t.ctx, (tx) => renameTagTx(tx, t.ctx, 'work', 'my work'))).rejects.toThrow('A tag can’t contain a space.');
    expect(await tagsOf(t.ctx, a)).toEqual(['deep work', 'work']);
    await inTx(t.ctx, (tx) => renameTagTx(tx, t.ctx, 'deep work', 'deep-work'));
    expect(await tagsOf(t.ctx, a)).toEqual(['deep-work', 'work']);
  });

  it('[UI-65] deleting a tag removes it from every task, the Trash included; undo brings it back', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a', tags: ['work', 'calls'] });
    const trashed = await t.task({ title: 'b', tags: ['work'] });
    await inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, trashed));
    const c = commands(t);
    await c.run('tag.delete', { tag: 'work' });
    expect(await tagsOf(t.ctx, a)).toEqual(['calls']);
    expect(await tagsOf(t.ctx, trashed)).toEqual([]);
    expect(c.labels()).toEqual(['Deleted #work from 1 task']);
    await c.undo.undo(t.storage);
    expect(await tagsOf(t.ctx, a)).toEqual(['calls', 'work']);
    await inTx(t.ctx, (tx) => deleteTagTx(tx, t.ctx, 'calls'));
    expect(await tagUsage(t.ctx)).toEqual([{ tag: 'work', tasks: 1, done: 0 }]);
  });

  it('[UI-65] lists the views whose filter or drop rules mention a tag; renaming leaves them alone', async () => {
    const t = createTestCore();
    await ensureBuiltinViews(t.ctx);
    const s = await t.schema();
    const base = { sort: { kind: 'manual' as const }, group_by: null, chip_props: [], pinned: true, sidebar_group_id: null };
    const f = (text: string): Filter => {
      const r = parseFilter(text, s.filter);
      if (!r.ok) throw new Error(r.error.message);
      return r.filter;
    };
    await inTx(t.ctx, async (tx) => {
      await createViewTx(tx, t.ctx, s, { ...base, name: 'Work', filter: f('#work & open'), drop_rules: [] });
      await createViewTx(tx, t.ctx, s, { ...base, name: 'Either', filter: f('tags has_any [calls, work]'), drop_rules: [] });
      await createViewTx(tx, t.ctx, s, { ...base, name: 'Filing', filter: f('open'), drop_rules: [{ field: 'tags', action: 'add', value: 'work' }] });
      await createViewTx(tx, t.ctx, s, { ...base, name: 'Titles', filter: f('title contains "work"'), drop_rules: [] });
    });
    expect((await viewsMentioningTag(t.ctx, 'work')).map((v) => v.name).sort()).toEqual(['Either', 'Filing', 'Work']);
    await t.task({ title: 'a', tags: ['work'] });
    await inTx(t.ctx, (tx) => renameTagTx(tx, t.ctx, 'work', 'job'));
    expect((await viewsMentioningTag(t.ctx, 'work')).map((v) => v.name).sort()).toEqual(['Either', 'Filing', 'Work']);
  });
});
