import { fixedClock, readTask } from '@cinnabar/core/testing';
import { describe, expect, it } from 'vitest';
import { createTestStore } from './testing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';

describe('the whole store in Vitest (ADR 112)', () => {
  it('[CMD-45] [CMD-33] opens over the test core and runs commands: ⌘1 opens the Inbox; completing a task takes it out at once', async () => {
    const { store, core, faults } = await createTestStore();
    await store.run('view.jump.1');
    expect(store.view.value?.name).toBe('Inbox');

    const id = await core.task({ title: 'Buy milk', inbox: true });
    await store.idle(); // the refresh the change posted
    expect(store.state.outline.map((i) => i.id)).toEqual([id]);

    await store.run('task.toggleComplete', undefined, store.on([id]));
    await store.idle();
    expect(store.state.outline).toEqual([]);
    expect(store.state.toast?.message).toBe('Completed “Buy milk”');
    expect((await readTask(core, id)).status).toBe('done');
    expect(faults).toEqual([]);
  });

  it('[DATA-03] a new day, as the injected `watchDay` reports it, refreshes the store to the clock\'s new today', async () => {
    let day = FIXTURE_TODAY;
    let newDay = (): void => undefined;
    const { store, faults } = await createTestStore({ clock: { ...fixedClock(day), today: () => day }, watchDay: (f) => (newDay = f) });
    expect(store.state.today).toBe(FIXTURE_TODAY);

    day = '2026-09-28';
    newDay();
    await store.idle();
    expect(store.state.today).toBe('2026-09-28');
    expect(faults).toEqual([]);
  });
});
