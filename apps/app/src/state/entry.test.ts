import { foldOf, isFolded } from '@cinnabar/core';
import { childTitles, readTask, taskByTitle, writtenElsewhere } from '@cinnabar/core/testing';
import { addDays } from '@cinnabar/filter';
import type { LocalState } from '@cinnabar/storage/adapter';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import { createTestStore, inboxWith, memoryHistory, openByDoDate, priorityProperty, type TestStore } from './testing';
import type { Runner } from '../runner';

/** A memory `LocalState` that counts its writes of `collapsed`. */
function countingLocalState() {
  const inner = createMemoryLocalState();
  const writes = { collapsed: 0 };
  const localState: LocalState = {
    ...inner,
    set: async (key, value) => {
      if (key === 'viewFolds') writes.collapsed++; // [DATA-13] ADR 188: the views' folds
      await inner.set(key, value);
    },
  };
  return { localState, writes };
}

async function inboxStore() {
  const counting = countingLocalState();
  const t = await inboxWith([], { localState: counting.localState });
  return { ...t, ...counting };
}

/** The open view's rows, by title and depth. */
async function shownTitles(store: TestStore['store']) {
  await store.rowsInView(store.state.outline.map((i) => i.id)); // as the list does for the rows it draws
  return store.state.outline.map((i) => `${'  '.repeat(i.depth)}${String(store.state.rows.get(i.id)?.title)}`);
}

/** [CMD-22] "Plan trip" with its subtask "Pack" selected, and N pressed: the entry row open below it. */
async function belowPack() {
  const { store, core } = await inboxStore();
  const trip = await core.task({ title: 'Plan trip', inbox: true });
  const pack = await core.task({ title: 'Pack', parentId: trip });
  await store.testing.idle();
  await store.rowsInView([trip, pack]); // as the list does for the rows it draws
  store.testing.select(pack, 'replace');
  await store.testing.idle();
  await store.run('task.newBelow');
  return { store, core, trip, pack };
}

