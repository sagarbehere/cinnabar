import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import { bulkShown, createTestStore, detailShown, inboxWith, tripByPriority } from './testing';

/** `inboxWith`, keeping this device's state and the order the tasks show in. */
async function inboxShown(...titles: string[]) {
  const localState = createMemoryLocalState();
  const t = await inboxWith(titles, { localState });
  return { ...t, localState, shown: t.store.state.outline.map((i) => i.id) };
}

describe('the selection (ADR 112)', () => {
  it('[UI-74] [CMD-24] ↓ moves, ⇧↓ extends from where it started, ⌘A takes every task, Esc clears and keeps the cursor', async () => {
    const { store, shown, faults } = await inboxShown('Plan trip', 'Book hotel', 'Pack');
    await store.run('selection.down');
    expect(store.state.selection).toEqual([shown[0]]);
    await store.run('selection.down');
    await store.run('selection.extendDown');
    expect(store.state.selection).toEqual([shown[1], shown[2]]);
    await store.run('selection.extendUp');
    await store.run('selection.extendUp');
    expect(store.state.selection).toEqual([shown[0], shown[1]]); // the range runs from the anchor, the second row

    await store.run('selection.all');
    expect(store.state.selection).toEqual(shown);
    await store.run('detail.close');
    expect(store.state.selection).toEqual([]);
    expect(store.state.activeId).toBe(shown[0]);
    expect(faults).toEqual([]);
  });

  it('[UI-55] a ⌘-click adds or removes one task, a ⇧-click selects the range from the anchor, and with none yet acts as a plain click', async () => {
    const { store, shown } = await inboxShown('Plan trip', 'Book hotel', 'Pack');
    store.testing.select(shown[1]!, 'extend'); // no anchor in a view just opened
    await store.testing.idle();
    expect([store.state.selection, store.state.anchor]).toEqual([[shown[1]], shown[1]]);
    store.testing.select(shown[2]!, 'replace');
    store.testing.select(shown[0]!, 'toggle');
    await store.testing.idle();
    expect(store.state.selection).toEqual([shown[2], shown[0]]);
    store.testing.select(shown[2]!, 'toggle');
    await store.testing.idle();
    expect(store.state.selection).toEqual([shown[0]]);

    store.testing.select(shown[0]!, 'extend'); // a ⌘-click doesn't move the anchor
    await store.testing.idle();
    expect(store.state.selection).toEqual([shown[0], shown[1], shown[2]]);
  });

  it('[UI-50] a right-click inside the selection keeps it and moves only the cursor', async () => {
    const { store, shown } = await inboxShown('Plan trip', 'Book hotel');
    await store.run('selection.all');
    store.onRowContext(shown[1]!);
    await store.testing.idle();
    expect(store.state.selection).toEqual(shown);
    expect(store.state.activeId).toBe(shown[1]);
  });

  it('[UI-51] a double-click opens the pane for one task; with several selected the pane is for them all', async () => {
    const { store, shown } = await inboxShown('Plan trip', 'Book hotel');
    await store.rowsInView(shown); // as the list does for the rows it draws
    store.testing.openRow(shown[1]!);
    await store.testing.idle();
    expect(store.state.detailOpen).toBe(true);
    expect(detailShown(store)?.task.title).toBe('Book hotel');
    expect(bulkShown(store)).toBeNull();

    await store.run('selection.all');
    expect(detailShown(store)).toBeNull();
    expect(bulkShown(store)?.count).toBe(2);
  });

  it('[UI-59] [UI-17] opening another view starts it with nothing selected, no quick filter and no countdowns, and remembers it on this device', async () => {
    const { store, localState, shown } = await inboxShown('Plan trip', 'Book hotel');
    await store.run('task.markProcessed', undefined, store.testing.on([shown[1]!])); // [UI-46] filed out of the Inbox: it lingers
    expect([...store.state.lingering.keys()]).toEqual([shown[1]]);
    await store.run('selection.down');
    await store.run('view.quickFilter');
    expect(store.state.quick).not.toBeNull();

    await store.onViewContext(store.state.views.find((v) => v.name === 'Anytime')!.id);
    await store.testing.idle();
    expect(store.testing.view.value?.name).toBe('Anytime');
    expect([store.state.selection, store.state.activeId, store.state.anchor, store.state.quick]).toEqual([
      [],
      null,
      null,
      null,
    ]);
    expect(store.state.lingering.size).toBe(0);
    expect(await localState.get('lastView')).toBe(store.testing.view.value?.id);
  });

  it('[FILT-14] a task shown in two date groups: selecting it by id takes its first row, or the copy the cursor is on', async () => {
    const { store, core } = await createTestStore();
    const parent = await core.task({ title: 'Trip' });
    await core.task({ title: 'Book train', parentId: parent, do_date: '2026-09-28' });
    await core.task({ title: 'Pack', parentId: parent, do_date: '2026-09-29' });
    await store.run('view.jump.3'); // Upcoming, by do date
    const copies = store.listRows.value.flatMap((r) => (r.kind === 'task' && r.id === parent ? [r.key] : []));
    expect(copies).toHaveLength(2);

    store.testing.select(parent, 'replace');
    await store.testing.idle();
    expect(store.state.activeId).toBe(copies[0]);
    store.testing.select(copies[1]!, 'replace');
    store.testing.select(parent, 'replace');
    await store.testing.idle();
    expect(store.state.activeId).toBe(copies[1]);
    expect(store.state.selection).toEqual([parent]);
  });
});

