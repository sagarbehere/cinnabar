// [CMD-55] [DATA-13] ADR 188: Collapse all and Expand all, kept per view on this device.
import { describe, expect, it } from 'vitest';
import { foldOf, isFolded, isGroupFolded, readFolds } from '@cinnabar/core';
import { addDays } from '@cinnabar/filter';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { writtenElsewhere } from '@cinnabar/core/testing';
import { createTestStore, inboxWith, priorityProperty } from './testing';

/** The Inbox: "Plan trip" > "Pack" > "Buy adapter", and "Call mum"; the rows as the list shows them. */
async function inbox(o: { phone?: boolean } = {}) {
  const localState = createMemoryLocalState();
  const t = await inboxWith(['Call mum'], {
    localState,
    ...(o.phone ? { arrangement: { phone: () => true, follow: () => undefined } } : {}),
  });
  const trip = await t.core.task({ title: 'Plan trip', inbox: true });
  const pack = await t.core.task({ title: 'Pack', parentId: trip });
  const adapter = await t.core.task({ title: 'Buy adapter', parentId: pack });
  await t.store.idle();
  const shown = async () => {
    await t.store.rowsInView(t.store.state.outline.map((i) => i.id));
    return t.store.listRows.value.flatMap((r) => (r.kind === 'task' ? [t.store.state.rows.get(r.id)?.title] : []));
  };
  return { ...t, localState, trip, pack, adapter, shown };
}

