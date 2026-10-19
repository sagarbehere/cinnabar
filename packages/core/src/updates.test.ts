// [UI-81] The update banner's words and commands (ADR 147 decision 6).
import { describe, expect, it } from 'vitest';
import { APP_DISPLAY_NAME } from './app-info';
import { createDefaultRegistry } from './commands/defaults';
import type { CommandContext, UiActions } from './commands/registry';
import { UndoStack } from './commands/undo';
import { NOTHING_LOADED } from './property-for-p';
import { loadSchema } from './query';
import { testCore } from './testing';
import { UPDATE_READY } from './updates';

describe('a new version that waits', () => {
  it('[UI-81] the banner names the app and says nothing saved is lost', () => {
    expect(UPDATE_READY).toBe(`A new version of ${APP_DISPLAY_NAME} is ready. Reload when it suits you; nothing you’ve saved is lost.`);
  });

  it('[UI-81] Reload to update while a version waits, shown or hidden; Hide the update notice only while it shows; no undo step', async () => {
    const t = await testCore();
    const calls: string[] = [];
    const ui = { reloadToUpdate: () => void calls.push('reload'), hideUpdate: () => void calls.push('hide') } as Partial<UiActions> as UiActions;
    const ctx: CommandContext = { core: t.ctx, undo: new UndoStack(), selection: [], editing: false, ui, loaded: NOTHING_LOADED, schema: () => loadSchema(t.ctx) };
    const registry = createDefaultRegistry();
    const offered = (c: Partial<CommandContext>) => registry.forPalette({ ...ctx, ...c }).map((x) => x.id).filter((id) => id.startsWith('app.'));
    expect([offered({}), offered({ update: 'waiting' }), offered({ update: 'hidden' })]).toEqual([[], ['app.update', 'app.hideUpdate'], ['app.update']]);
    await registry.run('app.update', { ...ctx, update: 'waiting' }, undefined);
    await registry.run('app.hideUpdate', { ...ctx, update: 'waiting' }, undefined);
    expect(calls).toEqual(['reload', 'hide']);
    expect(ctx.undo.canUndo).toBe(false);
  });
});
