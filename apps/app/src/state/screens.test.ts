import { describe, expect, it } from 'vitest';
import { createTestStore, inboxWith } from './testing';

/** A store with these tasks deleted, one at a time (each its own row in the Trash). */
async function trashWith(...titles: string[]) {
  const t = await inboxWith(titles);
  for (const id of t.ids) await t.store.run('task.delete', undefined, t.store.on([id]));
  return t;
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

describe('every screen ends what belongs to the list (Q49, ADR 127, R-77)', () => {
  it('[CMD-51] Settings, Help, the Trash and the view editor each close the row editor, the detail pane and Filter syntax in the pane', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip']);
    const busy = () => Object.assign(store.state, { editingId: ids[0], detailOpen: true, helpPane: 'syntax' as const });
    const listOpen = () => ({ editingId: store.state.editingId, detailOpen: store.state.detailOpen, helpPane: store.state.helpPane, picker: store.state.picker });
    const opens: [string, () => Promise<unknown>][] = [
      ['settings', () => store.openSettings('general')],
      ['help', async () => store.openHelp()],
      ['trash', () => store.run('trash.open')],
      ['editor', () => store.openViewEditor(store.view.value!.id)],
    ];
    for (const [screen, open] of opens) {
      busy();
      await open();
      await store.idle();
      expect(store.state.screen, screen).toBe(screen);
      expect(listOpen(), screen).toEqual({ editingId: null, detailOpen: false, helpPane: null, picker: null });
      store.closeScreen();
      await store.idle();
    }
    expect(faults).toEqual([]);
  });
});