describe('Collapse all and Expand all (ADR 188)', () => {
  it('[CMD-55] Collapse all hides every subtask of the open view, a selected one giving its place to its nearest parent shown; Expand all shows them again', async () => {
    const { store, adapter, trip, shown } = await inbox();
    store.select(adapter, 'replace');
    await store.idle();
    await store.run('view.collapseAll');
    expect(await shown()).toEqual(['Call mum', 'Plan trip']);
    expect(store.state.selection).toEqual([trip]);
    await store.run('view.expandAll');
    expect(await shown()).toEqual(['Call mum', 'Plan trip', 'Pack', 'Buy adapter']);
  });

  it('[CMD-55] [DATA-13] a chevron after Collapse all opens one task, kept as the view’s exception; another view keeps its own', async () => {
    const { store, localState, trip, pack, shown } = await inbox();
    await store.run('view.collapseAll');
    store.select(trip, 'replace');
    await store.idle();
    await store.run('tree.expand');
    expect(await shown()).toEqual(['Call mum', 'Plan trip', 'Pack']); // Pack stays collapsed
    const inboxId = store.state.viewId;
    expect(await localState.get('viewFolds')).toEqual({
      [inboxId]: { mode: 'collapsed', except: [trip], groupMode: 'collapsed', groups: [] },
    });
    await store.run('view.jump.7'); // All tasks
    expect(isFolded(foldOf(store.state.folds, store.state.viewId), pack)).toBe(false);
  });

  it('[CMD-55] R-327: Collapse all queued behind a switch to another view folds the view it was asked on, not the next', async () => {
    const { store, pack } = await inbox();
    const inboxId = store.state.viewId;
    await Promise.all([store.run('view.jump.7'), store.run('view.collapseAll')]); // All tasks opens first, in the queue
    expect(store.state.viewId).not.toBe(inboxId);
    expect(foldOf(store.state.folds, inboxId).mode).toBe('collapsed');
    expect(isFolded(foldOf(store.state.folds, store.state.viewId), pack)).toBe(false);
  });

  it('[CMD-55] every selected task Collapse all hides gives its place to its nearest parent shown, once; a shown one stays (review F1 of 1e84525)', async () => {
    const { store, ids, trip, pack, adapter } = await inbox();
    store.select(adapter, 'replace');
    store.select(pack, 'toggle');
    store.select(ids[0]!, 'toggle'); // Call mum: top level, stays shown
    await store.idle();
    await store.run('view.collapseAll');
    expect([...store.state.selection].sort()).toEqual([ids[0], trip].sort());
  });

  it('[DATA-13] ADR 188 point 5: opening views reads nothing kept; a repeated Collapse all writes once (review F2, F3 of 1e84525)', async () => {
    const { store, localState } = await inbox();
    const get = localState.get.bind(localState);
    const reads: string[] = [];
    localState.get = (key) => (reads.push(key), get(key));
    for (const n of [2, 4, 7, 1]) await store.run(`view.jump.${n}` as 'view.jump.1');
    expect(reads.filter((k) => k === 'viewFolds' || k === 'collapsed')).toEqual([]);
    let writes = 0;
    localState.onChange(() => (writes += 1));
    await store.run('view.collapseAll');
    await store.run('view.collapseAll');
    expect(writes).toBe(1);
  });

  it('[CMD-55] in a view grouped by date the active row stays a row’s key, among those the cursor moves over (review F1 of fad185b)', async () => {
    const { store, core, trip } = await inbox();
    const day = addDays(store.state.today, 2);
    await core.task({ title: 'Book train', parentId: trip, do_date: day });
    const hotel = await core.task({ title: 'Book hotel', parentId: trip, do_date: day });
    await store.run('view.jump.3'); // Upcoming: grouped by do date
    await store.idle();
    store.select(hotel, 'replace');
    await store.idle();
    await store.run('view.collapseAll'); // ADR 212's amendment (b): every group folds too, so nothing is left to select
    expect([store.testing.navigable.value, store.state.activeId]).toEqual([[], null]);
    await store.run('view.unfoldGroup', { group: day }); // the day's heading clicked: its group drawn, its tasks collapsed
    store.select(trip, 'replace');
    await store.idle();
    expect(store.testing.navigable.value).toContain(store.state.activeId);
    expect(store.testing.navigable.value.some((k) => k.includes('@'))).toBe(true); // the view is grouped: its keys are `id@group`
  });

  describe('a view’s groups (ADR 212’s amendment (b))', () => {
    /** Upcoming, grouped by do date: "Call mum" tomorrow, "Plan trip" in 2 days, "Pack" in 5; every row drawn. */
    async function upcoming(o: { phone?: boolean } = {}) {
      const t = await inbox(o);
      const days = [1, 2, 5].map((n) => addDays(t.store.state.today, n));
      for (const [id, day] of [
        [t.ids[0]!, days[0]!],
        [t.trip, days[1]!],
        [t.pack, days[2]!],
      ] as const)
        await t.store.run('task.setDoDate', { date: day }, t.store.on([id]));
      await t.store.run('view.jump.3');
      await t.store.idle();
      await t.shown();
      const headings = () =>
        t.store.listRows.value.flatMap((r) => (r.kind === 'group' ? [`${r.group}${r.folded ? ' folded' : ''}`] : []));
      return { ...t, days, headings, viewId: t.store.state.viewId };
    }

    it('[CMD-55] [DATA-13] ⌥⇧← folds the selected task’s group, the selection moving to the task below it; ⌥⇧→ unfolds it; kept on this device', async () => {
      const { store, trip, days, headings, localState, viewId } = await upcoming();
      store.select(trip, 'replace');
      await store.idle();
      await store.runKey('Shift+Alt+ArrowLeft'); // Fold group
      expect(headings()).toEqual([days[0], `${days[1]} folded`, days[2]]);
      expect(store.state.activeId?.endsWith(`@${days[2]}`)).toBe(true); // the first task drawn below the folded day
      expect(isGroupFolded(foldOf(await readFolds(localState), viewId), days[1]!)).toBe(true);
      store.select(trip, 'replace');
      await store.idle();
      await store.run('view.unfoldGroup', { group: days[1]! }); // its heading clicked
      expect(headings()).toEqual(days);
    });

    it('[UI-43] [UI-17] R-504 (review F2 of 39b30c5): a task completed out of its group still draws while it leaves, and its heading’s count drops at once, as the view’s', async () => {
      const { store, ids, days } = await upcoming();
      const counts = () => store.listRows.value.flatMap((r) => (r.kind === 'group' ? [[r.group, r.count]] : []));
      expect(counts()).toEqual([
        [days[0], 1],
        [days[1], 1],
        [days[2], 1],
      ]);
      await store.run('task.toggleComplete', undefined, store.on([ids[0]!]));
      await store.idle();
      expect(store.listRows.value.some((r) => r.kind === 'task' && r.id === ids[0])).toBe(true); // [UI-17] still drawn
      expect(counts()).toEqual([
        [days[0], 0],
        [days[1], 1],
        [days[2], 1],
      ]);
      expect(store.state.count).toBe(2);
    });

    it('[CMD-55] [VIEW-18] R-505: a view grouped by a key core can’t read draws no headings, and its group commands aren’t offered', async () => {
      const { store, core, viewId } = await upcoming();
      const offered = async () => {
        await store.run('palette.open');
        const ids = store
          .pickerProps()!
          .items.flatMap((i) => ('pick' in i && i.pick.kind === 'command' ? [i.pick.id] : []));
        store.closePicker();
        return ['view.foldGroup', 'view.unfoldGroup', 'selection.nextGroup', 'selection.previousGroup'].filter((id) =>
          ids.includes(id as never),
        );
      };
      expect(await offered()).toEqual([
        'view.foldGroup',
        'view.unfoldGroup',
        'selection.nextGroup',
        'selection.previousGroup',
      ]);
      await writtenElsewhere(core, 'view', viewId!, { group_by: JSON.stringify({ by: 'field', field: 'title' }) }); // a grouping core reads as none
      await store.idle();
      expect(store.listRows.value.some((r) => r.kind === 'group')).toBe(false);
      expect(await offered()).toEqual([]);
    });

    it('[CMD-55] ADR 212 point 12 (B-175): ⌥⇧← then ⌥⇧→ puts the list back, the unfold taking the nearest folded group above', async () => {
      const { store, trip, days, headings } = await upcoming();
      store.select(trip, 'replace');
      await store.idle();
      await store.runKey('Shift+Alt+ArrowLeft'); // the selection moves into the next day's group
      expect(headings()).toEqual([days[0], `${days[1]} folded`, days[2]]);
      await store.runKey('Shift+Alt+ArrowRight');
      expect(headings()).toEqual(days);
      await store.runKey('Shift+Alt+ArrowRight'); // none folded above: nothing
      expect(headings()).toEqual(days);
    });

    it('[CMD-55] ⌥⇧↓ and ⌥⇧↑ select the next and previous group’s first task, passing a folded one', async () => {
      const { store, days, headings } = await upcoming();
      await store.run('view.foldGroup', { group: days[1]! });
      expect(headings()).toEqual([days[0], `${days[1]} folded`, days[2]]);
      await store.runKey('Shift+Alt+ArrowDown'); // nothing selected: the first group's
      expect(store.state.activeId?.endsWith(`@${days[0]}`)).toBe(true);
      await store.runKey('Shift+Alt+ArrowDown'); // the folded day passed
      expect(store.state.activeId?.endsWith(`@${days[2]}`)).toBe(true);
      await store.runKey('Shift+Alt+ArrowUp');
      expect(store.state.activeId?.endsWith(`@${days[0]}`)).toBe(true);
    });

    it('[CMD-55] review F2 of aa39520: a fold drops only what it hides from a selection across groups, the rest kept', async () => {
      const { store, pack, ids, days } = await upcoming();
      const mum = ids[0]!; // tomorrow's alone; Pack in 5 days, alone in its group
      store.select(pack, 'replace');
      store.select(mum, 'toggle'); // the cursor on Call mum
      await store.idle();
      await store.run('view.foldGroup'); // the cursor's group: tomorrow
      expect(store.state.selection).toEqual([pack]); // Pack, in another group, stays
      expect(store.state.activeId?.endsWith(`@${days[1]}`)).toBe(true); // the cursor on the first task below the folded day
    });

    it('[CMD-55] [UI-85] review F1 and F2 of aa39520: on the phone the selection mode keeps its picks through a group move and a fold, what the fold hides dropped (R-287)', async () => {
      const { store, pack, ids, days } = await upcoming({ phone: true });
      const mum = ids[0]!;
      await store.run('selection.start');
      store.select(pack, 'toggle');
      store.select(mum, 'toggle');
      await store.idle();
      await store.runKey('Shift+Alt+ArrowDown');
      expect([store.state.selecting, store.state.selection.slice().sort()]).toEqual([true, [mum, pack].sort()]); // the cursor moved, the picks kept
      await store.run('view.foldGroup', { group: days[0]! });
      expect([store.state.selecting, store.state.selection]).toEqual([true, [pack]]); // Call mum hidden: dropped; the mode on
    });

    it('[CMD-55] the entry row opened in a folded group unfolds it', async () => {
      const { store, days, headings } = await upcoming();
      await store.run('view.foldGroup', { group: days[0]! }); // tomorrow: where Upcoming's ⌘N puts a task
      expect(headings()[0]).toBe(`${days[0]} folded`);
      await store.run('task.new');
      expect(headings()[0]).toBe(days[0]);
      await store.entry.end();
    });
  });

  it('[CMD-55] [UI-85] on the phone the selection mode stays on through Collapse all, what it picked mapped to the parents shown (R-287)', async () => {
    const localState = createMemoryLocalState();
    const t = await inboxWith(['Call mum'], {
      localState,
      arrangement: { phone: () => true, follow: () => undefined },
    });
    const trip = await t.core.task({ title: 'Plan trip', inbox: true });
    const pack = await t.core.task({ title: 'Pack', parentId: trip });
    await t.store.idle();
    await t.store.run('selection.start');
    t.store.select(pack, 'toggle');
    t.store.select(t.ids[0]!, 'toggle');
    await t.store.idle();
    await t.store.run('view.collapseAll');
    expect([t.store.state.selecting, [...t.store.state.selection].sort()]).toEqual([true, [t.ids[0], trip].sort()]);
  });

  it('[CMD-55] the cursor on a task not selected (a ⌘-click took it out) moves to its parent shown, as a selected one does (review F1 of 9c172f3)', async () => {
    const { store, pack, trip } = await inbox();
    store.select(pack, 'replace');
    store.select(pack, 'toggle'); // out of the selection; the cursor stays on it
    await store.idle();
    expect([store.state.selection, store.state.activeId]).toEqual([[], pack]);
    await store.run('view.collapseAll');
    expect(store.state.activeId).toBe(trip);
  });

  it('[CMD-55] a shown active row keeps its place: Collapse all hides other selected tasks only', async () => {
    const { store, ids, adapter } = await inbox();
    store.select(adapter, 'replace');
    store.select(ids[0]!, 'toggle'); // Call mum, active and shown
    await store.idle();
    await store.run('view.collapseAll');
    expect(store.state.activeId).toBe(ids[0]);
  });

  it('[CMD-55] neither is an undo step', async () => {
    const { store } = await inbox();
    const before = store.state.toast;
    await store.run('view.collapseAll');
    expect(store.state.toast).toBe(before);
  });
});

