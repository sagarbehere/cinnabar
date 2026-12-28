import { childTitles, fixedClock, openTestCore, readTask, type TestCore } from '@cinnabar/core/testing';
import { deviceClock, zonedClock } from '@cinnabar/core';
import { StorageWriteError } from '@cinnabar/storage/adapter';
import { describe, expect, it, vi } from 'vitest';
import { COMPLETE_LINGER_MS } from '@cinnabar/ui/logic';
import { createTestStore } from './testing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import type { Runner } from '../runner';

/** The core's storage, its writes failing as storage reports a failed write while the switch is on ([UI-73]). */
function failingWrites(core: TestCore) {
  const failing = { on: false };
  const storage = new Proxy(core.storage, {
    get: (target, name, receiver) =>
      name === 'mutate'
        ? (ops: Parameters<typeof target.mutate>[0]) =>
            failing.on ? Promise.reject(new StorageWriteError({ type: 'UnknownError' })) : target.mutate(ops)
        : Reflect.get(target, name, receiver),
  });
  return { storage, failing };
}

describe('the whole store in Vitest (ADR 112)', () => {
  it('[CMD-45] [CMD-33] opens over the test core and runs commands: ⌘1 opens the Inbox; completing a task says so at once, and it leaves', async () => {
    const { store, core, faults } = await createTestStore();
    await store.run('view.jump.1');
    expect(store.testing.view.value?.name).toBe('Inbox');

    const id = await core.task({ title: 'Buy milk', inbox: true });
    await store.testing.idle(); // the refresh the change posted
    expect(store.state.outline.map((i) => i.id)).toEqual([id]);

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await store.run('task.toggleComplete', undefined, store.testing.on([id]));
      expect(store.state.toast?.message).toBe('Completed “Buy milk”');
      await vi.waitFor(() => expect(store.state.lingering.get(id)?.startedAt).not.toBeNull()); // ADR 192: it stays a moment
      vi.advanceTimersByTime(COMPLETE_LINGER_MS);
      await store.testing.idle();
      expect(store.state.outline).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
    expect((await readTask(core, id)).status).toBe('done');
    expect(faults).toEqual([]);
  });

  it('[SYNC-03] ADR 159: a change from elsewhere while the store starts waits behind start-up, and the list shows it (R-144)', async () => {
    const core = await openTestCore({ clock: fixedClock() });
    const before = await core.task({ title: 'Made before', inbox: true });
    let during = '';
    // Start-up asks the browser whether it keeps the data; another device's change lands meanwhile.
    const keeping = {
      safariTab: false,
      asksAtLaunch: false,
      ask: async () => 'unprotected' as const,
      read: async () => {
        during = await core.task({ title: 'Synced during start', inbox: true });
        await new Promise((next) => setTimeout(next, 0));
        return 'unprotected' as const;
      },
    };
    const { store, faults } = await createTestStore({
      storage: core.storage,
      clock: core.ctx.clock,
      device: core.ctx.device,
      keeping,
    });
    await store.testing.idle();
    expect(store.state.toast).toBeNull();
    await store.run('view.jump.1'); // the Inbox
    expect(store.state.outline.map((i) => i.id).sort()).toEqual([before, during].sort());
    expect(faults).toEqual([]);
  });

  it('[UI-73] a write storage reports as failed ends its command with the banner: no toast, no undo step, and the next job runs (Q72, R-141)', async () => {
    const core = await openTestCore({ clock: fixedClock() });
    const { storage, failing } = failingWrites(core);
    const { store, faults } = await createTestStore({ storage, clock: core.ctx.clock, device: core.ctx.device });
    await store.run('view.jump.1');
    failing.on = true;
    await store.run('task.new', { title: 'Lost?' });
    expect(faults.map((f) => f.kind)).toEqual(['runtime']);
    expect(store.state.toast).toBeNull();
    failing.on = false;
    await store.run('edit.undo'); // no undo step was made: nothing to undo, and the job after runs at once
    expect(await childTitles(core, null)).toEqual([]);
  });

  it('[UI-72] an undo whose write fails takes its toast’s Undo away: its step is off the history (review F1 of e836f54)', async () => {
    const core = await openTestCore();
    const { storage, failing } = failingWrites(core);
    const { store } = await createTestStore({ storage, clock: core.ctx.clock, device: core.ctx.device });
    await store.run('view.jump.1');
    await store.run('task.new', { title: 'Plan trip' });
    expect(store.state.toast?.undoVersion).toBeDefined();
    failing.on = true;
    await store.run('edit.undo');
    expect(store.state.toast).toBeNull();
  });

  it("[DATA-03] a new day, noticed at the minute's turn (R-453), refreshes the store to the clock's new today", async () => {
    let now = `${FIXTURE_TODAY}T09:00:00.000Z`;
    let newDay = (): void => undefined;
    const { store, faults } = await createTestStore({
      clock: zonedClock('UTC', () => now),
      watchMinute: (f) => (newDay = f),
    });
    expect(store.state.today).toBe(FIXTURE_TODAY);

    now = '2026-09-28T09:00:00.000Z';
    newDay();
    await store.testing.idle();
    expect(store.state.today).toBe('2026-09-28');
    expect(faults).toEqual([]);
  });
});

