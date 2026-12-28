import { logLines } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import { memoryWakes } from '../dev-wakes';
import { createTestStore, inboxWith } from './testing';

/** A store with these tasks deleted, one at a time (each its own row in the Trash). */
async function trashWith(...titles: string[]) {
  const t = await inboxWith(titles);
  for (const id of t.ids) await t.store.run('task.delete', undefined, t.store.testing.on([id]));
  return t;
}

describe('the screens in the list’s place (ADR 112)', () => {
  it('[UI-63] the Trash takes the list’s place: the pane and the entry row go, and its rows say when', async () => {
    const { store, core, faults } = await trashWith('Plan trip');
    await core.task({ title: 'Book train', inbox: true });
    await store.testing.idle();
    store.testing.select(store.state.outline[0]!.id, 'replace');
    await store.testing.idle();
    await store.run('detail.open');
    await store.run('task.new'); // the entry row opens
    expect([store.state.detailOpen, store.state.entry === null]).toEqual([true, false]);

    await store.run('trash.open');
    expect([store.state.screen, store.state.detailOpen, store.state.entry, store.state.trash.selected]).toEqual([
      'trash',
      false,
      null,
      null,
    ]);
    expect(store.trashRows.value).toEqual([
      { id: expect.any(String), title: 'Plan trip', subtasks: 0, when: 'Today 09:00' },
    ]);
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
    await store.testing.idle();
    expect(store.state.trash.selected).toBe(last);
    await store.runControl('trash.empty', {});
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

  it('[UI-116] Help → Diagnostics reads the log as it opens, and again when Help opens on it later', async () => {
    let now = Date.parse('2026-09-27T09:00:00Z');
    const wakes = memoryWakes(() => now);
    const { store } = await createTestStore({ log: wakes }); // a log, as on iOS and the Mac
    await store.openHelp('diagnostics');
    expect([store.state.screen, store.state.helpPage]).toEqual(['help', 'diagnostics']);
    const before = store.diagnostics.value!.lines.length;
    expect(before).toBeGreaterThan(0); // the memory log's wake, read before the page showed
    await store.run('detail.close');
    now += 60_000;
    await wakes.log(logLines.planned()); // a line written while Help was closed
    await store.run('help.open'); // on the page last shown
    expect([store.state.helpPage, store.diagnostics.value!.lines.length]).toEqual(['diagnostics', before + 1]);
  });

  it('[UI-116] without a wake log there is no Diagnostics page to show', async () => {
    const { store } = await createTestStore();
    expect(store.diagnostics.value).toBeNull();
  });
});

describe('every screen ends what belongs to the list (Q49, ADR 127, R-77)', () => {
  it('[CMD-51] Settings, Help, the Trash and the view editor each close the row editor, the detail pane and Filter syntax in the pane', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip']);
    const busy = async () => {
      await store.run('task.new'); // the entry row
      await store.run('task.setTags', undefined, store.testing.on([ids[0]!])); // a picker
      Object.assign(store.state, { editingId: ids[0], detailOpen: true, helpPane: 'syntax' as const });
    };
    const listOpen = () => ({
      entry: store.state.entry,
      editingId: store.state.editingId,
      detailOpen: store.state.detailOpen,
      helpPane: store.state.helpPane,
      picker: store.state.picker,
    });
    const opens: [string, () => Promise<unknown>][] = [
      ['settings', () => store.openSettings('general')],
      ['help', async () => store.openHelp()],
      ['trash', () => store.run('trash.open')],
      ['editor', () => store.testing.openViewEditor(store.testing.view.value!.id)],
    ];
    for (const [screen, open] of opens) {
      await busy();
      expect(store.state.entry, screen).not.toBeNull();
      expect(store.state.picker, screen).not.toBeNull();
      await open();
      await store.testing.idle();
      expect(store.state.screen, screen).toBe(screen);
      expect(listOpen(), screen).toEqual({
        entry: null,
        editingId: null,
        detailOpen: false,
        helpPane: null,
        picker: null,
      });
      await store.closeScreen();
      await store.testing.idle();
    }
    expect(faults).toEqual([]);
  });
});

describe('back from a screen (ADR 127, R-77)', () => {
  it('[CMD-51] [UI-58] the view editor opened from Settings → Views comes back there; closing the Trash clears its selection', async () => {
    const { store, core, faults } = await createTestStore();
    await store.openSettings('views');
    await store.runControl('view.edit', { view: store.state.views[1]!.id }); // Edit view… on a view that isn't open: it opens first ([UI-58])
    await store.testing.idle();
    expect([store.state.screen, store.state.viewId, store.state.editor?.viewId]).toEqual([
      'editor',
      store.state.views[1]!.id,
      store.state.views[1]!.id,
    ]);
    await store.closeScreen();
    expect([store.state.screen, store.state.settings.section]).toEqual(['settings', 'views']);
    const ids = [await core.task({ title: 'Old plan', inbox: true })];
    await store.testing.idle();
    await store.run('task.delete', undefined, store.testing.on(ids));
    await store.run('trash.open');
    await store.trashActions.select(ids[0]!);
    await store.testing.idle();
    expect(store.state.trash.selected).toBe(ids[0]);
    await store.closeScreen();
    expect([store.state.screen, store.state.trash.selected]).toEqual(['list', null]);
    expect(faults).toEqual([]);
  });
});