describe('a fold is the copy’s (ADR 212’s amendment of 2026-11-23, decision 15)', () => {
  /**
   * A view grouped by Priority, every task in it: "Trip" (P3) with "Notes" (P3), "Pack" (P1) and "Book" (P2), so Trip's own
   * row is in P3, and a dimmed copy of it heads Pack in P1 and Book in P2.
   */
  async function trip() {
    const t = await createTestStore();
    const { key, options } = await priorityProperty(t);
    const p = (label: string) => options.find((o) => o.label === label)!.id;
    await t.store.run('view.save', {
      view: { name: 'By priority', filter: { all: [] }, group_by: { by: 'field', field: key } },
    });
    await t.store.openFromSidebar(t.store.state.views.find((v) => v.name === 'By priority')!.id);
    const trip = await t.core.task({ title: 'Trip', props: { priority: p('P3') } });
    const sub = (title: string, label: string) => t.core.task({ title, parentId: trip, props: { priority: p(label) } });
    const [notes, pack, book] = [await sub('Notes', 'P3'), await sub('Pack', 'P1'), await sub('Book', 'P2')];
    await t.store.idle();
    await t.store.rowsInView([trip, notes, pack, book]);
    const shown = () => t.store.listRows.value.flatMap((r) => (r.kind === 'task' ? [r.key] : []));
    const fold = () => foldOf(t.store.state.folds, t.store.state.viewId);
    return { ...t, p, trip, notes, pack, book, shown, fold };
  }

  it('[CMD-55] ← on a dimmed copy folds that copy alone; the task’s own row and its other copy stay open', async () => {
    const t = await trip();
    const copy = `${t.trip}@${t.p('P1')}`;
    expect(t.shown()).toContain(copy);
    t.store.select(copy, 'replace');
    await t.store.idle();
    await t.store.run('tree.collapse');
    expect(t.shown()).not.toContain(`${t.pack}@${t.p('P1')}`);
    expect(t.shown()).toContain(`${t.book}@${t.p('P2')}`); // the copy in P2 still open
    expect(t.shown()).toContain(`${t.notes}@${t.p('P3')}`); // the task's own row too
    expect([isFolded(t.fold(), copy), isFolded(t.fold(), t.trip)]).toEqual([true, false]);
  });

  it('[CMD-55] the task’s own row folds by the task, so its fold follows it to another group', async () => {
    const t = await trip();
    t.store.select(`${t.trip}@${t.p('P3')}`, 'replace');
    await t.store.idle();
    await t.store.run('tree.collapse');
    expect(isFolded(t.fold(), t.trip)).toBe(true); // kept by its id, not by its group
    expect(t.shown()).not.toContain(`${t.notes}@${t.p('P3')}`);
  });

  it('[CMD-55] a chevron folds the copy it is drawn on, as ← does', async () => {
    const t = await trip();
    const copy = `${t.trip}@${t.p('P2')}`;
    await t.store.runControl('tree.collapse', { row: copy }); // the chevron's click, on that row
    expect([
      isFolded(t.fold(), copy),
      isFolded(t.fold(), `${t.trip}@${t.p('P1')}`),
      isFolded(t.fold(), t.trip),
    ]).toEqual([true, false, false]);
  });

  it('[CMD-19] a subtask made by a command (not the entry row) opens the parent’s own row and every copy drawn', async () => {
    const t = await trip();
    const folds = [t.trip, `${t.trip}@${t.p('P1')}`, `${t.trip}@${t.p('P2')}`];
    for (const row of [`${t.trip}@${t.p('P3')}`, folds[1]!, folds[2]!]) {
      t.store.select(row, 'replace');
      await t.store.idle();
      await t.store.run('tree.collapse');
    }
    expect(folds.map((f) => isFolded(t.fold(), f))).toEqual([true, true, true]);
    t.store.select(t.trip, 'replace');
    await t.store.idle();
    await t.store.run('task.newSubtask', { title: 'Map' }); // as the palette or the agent makes it, with its title
    expect(folds.map((f) => isFolded(t.fold(), f))).toEqual([false, false, false]);
  });

  it('[CMD-19] a new subtask from a collapsed copy opens that copy alone', async () => {
    const t = await trip();
    const [inP1, inP2] = [`${t.trip}@${t.p('P1')}`, `${t.trip}@${t.p('P2')}`];
    for (const copy of [inP1, inP2]) {
      t.store.select(copy, 'replace');
      await t.store.idle();
      await t.store.run('tree.collapse');
    }
    t.store.select(inP1, 'replace');
    await t.store.idle();
    await t.store.run('task.newSubtask');
    expect([isFolded(t.fold(), inP1), isFolded(t.fold(), inP2)]).toEqual([false, true]);
  });
});
