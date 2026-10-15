import { describe, expect, it } from 'vitest';
import { createTestStore } from './testing';

/** A store with these tasks deleted, one at a time (each its own row in the Trash). */
async function trashWith(...titles: string[]) {
  const t = await createTestStore();
  await t.store.run('view.jump.1'); // the Inbox
  const ids: string[] = [];
  for (const title of titles) ids.push(await t.core.task({ title, inbox: true }));
  await t.store.idle();
  for (const id of ids) await t.store.run('task.delete', undefined, t.store.on([id]));
  return { ...t, ids };
}

describe('the screens in the list’s place (ADR 112)', () => {
  it('[UI-63] the Trash takes the list’s place: the pane and the entry row go, and its rows say when', async () => {
    const { store, core, faults } = await trashWith('Plan trip');
    await core.task({ title: 'Book train', inbox: true });
    await store.idle();
    store.select(store.state.outline[0]!.id, 'replace');
    await store.idle();
    await store.run('detail.open');
    await store.run('task.new'); // the entry row opens
    expect([store.state.detailOpen, store.state.entry === null]).toEqual([true, false]);

    await store.run('trash.open');
    expect([store.state.screen, store.state.detailOpen, store.state.entry, store.state.trash.selected]).toEqual(['trash', false, null, null]);
    expect(store.trashRows.value).toEqual([{ id: expect.any(String), title: 'Plan trip', subtasks: 0, when: 'Today 09:00' }]);
    expect(faults).toEqual([]);
  });

  it('[CMD-32] [UI-74] ↓ selects the first row; R restores it and the next row takes its place; Esc goes back to the list', async () => {
    const { store } = await trashWith('Plan trip', 'Book train');
    await store.run('trash.open');
    const [first, second] = store.state.trash.items.map((i) => i.id);
    await store.run('selection.down');
    expect(store.state.trash.selected).toBe(first);
    await store.run('trash.restore');
    expect(store.state.trash.selected).toBe(second);

    await store.run('detail.close');
    expect([store.state.screen, store.state.trash.selected]).toEqual(['list', null]);
  });

  it('[UI-63] a click on a row selects it, queued like the list’s; Empty trash empties it', async () => {
    const { store } = await trashWith('Plan trip', 'Book train');
    await store.run('trash.open');
    const last = store.state.trash.items.at(-1)!.id;
    store.trashActions.select(last);
    await store.idle();
    expect(store.state.trash.selected).toBe(last);
    await store.trashActions.empty();
    expect([store.state.trash.items, store.state.trash.selected]).toEqual([[], null]);
  });

  it('[UI-60] Help opens on the page asked for, and later on the page last shown', async () => {
    const { store } = await createTestStore();
    await store.run('help.shortcuts');
    expect([store.state.screen, store.state.helpPage]).toEqual(['help', 'keys']);
    await store.run('detail.close');
    expect(store.state.screen).toBe('list');
    await store.run('help.open');
    expect([store.state.screen, store.state.helpPage]).toEqual(['help', 'keys']);
  });
});
