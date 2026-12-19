// [CMD-64] ADR 144 Amendment 1: *Copy link*, a command that copies: its text the one selected task's app address, read from
// the context it is given; its run says so and changes nothing.
import { describe, expect, it } from 'vitest';
import { commandContext, storedRows, testCore } from '../testing';
import { createDefaultRegistry } from './defaults';
import { LINK_COPIED } from './links';
import { notCopiedText } from './registry';
import { toastFor } from './toasts';
import { toastWordsFor } from './toast-words';

const registry = createDefaultRegistry();

describe('[CMD-64] Copy link', () => {
  it('[CMD-64] copies the one selected task’s app address; offered for exactly one, by ⌥C while no field is edited, in the palette', async () => {
    const t = await testCore();
    const id = await t.task({ title: 'Plan trip' });
    const { ctx } = commandContext(t);
    const command = registry.get('task.copyLink')!;
    expect(command.copies?.({ ...ctx, selection: [id] })).toBe(`cinnabar://task/${id}`);
    expect(command.copies?.({ ...ctx, selection: [] })).toBeNull();
    const offered = (selection: string[], editing = false) =>
      registry.available({ ...ctx, selection, editing }).some((c) => c.id === 'task.copyLink');
    expect([offered([]), offered([id]), offered([id, id])]).toEqual([false, true, false]);
    expect(registry.keyOf('task.copyLink', 'mac')).toBe('⌥C');
    expect(registry.keyOf('task.copyLink', 'other')).toBe('Alt+C');
    expect(registry.commandForKeys('Alt+C', { ...ctx, selection: [id], editing: true })).toBeUndefined();
    expect(registry.forPalette({ ...ctx, selection: [id] }).some((c) => c.id === 'task.copyLink')).toBe(true);
    expect(
      registry
        .all()
        .filter((c) => c.copies)
        .map((c) => c.id),
    ).toEqual(['task.copyLink']); // the one so far
  });

  it('[CMD-64] its run says “Link copied”, with no Undo, and writes nothing', async () => {
    const t = await testCore();
    const id = await t.task({ title: 'Plan trip' });
    const { ctx } = commandContext(t);
    const before = JSON.stringify(await storedRows(t, 'task'));
    const events = await registry.run('task.copyLink', { ...ctx, selection: [id] });
    expect(toastFor(events, toastWordsFor(t.ctx.clock, null))).toEqual({ message: LINK_COPIED, undo: false });
    expect(LINK_COPIED).toBe('Link copied');
    expect(JSON.stringify(await storedRows(t, 'task'))).toBe(before);
  });

  it('[CMD-64] a copy not made says so, with the key to press again as shown, or without one', () => {
    expect(notCopiedText('⌥C')).toBe('Not copied: press ⌥C again');
    expect(notCopiedText(undefined)).toBe('Not copied: try again');
  });
});
