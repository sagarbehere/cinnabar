// [UI-23] The sync commands (ADR 139): the dialog from the palette while this device doesn't sync; starting and joining go to the UI.
import { beforeEach, describe, expect, it } from 'vitest';
import { NOTHING_LOADED } from '../property-for-p';
import { loadSchema } from '../query';
import { testCore } from '../testing';
import { createDefaultRegistry } from './defaults';
import type { CommandContext, UiActions } from './registry';
import { UndoStack } from './undo';

const registry = createDefaultRegistry();
const calls: string[] = [];
let ctx: CommandContext;
beforeEach(async () => {
  const t = await testCore();
  calls.length = 0;
  const ui = {
    openSyncSetup: () => void calls.push('dialog'),
    startSync: (relay: string) => void calls.push(`start ${relay}`),
    joinAccount: (phrase: string, relay: string) => void calls.push(`join ${phrase} ${relay}`),
    openSettings: (section?: string) => void calls.push(`settings ${section}`),
    pauseSync: (paused: boolean) => void calls.push(`pause ${paused}`),
    openAddDevice: () => void calls.push('add device'),
    askRemoveSync: () => void calls.push('ask remove'),
    removeSync: () => void calls.push('remove'),
  } as Partial<UiActions> as UiActions; // only what these commands call
  ctx = { core: t.ctx, undo: new UndoStack(), selection: [], editing: false, ui, loaded: NOTHING_LOADED, schema: () => loadSchema(t.ctx) };
});

describe('setting sync up', () => {
  it('[UI-23] “Set up sync…” is in the palette while this device doesn’t sync, and opens the dialog', async () => {
    expect(registry.forPalette(ctx).map((c) => c.id)).toContain('sync.setUp');
    expect(registry.forPalette({ ...ctx, syncing: true }).map((c) => c.id)).not.toContain('sync.setUp');
    await registry.run('sync.setUp', ctx, undefined);
    expect(calls).toEqual(['dialog']);
  });

  it('[UI-23] starting and joining are the dialog’s, with what it read: not in the palette, no undo step', async () => {
    await registry.run('sync.start', ctx, { relay: 'wss://sync.example.com' });
    await registry.run('sync.join', ctx, { phrase: 'some words', relay: 'wss://sync.example.com' });
    expect(calls).toEqual(['start wss://sync.example.com', 'join some words wss://sync.example.com']);
    expect(registry.forPalette(ctx).map((c) => c.id).filter((id) => id.startsWith('sync.'))).toEqual(['sync.setUp', 'sync.status']);
    expect(ctx.undo.canUndo).toBe(false);
  });
});

describe('the sync status (ADR 143)', () => {
  it('[UI-76] “Sync status” is in the palette, synced or not, and opens Settings → Sync', async () => {
    for (const syncing of [false, true]) expect(registry.forPalette({ ...ctx, syncing }).map((c) => c.id)).toContain('sync.status');
    await registry.run('sync.status', ctx, undefined);
    expect(calls).toEqual(['settings sync']);
    expect(registry.get('sync.status')?.screen).toBe('goes');
  });

});

describe('pausing and removing sync (ADR 145)', () => {
  const offered = (c: Partial<CommandContext>) => registry.forPalette({ ...ctx, ...c }).map((x) => x.id).filter((id) => ['sync.pause', 'sync.resume', 'sync.remove'].includes(id));

  it('[UI-78] Pause sync while it syncs, Resume sync while paused; neither while local only', async () => {
    expect(offered({})).toEqual([]);
    expect(offered({ syncing: true })).toEqual(['sync.pause', 'sync.remove']);
    expect(offered({ syncing: true, syncPaused: true })).toEqual(['sync.resume', 'sync.remove']);
    await registry.run('sync.pause', { ...ctx, syncing: true }, undefined);
    await registry.run('sync.resume', { ...ctx, syncing: true, syncPaused: true }, undefined);
    expect(calls).toEqual(['pause true', 'pause false']);
  });

  it('[UI-79] Remove sync asks first; the answer runs it again, confirmed; it is drawn as destructive', async () => {
    await registry.run('sync.remove', { ...ctx, syncing: true }, undefined);
    await registry.run('sync.remove', { ...ctx, syncing: true }, { confirmed: true });
    expect(calls).toEqual(['ask remove', 'remove']);
    expect(registry.get('sync.remove')?.danger).toBe(true);
    expect(ctx.undo.canUndo).toBe(false);
  });
});

describe('adding a device (ADR 146)', () => {
  it('[UI-80] “Add a device…” only while this device syncs, and opens its dialog', async () => {
    expect(registry.forPalette(ctx).map((c) => c.id)).not.toContain('sync.addDevice');
    expect(registry.forPalette({ ...ctx, syncing: true }).map((c) => c.id)).toContain('sync.addDevice');
    await registry.run('sync.addDevice', { ...ctx, syncing: true }, undefined);
    expect(calls).toEqual(['add device']);
  });
});
