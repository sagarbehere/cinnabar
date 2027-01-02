import type { ArgsOf, CommandArgs, CommandId } from './commands/args';
import { parseFilter, type Filter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { createDefaultRegistry } from './commands/defaults';
import type { CommandContext, CommandEvent } from './commands/registry';
import { UndoStack } from './commands/undo';
import { rankTags, splitTags, tagChoices, tagsToAdd, tagUsage, viewsMentioningTag } from './tags';
import { inTx } from './tx';
import { addTagTx, tagsOf } from './task-tags';
import { deleteTaskTx } from './trash';
import { commandContext, createTestCore, type TestCore } from './testing';
import { seedNewAccount } from './views';
import { createView } from './operations/views';
import { deleteTag, renameTag } from './operations/tags';

function commands(t: TestCore) {
  const registry = createDefaultRegistry();
  const events: CommandEvent[] = [];
  const undo = new UndoStack();
  const ctx = (selection: string[] = []): CommandContext => commandContext(t, { undo, selection }).ctx;
  const labels = () => events.flatMap((e) => (e.type === 'undoable' ? [e.label] : []));
  const run = async <K extends CommandId>(id: K, args: CommandArgs[K], selection?: string[]) =>
    events.push(...(await registry.run(id, ctx(selection), ...([args] as ArgsOf<K>))));
  return { run, undo, labels };
}

describe('what a tag may contain', () => {
  it('[DATA-38] a tag is one word: no space, comma, bracket, & | ! # or quote', async () => {
    // What a tag may contain is filter's (`literals.test.ts`); here, that core refuses it.
    const t = createTestCore();
    const id = await t.task({ title: 'x' });
    await expect(inTx(t.ctx, (tx) => addTagTx(tx, t.ctx, id, 'deep work'))).rejects.toThrow(
      'A tag can’t contain a space.',
    );
    await expect(inTx(t.ctx, (tx) => addTagTx(tx, t.ctx, id, 'a&b'))).rejects.toThrow('A tag can’t contain “&”.');
    await expect(t.task({ title: 'y', tags: ['calls, email'] })).rejects.toThrow('A tag can’t contain “,”.');
    await inTx(t.ctx, (tx) => addTagTx(tx, t.ctx, id, '##Work'));
    expect(await tagsOf(t.ctx, id)).toEqual(['work']);
  });
});

describe('the tag picker', () => {
  it('[CMD-34] a space or a comma separates tags; a leading # is dropped', () => {
    expect(splitTags('work home')).toEqual(['work', 'home']);
    expect(splitTags('#Work, #home,,calls ')).toEqual(['work', 'home', 'calls']);
    expect(splitTags('  ')).toEqual([]);
  });

  const TAGS = ['calls', 'deep-work', 'homework', 'network', 'work', 'workshop'];

  it('[CMD-34] existing tags with the word: spelt so first, then starting with it, then the rest', () => {
    expect(rankTags('wor', TAGS)).toEqual(['work', 'workshop', 'deep-work', 'homework', 'network']);
    expect(rankTags('work', TAGS)[0]).toBe('work');
    expect(rankTags('zzz', TAGS)).toEqual([]);
  });

  it('[CMD-34] one word offers its tags and "Create" unless one is spelt so; Enter takes the first, so a prefix completes', () => {
    expect(tagChoices('wor', TAGS)).toEqual({
      kind: 'tags',
      tags: ['work', 'workshop', 'deep-work', 'homework', 'network'],
      create: 'wor',
    });
    expect(tagChoices('#Work', TAGS)).toEqual({
      kind: 'tags',
      tags: ['work', 'workshop', 'deep-work', 'homework', 'network'],
    });
    expect(tagChoices('zzz', TAGS)).toEqual({ kind: 'tags', tags: [], create: 'zzz' });
    expect(tagChoices('', [...TAGS].reverse())).toEqual({ kind: 'tags', tags: TAGS });
    expect(tagChoices('a&b', TAGS)).toEqual({ kind: 'invalid', problem: '“&”' });
  });

  it('[CMD-34] several words add each one’s best existing tag, else the word; one that can’t be a tag stops it', () => {
    expect(tagsToAdd(['wor', 'call', 'new'], TAGS)).toEqual({ tags: ['work', 'calls', 'new'] });
    expect(tagChoices('wor, call #new', TAGS)).toEqual({ kind: 'add', tags: ['work', 'calls', 'new'] });
    expect(tagChoices('work work', TAGS)).toEqual({ kind: 'add', tags: ['work'] });
    expect(tagChoices('work a(b', TAGS)).toEqual({ kind: 'invalid', problem: '“(”' });
  });

  it('[CMD-34] several tags typed at once are added to every selected task, never removed', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a', tags: ['work'] });
    const b = await t.task({ title: 'b' });
    const c = commands(t);
    await c.run('task.setTags', { add: ['work', 'home'] }, [a, b]);
    expect(await tagsOf(t.ctx, a)).toEqual(['home', 'work']);
    expect(await tagsOf(t.ctx, b)).toEqual(['home', 'work']);
    await c.undo.undo(t.ctx);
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
    await c.undo.undo(t.ctx);
    expect(await tagsOf(t.ctx, a)).toEqual(['calls', 'wrk']);
    expect(await tagsOf(t.ctx, trashed)).toEqual(['wrk']);
  });

  it('[UI-72] a long tag is cut short in what its steps say: a rename, a deletion, a tag that exists now', async () => {
    const t = createTestCore();
    const [from, to] = ['a'.repeat(60), 'b'.repeat(60)];
    const [cutFrom, cutTo] = [`#${'a'.repeat(30)}…`, `#${'b'.repeat(30)}…`];
    await t.task({ title: 'a', tags: [from] });
    await t.task({ title: 'b', tags: [to] });
    const c = commands(t);
    await expect(c.run('tag.rename', { from, to, merge: false })).rejects.toThrow(
      `${cutTo} exists now. Press Merge to merge into it.`,
    );
    await c.run('tag.rename', { from, to, merge: true });
    await c.run('tag.delete', { tag: to });
    expect(c.labels()).toEqual([`Renamed ${cutFrom} to ${cutTo} · 1 task`, `Deleted ${cutTo} from 2 tasks`]);
  });

  it('[UI-65] the rename command merges only when asked; a tag that appeared meanwhile writes nothing and says so', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a', tags: ['wrk'] });
    await t.task({ title: 'b', tags: ['work'] });
    const c = commands(t);
    // ADR 077 R10: the panel offered a plain rename, but #work exists by the time it runs (from sync).
    await expect(c.run('tag.rename', { from: 'wrk', to: 'work', merge: false })).rejects.toThrow(
      '#work exists now. Press Merge to merge into it.',
    );
    expect(await tagsOf(t.ctx, a)).toEqual(['wrk']);
    expect(c.undo.canUndo).toBe(false);
    await c.run('tag.rename', { from: 'wrk', to: 'work', merge: true });
    expect(await tagsOf(t.ctx, a)).toEqual(['work']);
    expect(c.labels()).toEqual(['Renamed #wrk to #work · 1 task']);
  });

  it('[UI-65] a new name is checked ([DATA-38])', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a', tags: ['work'] });
    await expect(
      inTx(t.ctx, async (tx) => void (await renameTag(tx, t.ctx, { from: 'work', to: 'my work' }))),
    ).rejects.toThrow('A tag can’t contain a space.');
    expect(await tagsOf(t.ctx, a)).toEqual(['work']);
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
    await c.undo.undo(t.ctx);
    expect(await tagsOf(t.ctx, a)).toEqual(['calls', 'work']);
    await inTx(t.ctx, (tx) => deleteTag(tx, t.ctx, { tag: 'calls' }));
    expect(await tagUsage(t.ctx)).toEqual([{ tag: 'work', tasks: 1, done: 0 }]);
  });

  it('[UI-65] lists the views whose filter or drop rules mention a tag; renaming leaves them alone', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    const s = await t.schema();
    const base = {
      sort: { kind: 'manual' as const },
      group_by: null,
      chip_props: [],
      pinned: true,
      sidebar_group_id: null,
    };
    const f = (text: string): Filter => {
      const r = parseFilter(text, s.filter);
      if (!r.ok) throw new Error(r.error.message);
      return r.filter;
    };
    await inTx(t.ctx, async (tx) => {
      await createView(tx, t.ctx, s, { ...base, name: 'Work', filter: f('#work & open'), drop_rules: [] });
      await createView(tx, t.ctx, s, {
        ...base,
        name: 'Either',
        filter: f('tags has_any [calls, work]'),
        drop_rules: [],
      });
      await createView(tx, t.ctx, s, {
        ...base,
        name: 'Filing',
        filter: f('open'),
        drop_rules: [{ field: 'tags', action: 'add', value: 'work' }],
      });
      await createView(tx, t.ctx, s, { ...base, name: 'Titles', filter: f('title contains "work"'), drop_rules: [] });
    });
    expect((await viewsMentioningTag(t.ctx, 'work')).map((v) => v.name).sort()).toEqual(['Either', 'Filing', 'Work']);
    await t.task({ title: 'a', tags: ['work'] });
    await inTx(t.ctx, async (tx) => void (await renameTag(tx, t.ctx, { from: 'work', to: 'job' })));
    expect((await viewsMentioningTag(t.ctx, 'work')).map((v) => v.name).sort()).toEqual(['Either', 'Filing', 'Work']);
  });
});
