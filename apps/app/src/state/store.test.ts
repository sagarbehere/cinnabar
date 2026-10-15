import { readTask } from '@cinnabar/core/testing';
import { describe, expect, it } from 'vitest';
import { createTestStore } from './testing';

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
});
