// [CMD-52] ADR 151: the palette's Inbox and Someday commands, each on the selected tasks' own value.
import { describe, expect, it } from 'vitest';
import { NOTHING_LOADED } from '../property-for-p';
import { commandContext, readTask, testCore } from '../testing';
import { createDefaultRegistry } from './defaults';
import { selectionInInbox } from './flags';
import type { CommandContext } from './registry';

describe('Inbox and Someday from the palette', () => {
  it('[CMD-52] six commands, offered with a selection: yes, no and as parent for each; each sets the own value, undoably', async () => {
    const t = await testCore();
    const trip = await t.task({ title: 'Trip', someday: true });
    const pack = await t.task({ title: 'Pack', parentId: trip });
    const registry = createDefaultRegistry();
    const { ctx } = commandContext(t, { selection: [pack] });
    const titles = (c: CommandContext) =>
      registry
        .forPalette(c)
        .map((x) => registry.titleOf(x.id, NOTHING_LOADED))
        .filter((x) => /^(Inbox|Someday):/.test(x));
    expect(titles(ctx)).toEqual([
      'Inbox: yes',
      'Inbox: no',
      'Inbox: as parent',
      'Someday: yes',
      'Someday: no',
      'Someday: as parent',
    ]);
    expect(titles({ ...ctx, selection: [] })).toEqual([]);

    const own = async () => (await readTask(t, pack)).someday__own;
    await registry.run('task.somedayNo', ctx, undefined);
    expect([await own(), (await readTask(t, pack)).someday]).toEqual([false, false]);
    await registry.run('task.somedayFollow', ctx, undefined);
    expect([await own(), (await readTask(t, pack)).someday]).toEqual([null, true]); // follows Trip again
    await registry.run('task.inboxYes', ctx, undefined);
    expect((await readTask(t, pack)).inbox).toBe(true);
    await registry.run('task.inboxNo', ctx, undefined); // as Mark processed
    expect((await readTask(t, pack)).inbox__own).toBe(false);
    expect(ctx.undo.canUndo).toBe(true);
  });

  it('[CMD-18] ADR 195: Mark processed is offered while a selected task is in the Inbox by its field, or when that isn’t known; Inbox: no always', async () => {
    const t = await testCore();
    const registry = createDefaultRegistry();
    const { ctx } = commandContext(t, { selection: [await t.task({ title: 'Call' })] });
    const offered = (inboxSelected?: boolean) =>
      registry
        .forPalette(inboxSelected === undefined ? ctx : { ...ctx, inboxSelected })
        .map((c) => c.id)
        .filter((id) => id === 'task.markProcessed' || id === 'task.inboxNo');
    expect(offered(true)).toEqual(['task.markProcessed', 'task.inboxNo']);
    expect(offered(false)).toEqual(['task.inboxNo']);
    expect(offered()).toEqual(['task.markProcessed', 'task.inboxNo']); // unknown: the agent, or a task not loaded
  });

  it('[CMD-18] ADR 195: the selection is in the Inbox when one task’s effective inbox is yes; not, when every one is loaded and none is; else unknown', () => {
    const rows = new Map([
      ['a', { inbox: false }],
      ['b', { inbox: true }],
      ['c', { inbox: false }],
    ]);
    const rowOf = (id: string) => rows.get(id);
    expect(selectionInInbox(['a', 'b'], rowOf)).toBe(true);
    expect(selectionInInbox(['a', 'c'], rowOf)).toBe(false);
    expect(selectionInInbox(['a', 'gone'], rowOf)).toBeUndefined(); // not loaded
    expect(selectionInInbox(['gone', 'b'], rowOf)).toBe(true); // one known in the Inbox is enough
    expect(selectionInInbox([], rowOf)).toBe(false);
  });
});