describe('the entry row (ADR 112)', () => {
  it('[CMD-60] [CMD-29] ADR 266 decision 7: in a date group the summary line plans a typed repeat from the group’s day, as Enter writes it', async () => {
    const t = await createTestStore();
    const later = addDays(t.store.state.today, 10);
    const b = await t.core.task({ title: 'B', do_date: later, inbox: false });
    await openByDoDate(t);
    await t.store.rowsInView([b]);
    t.store.testing.select(b, 'replace');
    await t.store.testing.idle();
    await t.store.run('task.newBelow'); // the entry row in B's day's group
    const values = { tags: [], props: {}, repeat: { phrase: 'every day', time: null } };
    const answer = await t.store.quickEntry.value.repeatPreview?.({ title: 'Daily', values, clear: undefined });
    expect(answer?.ok && answer.value.dates.do_date?.date).toBe(later); // from the group's day, not today
  });

  it('[CMD-60] [CMD-22] [CMD-19] [CMD-29] B-138: the summary line plans a typed repeat for the place Enter makes the task: below a task under its parent as stored, moved elsewhere too; a subtask; the top level', async () => {
    const { store, core } = await inboxStore();
    const [soon, later] = [addDays(store.state.today, 2), addDays(store.state.today, 5)];
    const trip = await core.task({ title: 'Plan trip', inbox: true, due_date: soon });
    const house = await core.task({ title: 'Move house', inbox: true, due_date: later });
    const pack = await core.task({ title: 'Pack', parentId: trip });
    await store.testing.idle();
    await store.rowsInView([trip, house, pack]);
    const values = { tags: [], props: {}, repeat: { phrase: 'every day', time: null } };
    const planned = async (field: 'due_date' | 'do_date' = 'due_date') => {
      const answer = await store.quickEntry.value.repeatPreview?.({ title: 'Book train', values, clear: undefined });
      return answer?.ok ? answer.value.dates[field]?.date : answer;
    };
    store.testing.select(pack, 'replace');
    await store.testing.idle();
    await store.run('task.newBelow'); // below Pack: under Plan trip, whose due date it inherits and repeats from
    expect(await planned()).toBe(soon);
    const asked = store.quickEntry.value.repeatPreview;
    await writtenElsewhere(core, 'task', pack, { parent_id: house }); // another device moves Pack before the refresh comes
    expect(await planned()).toBe(later); // as the write will read it
    await store.testing.idle(); // the refresh: a new previewer, so the line drawn is asked again (review F2 of fb8a2e2)
    expect(store.quickEntry.value.repeatPreview).not.toBe(asked);
    await store.entry.end('Book train', values);
    expect(await childTitles(core, house)).toContain('Book train');
    store.testing.select(trip, 'replace');
    await store.testing.idle();
    await store.run('task.newSubtask'); // a subtask of Plan trip
    expect(await planned()).toBe(soon);
    await store.entry.end(); // nothing typed: nothing made
    store.testing.select(trip, 'toggle');
    await store.testing.idle();
    await store.run('task.new'); // nothing selected: a top-level task in the Inbox, with no date to inherit: its do date, today
    expect(store.state.entry?.parent).toBeNull();
    expect(await planned('do_date')).toBe(store.state.today);
    await store.entry.end();
  });

  it('[CMD-19] [UI-52] ⇧N on a collapsed parent: it expands, kept on this device, and the row opens right below it as its first subtask', async () => {
    const { store, core, localState, faults } = await inboxStore();
    const trip = await core.task({ title: 'Plan trip', inbox: true });
    await core.task({ title: 'Pack', parentId: trip });
    await store.testing.idle();
    store.testing.select(trip, 'replace');
    await store.testing.idle(); // a command's target is pinned when queued (ADR 055)
    await store.run('tree.collapse');
    const kept = async () =>
      ((await localState.get('viewFolds')) as Record<string, { except: string[] }>)[store.state.viewId]?.except; // [DATA-13] the Inbox's fold
    expect(await kept()).toEqual([trip]);

    await store.run('task.newSubtask');
    expect(await kept()).toEqual([]);
    expect(store.entryRow.value).toEqual({ anchorKey: store.state.activeId, depth: 1, placeholder: 'New subtask' });
    await store.entry.end('Book train');
    expect(store.state.entry).toBeNull();
    expect(await shownTitles(store)).toEqual(['Plan trip', '  Book train', '  Pack']);
    expect(faults).toEqual([]);
  });

  it('[CMD-27] [UI-18] a drag started on the list while the entry row holds a title, with the queue busy, keeps the title (R-153)', async () => {
    let post: Runner['post'] = () => undefined;
    const { store, core, ids } = await inboxWith(['Pack'], { exposeQueue: (p) => (post = p) });
    await store.run('task.new');
    let release = (): void => undefined;
    const held = new Promise<void>((r) => (release = r));
    post(() => held, 'Hold the queue'); // a synced refresh, say
    const ended = store.entry.end('Book train'); // the press on a row ends the entry, keeping the title (the list's capture handler)
    store.startDrag(ids[0]!, 0, 0); // and that press starts a drag
    store.cancelDrag();
    release();
    await ended;
    await store.testing.idle();
    expect([store.state.entry, store.state.drag]).toEqual([null, null]);
    expect((await childTitles(core, null)).sort()).toEqual(['Book train', 'Pack']);
  });

  it('[UI-18] ADR 055: a drag started right after a ⌘-click, with the queue busy, drags what the ⌘-click selected (R-153 review F1)', async () => {
    let post: Runner['post'] = () => undefined;
    const { store, ids } = await inboxWith(['Pack', 'Book train'], { exposeQueue: (p) => (post = p) });
    const [pack, train] = ids as [string, string];
    await store.testing.select(pack, 'replace');
    await store.testing.idle();
    let release = (): void => undefined;
    const held = new Promise<void>((r) => (release = r));
    post(() => held, 'Hold the queue');
    store.testing.select(train, 'toggle'); // ⌘-click
    store.startDrag(train, 0, 0); // then a drag from it
    release();
    await store.testing.idle();
    expect(store.state.drag?.ids.slice().sort()).toEqual([pack, train].sort());
    expect(store.state.selection.slice().sort()).toEqual([pack, train].sort());
    store.cancelDrag();
    await store.testing.idle();
    expect(store.state.drag).toBeNull();
  });

  it('[CMD-27] ⇧Enter keeps the row open for the next task; Tab nests it under the task just entered, ⇧Tab moves it back out; Enter adds and ends', async () => {
    const { store, core } = await inboxStore();
    await store.run('task.new');
    expect(store.entryRow.value?.placeholder).toBe('New task');
    await store.entry.submit('Plan trip'); // ⇧Enter
    const trip = (await taskByTitle(core, 'Plan trip')).id;
    expect(store.state.entry?.previous).toBe(trip);

    await store.entry.indent();
    expect(store.state.entry?.parent).toBe(trip);
    expect(store.entryRow.value?.placeholder).toBe('New subtask');
    await store.entry.submit('Book train');
    await store.entry.outdent();
    expect([store.state.entry?.parent, store.state.entry?.previous]).toEqual([null, trip]);
    await store.entry.end('Pack');

    expect(store.state.entry).toBeNull();
    expect((await childTitles(core, null)).sort()).toEqual(['Pack', 'Plan trip']);
    expect(await childTitles(core, trip)).toEqual(['Book train']);
  });

  it('[CMD-27] Esc with nothing typed ends the row and creates nothing; Tab with no task above does nothing', async () => {
    const { store, core } = await inboxStore();
    await store.run('task.new');
    await store.entry.indent();
    expect(store.state.entry?.parent).toBeNull();
    await store.entry.end('  ');
    expect(store.state.entry).toBeNull();
    expect(await childTitles(core, null)).toEqual([]);
  });

  it('[CMD-22] N with one task selected opens the row at its level, below it, and the new task gets its parent', async () => {
    const { store, core, trip } = await belowPack();
    expect(store.state.entry?.parent).toBe(trip);
    expect(store.entryRow.value?.depth).toBe(1);
    await store.entry.end('Book train');
    expect((await childTitles(core, trip)).sort()).toEqual(['Book train', 'Pack']);
  });

  it('[CMD-27] [CMD-29] B-170: in a view sorted by fields, Tab after N on a task nests the new task under that task, not under the row drawn above it at the end', async () => {
    const { store, core } = await inboxStore();
    const apples = await core.task({ title: 'Apples', inbox: true });
    const pears = await core.task({ title: 'Pears', inbox: true });
    await store.run('view.save', {
      view: {
        name: 'Fruit',
        filter: { field: 'title', op: 'contains', value: 's' },
        sort: { kind: 'fields', fields: [{ field: 'title', dir: 'asc' }] },
      },
    });
    await store.openFromSidebar(store.state.views.find((v) => v.name === 'Fruit')!.id);
    await store.testing.idle();
    await store.rowsInView([apples, pears]);
    for (const on of [apples, pears]) {
      // twice (pattern J); the first fails without the fix (Pears is drawn above the row)
      store.testing.select(on, 'replace');
      await store.testing.idle();
      await store.run('task.newBelow'); // N: the row at the end, where the sort puts a new task
      await store.entry.indent(); // Tab
      expect(store.state.entry?.parent).toBe(on);
      await store.entry.end('Wash');
      expect(await childTitles(core, on)).toEqual(['Wash']);
    }
  });

  it('[CMD-29] [CMD-27] the task the row follows undone while it is open: the row goes where a new task on its level goes, drawn there and created there; ⇧Tab and Tab act from there, no error (R-274)', async () => {
    const { store, core, trip } = await belowPack();
    await core.task({ title: 'Tickets', parentId: trip }); // a sibling after the task that will go (review F1 of bc3b71d)
    await store.testing.idle();
    await store.entry.submit('Book train'); // ⇧Enter: the row now follows it
    expect(await childTitles(core, trip)).toEqual(['Pack', 'Book train', 'Tickets']);
    await store.run('edit.undo'); // the toast's Undo, in the phone's sheet
    expect(await childTitles(core, trip)).toEqual(['Pack', 'Tickets']);
    expect(store.entryRow.value).toEqual({
      anchorKey: store.listRows.value.at(-1)?.key,
      depth: 1,
      placeholder: 'New subtask',
    }); // drawn at the level's end
    await store.entry.outdent(); // straight after the undo (review F5 of bc3b71d)
    expect(store.state.entry?.parent).toBeNull();
    await store.entry.indent();
    expect(store.state.entry?.parent).toBe(trip);
    await store.entry.end('Buy tickets');
    expect(store.state.toast?.message).not.toMatch(/sibling/);
    expect(await childTitles(core, trip)).toEqual(['Pack', 'Tickets', 'Buy tickets']); // where the row was drawn
  });

  it('[CMD-29] [INV-11] [VIEW-05] in a task’s pinned view, ⌘N opens the row among its subtasks, where Enter puts the task: nothing moves; ⇧Tab goes no further out', async () => {
    const { store, core } = await inboxStore();
    const trip = await core.task({ title: 'Plan trip', inbox: true });
    const pack = await core.task({ title: 'Pack', parentId: trip });
    await store.testing.idle();
    store.testing.select(trip, 'replace');
    await store.testing.idle();
    await store.run('task.pinAsView', { groupId: null }); // the owner's "Cinnabar" view: open & under:"Plan trip"
    store.testing.select(pack, 'replace'); // the selection doesn't choose the level of ⌘N
    await store.testing.idle();
    await shownTitles(store);
    await store.run('task.new');
    const keyOf = (id: string) => store.listRows.value.find((r) => r.kind === 'task' && r.id === id)?.key;
    expect(store.entryRow.value).toEqual({ anchorKey: keyOf(pack), depth: 1, placeholder: 'New subtask' }); // not above Plan trip
    await store.entry.outdent();
    expect(store.state.entry?.parent).toBe(trip); // no further out: a task there would move back under Plan trip
    await store.entry.end('Book train');
    expect(await shownTitles(store)).toEqual(['Plan trip', '  Pack', '  Book train']); // where the row was drawn
  });

  it('[CMD-29] [VIEW-05] an empty pinned view draws its task above the row; the last subtask leaving keeps it; N on that task does as ⌘N (review F1, F2 of 182e34d)', async () => {
    const { store, core } = await inboxStore();
    const trip = await core.task({ title: 'Plan trip', inbox: true });
    await store.testing.idle();
    store.testing.select(trip, 'replace');
    await store.testing.idle();
    await store.run('task.pinAsView', { groupId: null }); // nothing under Plan trip yet: the view draws nothing
    expect(await shownTitles(store)).toEqual([]);
    await store.run('task.new');
    expect(await shownTitles(store)).toEqual(['Plan trip']); // drawn as context while the row is open under it
    expect(store.state.outline[0]?.dimmed).toBe(true);
    const keyOf = (id: string) => store.listRows.value.find((r) => r.kind === 'task' && r.id === id)?.key;
    expect(store.entryRow.value).toEqual({ anchorKey: keyOf(trip), depth: 1, placeholder: 'New subtask' });
    await store.entry.submit('Pack'); // ⇧Enter
    const pack = (await taskByTitle(core, 'Pack')).id;
    expect(await shownTitles(store)).toEqual(['Plan trip', '  Pack']); // nothing moved
    await writtenElsewhere(core, 'task', pack, { status: 'done' }); // another device completes the last subtask
    await store.testing.idle();
    expect(await shownTitles(store)).toEqual(['Plan trip']);
    expect([store.state.entry?.parent, store.entryRow.value?.depth]).toEqual([trip, 1]); // still under it
    await store.entry.end('');
    store.testing.select(trip, 'replace'); // as a tap on its dimmed row does
    await store.testing.idle();
    await store.run('task.newBelow'); // N on the dimmed task: below it is outside the view
    expect(store.state.entry?.parent).toBe(trip);
    await store.entry.end('');
    await store.testing.idle();
    expect(await shownTitles(store)).toEqual([]); // drawn only for the row: gone with it
  });

  it('[CMD-29] only the view’s own parent is kept drawn for the row: a parent Tab chose leaving moves the row out; Back or Esc takes a parent drawn only for the row (review F1, F2 of 3ca6efd)', async () => {
    const { store, core, trip, pack } = await belowPack(); // the Inbox, the row below Pack
    await store.entry.indent(); // Tab: under Pack
    expect(store.state.entry?.parent).toBe(pack);
    await writtenElsewhere(core, 'task', pack, { status: 'done' }); // another device completes it
    await store.testing.idle();
    expect(store.state.entry?.parent).toBe(trip); // out to the level still drawn, not kept under a done task
    await store.entry.end('');
    const pinned = await inboxStore();
    const errand = await pinned.core.task({ title: 'Errands', inbox: true });
    await pinned.store.testing.idle();
    pinned.store.testing.select(errand, 'replace');
    await pinned.store.testing.idle();
    await pinned.store.run('task.pinAsView', { groupId: null });
    await pinned.store.run('task.new');
    expect(await shownTitles(pinned.store)).toEqual(['Errands']);
    await pinned.store.run('detail.close'); // Esc, as the keys run it
    await pinned.store.testing.idle();
    expect([pinned.store.state.entry, await shownTitles(pinned.store)]).toEqual([null, []]);
  });

  it('[CMD-29] another view opened under the open row (a key, a reminder’s click) draws nothing of the pinned view’s parent: the row leaves it as the list empties for the new view (review F1 of 040068f)', async () => {
    const { store, core } = await inboxStore();
    const errand = await core.task({ title: 'Errands', inbox: true });
    await store.testing.idle();
    store.testing.select(errand, 'replace');
    await store.testing.idle();
    await store.run('task.pinAsView', { groupId: null });
    await store.run('task.new');
    expect(await shownTitles(store)).toEqual(['Errands']);
    await store.run('view.jump.2'); // Today, the row's text kept (B-144)
    await store.testing.idle();
    expect(store.state.entry?.parent).toBeNull(); // the list emptied while Today is read: the row's parent left, the row went out first
    expect(await shownTitles(store)).toEqual([]); // so Today draws nothing of the pinned view's parent
  });

  it('[CMD-29] [VIEW-18] in Upcoming, ⌘N opens the row in the group its rule gives the task (tomorrow), where Enter puts it; a group not drawn yet, where it will be, its heading drawn with the row (B-169)', async () => {
    const { store, core } = await inboxStore();
    const tomorrow = addDays(store.state.today, 1);
    const later = await core.task({ title: 'Renew passport', do_date: addDays(store.state.today, 5) });
    await store.run('view.jump.3'); // Upcoming: by do date, grouped by it; a new task's do date is tomorrow
    const keyOf = (id: string) => store.listRows.value.find((r) => r.kind === 'task' && r.id === id)?.key;
    await shownTitles(store);
    await store.run('task.new');
    expect(store.entryRow.value).toEqual({ anchorKey: `h:${tomorrow}`, depth: 0, placeholder: 'New task' }); // B-169: Tomorrow's heading drawn with it, before the later group
    expect(store.listRows.value.map((r) => r.key)).toEqual([
      `h:${tomorrow}`,
      `h:${addDays(store.state.today, 5)}`,
      keyOf(later),
    ]);
    await store.entry.end('Call mum');
    const mum = (await taskByTitle(core, 'Call mum')).id;
    expect(store.state.outline.map((i) => [i.id, i.groupValue])).toEqual([
      [mum, tomorrow],
      [later, addDays(store.state.today, 5)],
    ]);
    await store.run('task.new');
    expect(store.entryRow.value?.anchorKey).toBe(keyOf(mum)); // the end of Tomorrow's group, not the list's
    await store.entry.end('Book train');
    expect(await shownTitles(store)).toEqual(['Call mum', 'Book train', 'Renew passport']);
  });

  it('the entry row gives quick entry the account’s properties and its tags, loaded when the row opens', async () => {
    const { store, core } = await inboxStore();
    await core.task({ title: 'Plan trip', inbox: true, tags: ['travel'] });
    await store.testing.idle();
    await store.run('task.new');
    expect(store.quickEntry.value.tags).toEqual(['travel']);
    expect(store.quickEntry.value.properties).toEqual((await core.schema()).properties);
  });

  it('expanding or collapsing keeps this device’s collapsed rows, written only when they change (one writer, ADR 112 unit 6)', async () => {
    const { store, core, writes } = await inboxStore();
    const trip = await core.task({ title: 'Plan trip', inbox: true });
    await core.task({ title: 'Pack', parentId: trip });
    await store.testing.idle();
    store.testing.select(trip, 'replace');
    await store.testing.idle(); // a command's target is pinned when queued (ADR 055)
    await store.run('tree.expand');
    expect(writes.collapsed).toBe(0);
    await store.run('tree.collapse');
    await store.run('tree.collapse');
    expect(writes.collapsed).toBe(1);
    expect(isFolded(foldOf(store.state.folds, store.state.viewId), trip)).toBe(true);
  });
});