describe('the row a selected task is tinted in (ADR 212’s amendment of 2026-11-23, decision 16)', () => {
  /** Trip drawn three times: its own row in P3, dimmed copies over Pack in P1 and over Book in P2. */
  async function copies() {
    const t = await tripByPriority();
    const at = (label: string) => `${t.trip}@${t.p(label)}`;
    return { ...t, at };
  }

  it('[UI-54] a click, a ⌘-click and a ⇧ range each keep the row they chose the task on', async () => {
    const t = await copies();
    t.store.testing.select(t.at('P2'), 'replace');
    await t.store.testing.idle();
    expect(t.store.state.chosen.get(t.trip)).toBe(t.at('P2'));
    t.store.testing.select(`${t.book}@${t.p('P2')}`, 'replace');
    t.store.testing.select(t.at('P1'), 'toggle');
    await t.store.testing.idle();
    expect([t.store.state.selection, t.store.state.chosen.get(t.trip)]).toEqual([[t.book, t.trip], t.at('P1')]);
    t.store.testing.select(`${t.pack}@${t.p('P1')}`, 'replace'); // the anchor: Pack, under Trip's copy in P1
    t.store.testing.select(t.at('P2'), 'extend'); // to Trip's copy in P2: the only copy of Trip in the range
    await t.store.testing.idle();
    expect(t.store.state.chosen.get(t.trip)).toBe(t.at('P2'));
  });

  it('[UI-54] ⌘-click on a selected task’s untinted copy moves its tint there and keeps it selected; on its tinted row, unselects it', async () => {
    const t = await copies();
    t.store.testing.select(t.at('P1'), 'replace');
    t.store.testing.select(t.at('P2'), 'toggle');
    await t.store.testing.idle();
    expect([t.store.state.selection, t.store.state.chosen.get(t.trip)]).toEqual([[t.trip], t.at('P2')]);
    t.store.testing.select(t.at('P2'), 'toggle');
    await t.store.testing.idle();
    expect(t.store.state.selection).toEqual([]);
  });

  it('[UI-54] [UI-50] a right-click on a selected task’s untinted copy moves its tint there, the task kept selected', async () => {
    const t = await copies();
    t.store.testing.select(t.at('P1'), 'replace');
    await t.store.testing.idle();
    t.store.onRowContext(t.at('P2'));
    await t.store.testing.idle();
    expect([t.store.state.selection, t.store.state.activeId, t.store.state.chosen.get(t.trip)]).toEqual([
      [t.trip],
      t.at('P2'),
      t.at('P2'),
    ]);
  });

  it('[UI-54] Select all chooses no row: what was chosen before is forgotten', async () => {
    const t = await copies();
    t.store.testing.select(t.at('P2'), 'replace');
    await t.store.testing.idle();
    await t.store.run('selection.all');
    expect(t.store.state.chosen.size).toBe(0);
  });
});
