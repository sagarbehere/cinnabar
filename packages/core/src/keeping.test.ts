// [UI-40] Keeping the data in a browser (ADR 148): the words of each state, the command, and the note a join leaves.
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import { APP_DISPLAY_NAME } from './app-info';
import { createDefaultRegistry } from './commands/defaults';
import type { CommandContext } from './commands/registry';
import { askToKeepOnOpen, keepWords, takeAskToKeep } from './keeping';
import { commandContext, testCore, windowsLocalState } from './testing';

describe('the words of each state', () => {
  it('[UI-40] not yet protected: what protecting does, with Protect it', () => {
    const w = keepWords('unprotected', false);
    expect([w.state, w.button]).toEqual(['Not yet protected', 'Protect it']);
    expect(w.notes[0]).toContain(`never to delete ${APP_DISPLAY_NAME}’s data`);
    expect(w.notes[1]).toBe('Your browser may ask you to allow it.');
    expect(keepWords('unprotected', true)).toEqual(w); // syncing changes nothing here
  });

  it('[UI-40] protected: no button', () => {
    expect(keepWords('protected', true)).toEqual({
      state: 'Protected',
      tone: 'ok',
      button: null,
      notes: [
        'Your tasks are saved in this browser, on this device, and the browser won’t delete them to make room. They stay until you clear them yourself.',
      ],
    });
  });

  it('[UI-40] the browser said no: Ask again, and the relay holds a copy only when this device syncs', () => {
    const local = keepWords('refused', false);
    expect([local.state, local.button, local.notes.length]).toEqual(['The browser said no', 'Ask again', 2]);
    const syncing = keepWords('refused', true);
    expect(syncing.notes).toEqual([
      ...local.notes,
      'Your synced tasks are also on your relay, so they come back when this device syncs again.',
    ]);
  });
});

describe('Safari’s line (ADR 168)', () => {
  it('[UI-40] ends the section in a Safari tab on an iPhone or iPad, whatever the state; nowhere else', () => {
    const line = `Safari deletes a site’s data after 7 days of using Safari without opening it. Added to your Home Screen, ${APP_DISPLAY_NAME} keeps its data, but starts without the tasks here: to take them with you, set up sync first and join this account from the Home Screen, or export them and import them there.`;
    for (const state of ['protected', 'refused', 'unprotected'] as const) {
      expect(keepWords(state, false, true).notes.at(-1)).toBe(line);
      expect(keepWords(state, false).notes).not.toContain(line);
    }
  });
});

describe('the command', () => {
  it('[UI-40] Protect data in this browser: only in a browser whose data isn’t protected yet; it asks through the UI', async () => {
    const t = await testCore();
    const { ctx, calls } = commandContext(t);
    const registry = createDefaultRegistry();
    const offered = (c: Partial<CommandContext>) =>
      registry.forPalette({ ...ctx, ...c }).some((x) => x.id === 'data.protect');
    expect([
      offered({}),
      offered({ keepData: 'protected' }),
      offered({ keepData: 'unprotected' }),
      offered({ keepData: 'refused' }),
    ]).toEqual([false, false, true, true]);
    await registry.run('data.protect', { ...ctx, keepData: 'unprotected' }, undefined);
    expect(calls).toEqual(['protect']);
    expect(ctx.undo.canUndo).toBe(false);
  });
});

describe('the note a join leaves', () => {
  it('[UI-40] the joined account asks once: taking the note clears it; anything but `true` is no note', async () => {
    const local = createMemoryLocalState();
    expect(await takeAskToKeep(local)).toBe(false);
    await askToKeepOnOpen(local);
    expect(await takeAskToKeep(local)).toBe(true);
    expect(await takeAskToKeep(local)).toBe(false);
    await local.set('askToKeepData', 'yes');
    expect(await takeAskToKeep(local)).toBe(false);
  });

  it('[UI-40] every window follows a join to the joined account and starts at once: one of them asks (R-304)', async () => {
    for (const [o, asking] of [
      [{}, 1],
      [{ unlocked: true }, 3],
    ] as const) {
      const local = windowsLocalState({}, o);
      await askToKeepOnOpen(local);
      const asked = await Promise.all([takeAskToKeep(local), takeAskToKeep(local), takeAskToKeep(local)]);
      expect(asked.filter(Boolean), o.unlocked ? 'without the lock' : 'with it').toHaveLength(asking);
    }
  });
});
