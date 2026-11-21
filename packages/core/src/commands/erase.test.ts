// [UI-93] [CMD-53] Erasing this device's data (ADR 176): the command asks first, its answer erases; the question's words.
import { describe, expect, it } from 'vitest';
import { eraseOffersExport, eraseQuestion } from '../erasing';
import { commandContext, testCore } from '../testing';
import { createDefaultRegistry } from './defaults';

describe('erasing this device’s data (ADR 176)', () => {
  it('[CMD-53] [UI-93] in the palette, syncing or not, with no key; it asks first, the answer runs it again, confirmed; destructive, no undo step', async () => {
    const registry = createDefaultRegistry();
    const { ctx, calls } = commandContext(await testCore());
    for (const syncing of [false, true])
      expect(registry.forPalette({ ...ctx, syncing }).map((c) => c.id)).toContain('data.erase');
    expect(registry.get('data.erase')?.keys).toBeUndefined();
    await registry.run('data.erase', ctx, undefined);
    await registry.run('data.erase', ctx, { confirmed: true });
    expect(calls).toEqual(['ask erase', 'erase']);
    expect(registry.get('data.erase')?.danger).toBe(true);
    expect(registry.titleOf('data.erase', ctx.loaded)).toBe('Erase this device’s data…');
    expect(ctx.undo.canUndo).toBe(false);
  });

  it('[UI-93] the question says where the tasks stay only while this device syncs', () => {
    const local = eraseQuestion(false);
    expect(local.message).toBe('Erase this device’s data?');
    expect(local.detail).toEqual([
      'Every task, view and setting on this device is removed, and it starts over with a new, empty account. This can’t be undone.',
    ]);
    expect(eraseQuestion(true).detail[1]).toBe(
      'Your tasks stay on your relay and your other devices; this device leaves that account. To join it again you need its recovery phrase.',
    );
    expect(local.erase).toBe('Erase');
  });

  it('[UI-93] Export first is offered unless the relay has every change: sync off, paused, syncing, or a problem', () => {
    expect((['off', 'paused', 'syncing', 'attention'] as const).map(eraseOffersExport)).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(eraseOffersExport('synced')).toBe(false);
  });
});
