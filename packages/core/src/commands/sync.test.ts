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
    copyOwnerId: () => void calls.push('copy owner id'),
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

  it('[UI-77] “Copy owner id” only while this device syncs, as Settings → Sync shows the id then', async () => {
    expect(registry.forPalette(ctx).map((c) => c.id)).not.toContain('sync.copyOwnerId');
    expect(registry.forPalette({ ...ctx, syncing: true }).map((c) => c.id)).toContain('sync.copyOwnerId');
    await registry.run('sync.copyOwnerId', { ...ctx, syncing: true }, undefined);
    expect(calls).toEqual(['copy owner id']);
    expect(ctx.undo.canUndo).toBe(false);
  });
});