describe('[UI-25] ADR 187 point 4: the task the phone’s sheet made, shown once it closes', () => {
  /** The Inbox with many tasks before, in the phone's arrangement, the sheet open for a new task. */
  async function sheetOpen(phone = true) {
    const memory = memoryHistory();
    const t = await inboxWith(['First', 'Second', 'Third'], {
      arrangement: { phone: () => phone, follow: () => undefined },
      history: memory.host,
    });
    t.store.testing.select(t.ids[0]!, 'replace');
    await t.store.run('task.new');
    expect(t.store.state.entry).not.toBeNull();
    return { ...t, memory };
  }
  const titleOf = (store: TestStore['store'], id: string | undefined) =>
    id ? store.state.rows.get(id)?.title : undefined;

  it('[UI-25] Add another, then Add: the list selects the last task made and rings it', async () => {
    const { store } = await sheetOpen();
    await store.entry.submit('Call mum'); // Add another
    await store.entry.end('Book train'); // Add
    await store.testing.idle();
    expect(store.state.selection.map((id) => titleOf(store, id))).toEqual(['Book train']);
    expect(titleOf(store, store.state.made ?? undefined)).toBe('Book train');
    expect(store.state.activeId).toBe(store.state.made); // the list scrolls to its active row
  });

  it('[UI-25] Add another, then the sheet closed with nothing typed (Esc, or Back): the last task made is shown', async () => {
    const { store } = await sheetOpen();
    await store.entry.submit('Call mum');
    await store.entry.end(); // Esc
    await store.testing.idle();
    expect(store.state.selection.map((id) => titleOf(store, id))).toEqual(['Call mum']);
    const back = await sheetOpen();
    await back.store.entry.submit('Pay rent');
    back.memory.back(); // Back closes the sheet as an overlay
    await back.store.testing.idle();
    await back.store.testing.idle(); // the job the close posted, after Back's own
    expect(back.store.state.entry).toBeNull();
    expect(back.store.state.selection.map((id) => titleOf(back.store, id))).toEqual(['Pay rent']);
  });

  it('[UI-25] nothing made, the task made undone, or the desktop’s entry row: the selection is left as it was, nothing ringed', async () => {
    const none = await sheetOpen();
    await none.store.entry.end();
    await none.store.testing.idle();
    expect([none.store.state.selection, none.store.state.made]).toEqual([[none.ids[0]], null]);
    const undone = await sheetOpen();
    await undone.store.entry.submit('Call mum');
    await undone.store.run('edit.undo'); // the toast's Undo, in the sheet
    await undone.store.entry.end();
    await undone.store.testing.idle();
    expect(undone.store.state.made).toBeNull();
    const desktop = await sheetOpen(false); // the row is where the task appears: nothing to bring into view
    await desktop.store.entry.end('Call mum');
    await desktop.store.testing.idle();
    expect([desktop.store.state.selection, desktop.store.state.made]).toEqual([[desktop.ids[0]], null]);
  });
});

