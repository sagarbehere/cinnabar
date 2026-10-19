// [CMD-52] ADR 151: the palette's Inbox and Someday commands, each on the selected tasks' own value.
import { describe, expect, it } from 'vitest';
import { NOTHING_LOADED } from '../property-for-p';
import { loadSchema } from '../query';
import { readTask, testCore } from '../testing';
import { createDefaultRegistry } from './defaults';
import type { CommandContext } from './registry';
import { UndoStack } from './undo';

describe('Inbox and Someday from the palette', () => {
  it('[CMD-52] six commands, offered with a selection: yes, no and as parent for each; each sets the own value, undoably', async () => {
    const t = await testCore();
    const trip = await t.task({ title: 'Trip', someday: true });
    const pack = await t.task({ title: 'Pack', parentId: trip });
    const registry = createDefaultRegistry();
    const ctx: CommandContext = { core: t.ctx, undo: new UndoStack(), selection: [pack], editing: false, loaded: NOTHING_LOADED, schema: () => loadSchema(t.ctx) };
    const titles = (c: CommandContext) => registry.forPalette(c).map((x) => registry.titleOf(x.id, NOTHING_LOADED)).filter((x) => /^(Inbox|Someday):/.test(x));
    expect(titles(ctx)).toEqual(['Inbox: yes', 'Inbox: no', 'Inbox: as parent', 'Someday: yes', 'Someday: no', 'Someday: as parent']);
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
});