describe('the surface waits its turn (ADR 127 decision 3, R-78)', () => {
  /** A store whose queue a test can hold, as a slow job would (`exposeQueue`, ADR 055). */
  async function heldStore() {
    let post: Runner['post'] = () => undefined;
    const opened = await createTestStore({ exposeQueue: (p) => (post = p) });
    const hold = () => {
      let release = (): void => undefined;
      const held = new Promise<void>((r) => (release = r));
      post(() => held, 'Held by a test');
      return () => release();
    };
    return { ...opened, hold };
  }
  /** Long enough for an action run at once to finish its reads (the stand-in answers within a turn). */
  const aTurn = () => new Promise((r) => setTimeout(r, 0));

  it('[CMD-47] [CMD-51] opening and closing a screen, and the quick filter’s text and Save, change nothing before their turn', async () => {
    const { store, faults, hold } = await heldStore();
    const atItsTurn = async (act: () => Promise<unknown>, before: () => unknown, after: unknown) => {
      const release = hold();
      const done = act();
      await aTurn();
      expect(before()).not.toEqual(after);
      release();
      await done;
      expect(before()).toEqual(after);
    };
    const screen = () => store.state.screen;
    await atItsTurn(() => store.openSettings('views'), screen, 'settings');
    await atItsTurn(async () => void (await store.runControl('view.new', {})), screen, 'editor'); // "New view"
    await atItsTurn(() => store.closeScreen(), screen, 'settings');
    await atItsTurn(() => store.openHelp('keys'), screen, 'help');
    await atItsTurn(() => store.closeScreen(), screen, 'list');
    await atItsTurn(() => store.testing.openViewEditor(store.testing.view.value!.id), screen, 'editor');
    await store.closeScreen();

    await store.run('view.quickFilter');
    const typed = store.quick.type('#calls');
    expect(store.state.quick?.text).toBe('#calls'); // the field's own text, at once: a re-render keeps what was typed
    await typed;
    await atItsTurn(
      () => store.quick.type('#errands'),
      () => JSON.stringify(store.state.quick?.applied),
      JSON.stringify({ field: 'tags', op: 'contains', value: 'errands' }),
    );
    await atItsTurn(() => store.run('view.saveQuickFilter'), screen, 'editor'); // "Save as view"
    expect(faults).toEqual([]);
  });

  it('[PROP-09] [PROP-24] the type-change preview reads at its turn; two quick New property clicks make two properties with two keys', async () => {
    const { store, faults, hold } = await heldStore();
    await store.openSettings('properties');
    const before = store.settings.editableProperties.value.map((p) => p.id);

    const release = hold();
    const made = [store.run('property.create', { type: 'text' }), store.run('property.create', { type: 'text' })];
    release();
    await Promise.all(made);
    await store.testing.idle();
    const added = store.settings.editableProperties.value.filter((p) => !before.includes(p.id));
    expect(added).toHaveLength(2);
    expect(new Set(added.map((p) => p.key)).size).toBe(2);
    expect(store.state.settings.selectedProperty).toBe(added.at(-1)!.id); // [PROP-03] the new one, selected

    const releasePreview = hold();
    const preview = store.settings.actions.previewType(added[0]!.id, 'number');
    await aTurn();
    expect(store.state.settings.preview).toBeNull();
    releasePreview();
    await preview;
    expect(store.state.settings.preview).not.toBeNull();
    expect(faults).toEqual([]);
  });
});

describe("the minute's turn (R-453, D156)", () => {
  it("[DATA-03] [UI-100] one tick: across midnight the list's today and the schema's agree at once; the clock jumping within the day (a wake, the clock set) moves the minute and refreshes nothing else (ADR 223)", async () => {
    let at = `${FIXTURE_TODAY}T23:59:00.000Z`;
    let moved = (): void => undefined;
    const clock = zonedClock('UTC', () => at);
    const { store, faults } = await createTestStore({ clock, watchMinute: (f) => (moved = f) });
    await store.testing.idle();
    at = '2026-09-28T00:00:00.000Z';
    moved();
    await store.testing.idle();
    expect([store.state.today, store.schema.value?.compile.today]).toEqual(['2026-09-28', '2026-09-28']);
    const views = store.state.views;
    const schema = store.schema.value;
    at = '2026-09-28T03:00:00.000Z'; // three hours on: a wake
    moved();
    await store.testing.idle();
    expect([store.state.views === views, store.schema.value === schema, faults]).toEqual([true, false, []]); // the minute moved (`schemaAt`); views not read again
    expect(store.schema.value?.compile.now).toBe(Date.parse(at));
  });

  it("[DATA-03] a change of the device's zone is a new day at the minute's turn, the date the same (ADR 073 decision 10)", async () => {
    let zone = 'Europe/Berlin';
    let moved = (): void => undefined;
    const { store, faults } = await createTestStore({
      clock: deviceClock(
        () => zone,
        () => `${FIXTURE_TODAY}T10:00:00.000Z`,
      ),
      watchMinute: (f) => (moved = f),
    });
    await store.testing.idle();
    const views = store.state.views;
    zone = 'Europe/Paris';
    moved();
    await store.testing.idle();
    expect([store.state.today, store.state.views === views, faults]).toEqual([FIXTURE_TODAY, false, []]); // refreshed, though the date is the same
  });
});