describe('the entry row and the "At a set time" section ([VIEW-20], ADR 203; review E1 of 9b0fdb4)', () => {
  /** Today (times first, earliest first), with these tasks made, each at a set time today unless given none; the rows drawn. */
  async function today(tasks: readonly { title: string; time?: string; parent?: string }[]) {
    const t = await createTestStore();
    await t.store.run('view.jump.2'); // Today
    const ids = new Map<string, string>();
    for (const k of tasks) {
      const id = await t.core.task({
        title: k.title,
        do_date: t.core.ctx.clock.today(),
        ...(k.time ? { do_time: k.time } : {}),
        ...(k.parent ? { parentId: ids.get(k.parent) as string } : {}),
      });
      ids.set(k.title, id);
    }
    await t.store.testing.idle();
    await t.store.rowsInView([...ids.values()]);
    return {
      ...t,
      id: (title: string) => ids.get(title) as string,
      keys: () => t.store.listRows.value.flatMap((r) => (r.kind === 'task' ? [r.key] : [])),
    };
  }
  const pick = async (t: Awaited<ReturnType<typeof today>>, title: string) => {
    t.store.testing.select(t.id(title), 'replace');
    await t.store.testing.idle();
  };

  it('[VIEW-20] [CMD-22] N after a section task with no row in the tree: right below its section row, at the top level; the new task is its next sibling', async () => {
    const t = await today([
      { title: 'Standup', time: '09:30' },
      { title: 'Lunch', time: '12:00' },
    ]);
    expect(t.keys()).toEqual([`~${t.id('Standup')}`, `~${t.id('Lunch')}`]);
    await pick(t, 'Standup');
    await t.store.run('task.newBelow');
    expect(t.store.entryRow.value).toMatchObject({ anchorKey: `~${t.id('Standup')}`, depth: 0 });
    await t.store.entry.indent(); // Tab: under the task it follows, its next sibling's previous
    expect(t.store.state.entry?.parent).toBe(t.id('Standup'));
  });

  it('[VIEW-20] [CMD-22] N after a section task drawn in the tree too: after its subtree there, where the new task goes', async () => {
    const t = await today([
      { title: 'Plan', time: '09:00' },
      { title: 'Book rooms', parent: 'Plan' },
    ]); // its subtask draws it below, dimmed
    await pick(t, 'Plan');
    await t.store.run('task.newBelow');
    expect(t.store.entryRow.value).toMatchObject({ anchorKey: t.id('Book rooms'), depth: 0 });
  });

  it('[VIEW-20] [CMD-19] ⇧N on a section row: right below it, one level in; the new task is its subtask', async () => {
    const t = await today([{ title: 'Standup', time: '09:30' }]);
    await pick(t, 'Standup');
    await t.store.run('task.newSubtask');
    expect(t.store.entryRow.value).toMatchObject({ anchorKey: `~${t.id('Standup')}`, depth: 1 });
    expect(t.store.state.entry?.parent).toBe(t.id('Standup'));
  });

  it('[VIEW-20] [CMD-27] Tab stops at a section row the new task doesn’t follow: a new task at the list’s end isn’t nested under the latest time', async () => {
    const t = await today([
      { title: 'Standup', time: '09:30' },
      { title: 'Lunch', time: '12:00' },
    ]);
    await t.store.run('task.new');
    await t.store.entry.indent();
    expect(t.store.state.entry?.parent).toBeNull();
  });
});

describe('the entry row in a view grouped by priority (ADR 212 decision 5)', () => {
  /** A view grouped by Priority, times first, with these tasks (at a set time today when given one); every row drawn. */
  async function byPriority(
    tasks: readonly { title: string; priority?: 'P1' | 'P2' | 'P3'; parent?: string; time?: string }[],
  ) {
    const t = await createTestStore();
    const priority = await priorityProperty(t);
    const { options } = priority;
    const p = (label: string) => options.find((o) => o.label === label)!.id;
    await t.store.run('view.save', {
      view: {
        name: 'By priority',
        filter: { all: [] },
        group_by: { by: 'field', field: priority.key },
        sort: { kind: 'manual', times: 'asc' },
      },
    });
    await t.store.openFromSidebar(t.store.state.views.find((v) => v.name === 'By priority')!.id);
    const ids = new Map<string, string>();
    for (const k of tasks) {
      const at = k.time ? { do_date: t.core.ctx.clock.today(), do_time: k.time } : {};
      ids.set(
        k.title,
        await t.core.task({
          title: k.title,
          ...at,
          ...(k.parent ? { parentId: ids.get(k.parent) as string } : {}),
          ...(k.priority ? { props: { priority: p(k.priority) } } : {}),
        }),
      );
    }
    await t.store.testing.idle();
    await t.store.rowsInView([...ids.values()]);
    const id = (title: string) => ids.get(title) as string;
    const priorityOf = async (title: string) =>
      (await readTask(t.core, (await taskByTitle(t.core, title)).id)).priority ?? null;
    return { ...t, p, id, priorityOf };
  }

  it('[CMD-29] [VIEW-18] [VIEW-20] B-168: N on a task drawn only in the "At a set time" section makes a task in that task’s group', async () => {
    const t = await byPriority([
      { title: 'Standup', priority: 'P2', time: '09:30' },
      { title: 'Plan', priority: 'P1' },
    ]);
    expect(
      t.store.listRows.value.filter((r) => r.kind === 'task' && r.id === t.id('Standup')).map((r) => r.key),
    ).toEqual([`~${t.id('Standup')}`]); // D117: no copy below
    for (const run of ['task.newBelow', 'task.newSubtask'] as const) {
      // N, then ⇧N
      t.store.testing.select(t.id('Standup'), 'replace');
      await t.store.testing.idle();
      await t.store.run(run);
      expect(t.store.state.entry?.group).toBe(t.p('P2'));
      await t.store.entry.end(`Notes ${run}`);
      expect(await t.priorityOf(`Notes ${run}`)).toBe(t.p('P2'));
    }
  });

  it('[CMD-29] ADR 212’s amendment, point 7: the summary line’s option is the one Enter writes; below a P1 task, P1', async () => {
    const t = await byPriority([
      { title: 'Plan', priority: 'P2' },
      { title: 'Ship', priority: 'P1' },
    ]);
    const shown = async () => {
      const g = await t.store.quickEntry.value.groupValue?.ask({});
      return g?.kind === 'property' ? g.option : undefined;
    };
    for (const [below, option] of [
      ['Plan', 'P2'],
      ['Ship', 'P1'],
    ] as const) {
      t.store.testing.select(t.id(below), 'replace');
      await t.store.testing.idle();
      await t.store.run('task.newBelow');
      expect(await shown()).toBe(t.p(option));
      await t.store.entry.end(`After ${below}`);
      expect(await t.priorityOf(`After ${below}`)).toBe(t.p(option));
    }
  });

  it('[CMD-29] [VIEW-18] B-169: ⌘N where no task is under "No value" draws its heading with the row, where the group will be', async () => {
    const t = await byPriority([
      { title: 'Plan', priority: 'P2' },
      { title: 'Ship', priority: 'P3' },
    ]);
    expect(t.store.listRows.value.flatMap((r) => (r.kind === 'group' ? [r.title] : []))).toEqual(['P2', 'P3']);
    await t.store.run('task.new');
    expect(t.store.listRows.value.flatMap((r) => (r.kind === 'group' ? [r.title] : []))).toEqual([
      'P2',
      'P3',
      'No value',
    ]);
    expect(t.store.entryRow.value?.anchorKey).toBe('h:');
    await t.store.entry.end();
    expect(t.store.listRows.value.flatMap((r) => (r.kind === 'group' ? [r.title] : []))).toEqual(['P2', 'P3']); // gone with the row
  });

  it('[CMD-29] [VIEW-18] review F1 of cdae5a0: the task the row followed leaving moves the row to its level in its own group, drawn there, and its task takes it', async () => {
    const t = await byPriority([
      { title: 'Plan', priority: 'P2' },
      { title: 'Ship', priority: 'P3' },
    ]);
    t.store.testing.select(t.id('Plan'), 'replace');
    await t.store.testing.idle();
    await t.store.run('task.newBelow');
    await t.store.run('task.delete', undefined, t.store.testing.on([t.id('Plan')])); // as from another window
    await t.store.testing.idle();
    expect(t.store.state.entry).toMatchObject({ parent: null, place: 'last', group: t.p('P2') });
    expect(t.store.entryRow.value?.anchorKey).toBe(`h:${t.p('P2')}`); // under P2's heading, drawn with it, not at the end under P3
    await t.store.entry.end('Notes');
    expect(await t.priorityOf('Notes')).toBe(t.p('P2'));
  });

  it('[CMD-29] [VIEW-20] review F2 of cdae5a0: N on a section row whose task is drawn below too, in another group (as context): the group it is drawn below in', async () => {
    const t = await byPriority([
      { title: 'Plan', priority: 'P1', time: '09:00' },
      { title: 'Book', priority: 'P2', parent: 'Plan' },
    ]);
    expect(t.store.listRows.value.flatMap((r) => (r.kind === 'task' && r.id === t.id('Plan') ? [r.key] : []))).toEqual([
      `~${t.id('Plan')}`,
      `${t.id('Plan')}@${t.p('P2')}`,
    ]);
    t.store.testing.select(t.id('Plan'), 'replace');
    await t.store.testing.idle();
    await t.store.run('task.newBelow'); // drawn after Plan's subtree in P2, where its task goes
    expect(t.store.state.entry?.group).toBe(t.p('P2'));
  });

  /** Trip, with no priority, drawn dimmed in P1 and in P2 for its subtasks; ⇧N on its copy in P2 (its second). */
  async function underTripInP2() {
    const t = await byPriority([
      { title: 'Trip' },
      { title: 'Pack', priority: 'P1', parent: 'Trip' },
      { title: 'Book', priority: 'P2', parent: 'Trip' },
    ]);
    t.store.testing.select(`${t.id('Trip')}@${t.p('P2')}`, 'replace');
    await t.store.testing.idle();
    await t.store.run('task.newSubtask');
    expect(t.store.state.entry?.group).toBe(t.p('P2'));
    return t;
  }

  it('[CMD-29] [CMD-27] B-166: after ⇧Enter the row keeps its group, not the first copy’s of its parent nor the heading above it', async () => {
    const t = await underTripInP2();
    await t.store.entry.submit('Tickets'); // ⇧Enter
    expect(t.store.state.entry?.group).toBe(t.p('P2'));
    await t.store.entry.end('Visa');
    expect([await t.priorityOf('Tickets'), await t.priorityOf('Visa')]).toEqual([t.p('P2'), t.p('P2')]);
  });

  it('[CMD-29] B-167: its parent leaving moves the row out a level and keeps its group', async () => {
    const t = await underTripInP2();
    await t.store.run('task.delete', undefined, t.store.testing.on([t.id('Trip')])); // as from another window: the row's parent goes
    await t.store.testing.idle();
    expect(t.store.state.entry).toMatchObject({ parent: null, group: t.p('P2') });
    await t.store.entry.end('Tickets');
    expect(await t.priorityOf('Tickets')).toBe(t.p('P2'));
  });
});
