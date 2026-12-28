import { updatedByText, zonedClock } from '@cinnabar/core';
import { fixedClock, writtenElsewhere } from '@cinnabar/core/testing';
import { describe, expect, it } from 'vitest';
import { bulkShown, createTestStore, detailShown, jumpTo, type TestStore } from './testing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';

type Store = TestStore['store'];

/** Whether the palette offers "Close side pane" ([CMD-50]: only while the pane shows something). */
async function offersClosePane(store: Store) {
  await store.run('palette.open');
  const offered = store
    .pickerProps()!
    .items.some((i) => 'pick' in i && i.pick.kind === 'command' && i.pick.id === 'pane.close');
  store.closePicker();
  return offered;
}

/** All tasks with a trip (a deadline and Someday, which subtasks inherit) and two subtasks with a priority; every row loaded, as the list does. */
async function tripTasks() {
  const t = await createTestStore();
  await t.store.run('property.create', {
    key: 'priority',
    name: 'Priority',
    type: 'select',
    options: [{ label: 'P1' }, { label: 'P2' }],
  });
  await jumpTo(t.store, 'All tasks');
  const [p1, p2] = (await t.core.schema()).properties.find((p) => p.name === 'Priority')!.options!.map((o) => o.id);
  const trip = await t.core.task({ title: 'Trip', deadline: '2026-10-03', someday: true, tags: ['travel'] });
  const train = await t.core.task({ title: 'Book train', parentId: trip, tags: ['travel'], props: { priority: p1 } });
  const hotel = await t.core.task({
    title: 'Book hotel',
    parentId: trip,
    do_date: '2026-09-30',
    tags: ['travel', 'call'],
    props: { priority: p2 },
  });
  await t.store.testing.idle();
  await t.store.rowsInView([trip, train, hotel]);
  return { ...t, trip, train, hotel };
}

async function selectOnly(store: Store, ...ids: string[]) {
  store.testing.select(ids[0]!, 'replace');
  for (const id of ids.slice(1)) store.testing.select(id, 'toggle');
  await store.testing.idle();
}

/** Selects these tasks and opens the side pane for them, as it is drawn. */
async function paneFor(store: Store, ...ids: string[]) {
  await selectOnly(store, ...ids);
  await store.run('detail.open');
}

/** Whether the palette offers `id` on what is selected now. */
async function paletteOffers(store: Store, id: string) {
  await store.run('palette.open');
  const offered = store.pickerProps()!.items.some((i) => 'pick' in i && i.pick.kind === 'command' && i.pick.id === id);
  store.closePicker();
  return offered;
}

describe('the side pane (ADR 112)', () => {
  it('[UI-103] [UI-51] R-425: the Repeat row opens the picker exactly when the palette offers Repeat…: a task, a done one, several with a done one', async () => {
    const { store, core, trip, train, hotel } = await tripTasks();
    await store.run('task.toggleComplete', undefined, store.testing.on([train])); // done
    const picks = () => detailShown(store)?.task.repeat?.picks ?? bulkShown(store)?.repeat?.picks;
    for (const ids of [[hotel], [train], [trip, hotel], [hotel, train]]) {
      await paneFor(store, ...ids);
      expect(picks(), ids.join()).toBe(await paletteOffers(store, 'task.setRepeat'));
    }
    await paneFor(store, train);
    expect(picks()).toBe(false); // a done task: Repeat… isn't offered ([CMD-58])
    const unloaded = await core.task({ title: 'Filed', status: 'done' }); // the list hasn't loaded its row: unknown, offered (D137), where the old rule said no
    await store.testing.idle();
    await paneFor(store, hotel, unloaded); // several: the pane reads them from storage, the commands from the rows loaded
    expect(picks()).toBe(await paletteOffers(store, 'task.setRepeat'));
    expect(picks()).toBe(true); // core refuses the done one by name, as the palette's would
    await paneFor(store, hotel);
    expect(picks()).toBe(true);
  });

  it('[UI-05] [UI-44] one task’s pane: its fields, where inherited values come from, its path and its properties', async () => {
    const { store, core, trip, train } = await tripTasks();
    await paneFor(store, train);
    expect(bulkShown(store)).toBeNull();
    const d = detailShown(store)!;
    expect(d.task).toMatchObject({
      id: train,
      title: 'Book train',
      notes: null,
      status: 'open',
      dates: { do_date: null, due_date: null, deadline: { day: '2026-10-03', text: 'Sat 3 Oct' } },
      tags: ['travel'],
    });
    expect(d.task.footer).toBe(`Created 27 Sep · ${updatedByText(core.ctx.device)} just now`); // the created date in the clock's zone
    expect(d.task.inherited).toEqual({ deadline: 'Trip' });
    expect(d.task.flags.someday).toEqual({ own: null, effective: true, from: 'Trip', follow: 'As parent (yes)' });
    expect(d.task.flags.inbox).toMatchObject({ own: null, effective: false }); // [DATA-63] Trip was made with a tag and Someday, so processed
    expect(d.breadcrumb).toEqual(['Trip']);
    const seat = await core.task({ title: 'Pick a seat', parentId: train });
    await store.testing.idle();
    await store.rowsInView([seat]);
    await paneFor(store, seat);
    expect(detailShown(store)!.breadcrumb).toEqual(['Trip', 'Book train']); // from the top
    expect(d.properties.find((p) => p.name === 'Priority')).toMatchObject({
      display: 'P1',
      unknown: false,
      setWithP: true,
    });

    await paneFor(store, trip); // its own values: nothing comes from elsewhere
    expect(detailShown(store)!.task.inherited).toEqual({});
    expect(detailShown(store)!.task.flags.someday).toEqual({
      own: true,
      effective: true,
      from: undefined,
      follow: 'Not set (no)',
    }); // a top-level task: no parent to follow
    expect(detailShown(store)!.breadcrumb).toEqual([]);
  });

  it('[UI-44] the choice to follow the parent names the parent’s value, also while the task holds its own (ADR 151)', async () => {
    const { store, train } = await tripTasks(); // Trip holds Someday: yes; Book train follows it
    await paneFor(store, train);
    expect(detailShown(store)!.task.flags.someday.follow).toBe('As parent (yes)');
    await store.run('task.setFlag', { field: 'someday', value: false }, store.testing.on([train]));
    await store.rowsInView([train]);
    await paneFor(store, train);
    // It holds No now; following its parent would still give yes (it read "Not set (no)").
    expect(detailShown(store)!.task.flags.someday).toMatchObject({
      own: false,
      effective: false,
      follow: 'As parent (yes)',
    });
    await store.run('task.setFlag', { field: 'someday', value: null }, store.testing.on([train]));
    await store.rowsInView([train]);
    await paneFor(store, train);
    expect(detailShown(store)!.task.flags.someday).toMatchObject({
      own: null,
      effective: true,
      follow: 'As parent (yes)',
    });
  });

  it('[UI-05] the footer: the day it was created in the clock’s zone, and how long ago it changed', async () => {
    let now = '2026-09-27T09:00:00.000Z'; // 23:00 on the 26th in Honolulu
    const { store, core } = await createTestStore({ clock: zonedClock('Pacific/Honolulu', () => now) });
    await jumpTo(store, 'All tasks');
    const ids = [await core.task({ title: 'Plan trip' }), await core.task({ title: 'Call mum' })];
    await store.testing.idle();
    await store.rowsInView(ids);
    now = '2026-09-27T11:00:00.000Z';
    await paneFor(store, ids[0]!);
    expect(detailShown(store)!.task.footer).toBe(`Created 26 Sep · ${updatedByText(core.ctx.device)} 2h ago`);
  });

  it('[UI-98] D108: a pane shows a date’s time in the time format, the do time as set, a fixed time in the viewer’s zone with where it was set', async () => {
    const { store, core } = await createTestStore({ clock: fixedClock(FIXTURE_TODAY, 'America/Los_Angeles') });
    await jumpTo(store, 'All tasks');
    const id = await core.task({ title: 'Standup' });
    await store.testing.idle();
    await store.rowsInView([id]);
    await store.run('settings.setTimeFormat', { format: '12h' });
    await store.run('task.setDoDate', { date: '2026-10-01', time: '09:30' }, store.testing.on([id]));
    // set at 17:00 on a device in Kolkata: its whole group, as that device's write arrives
    await writtenElsewhere(core, 'task', id, {
      due_date: '2026-10-02',
      due_time: '17:00',
      due_zone: 'Asia/Kolkata',
      due_at: '2026-10-02T11:30:00.000Z',
    });
    await store.testing.idle();
    await paneFor(store, id);
    expect(detailShown(store)!.task.dates).toEqual({
      do_date: { day: '2026-10-01', text: 'Thu 1 Oct 9:30 am' },
      due_date: { day: '2026-10-02', text: 'Fri 2 Oct 4:30 am', elsewhere: '5:00 pm in Kolkata' },
      deadline: null,
    });
  });

  it('[UI-51] several tasks’ pane: shared values, Mixed where they differ, done only when all are', async () => {
    const { store, trip, train, hotel } = await tripTasks();
    await paneFor(store, train, hotel);
    expect(detailShown(store)).toBeNull();
    const b = bulkShown(store)!;
    expect(b.count).toBe(2);
    expect(b.allDone).toBe(false);
    expect(b.dates.find((x) => x.field === 'do_date')).toEqual({ field: 'do_date', mixed: true, value: null }); // the first's
    expect(b.dates.find((x) => x.field === 'deadline')).toEqual({
      field: 'deadline',
      mixed: false,
      value: { day: '2026-10-03', text: 'Sat 3 Oct' },
    });
    expect(b.dates.find((x) => x.field === 'due_date')).toEqual({ field: 'due_date', mixed: false, value: null });
    expect(b.tags).toEqual({ mixed: true, text: '#travel' });
    expect(b.properties.find((p) => p.name === 'Priority')).toMatchObject({
      mixed: true,
      display: 'P1',
      setWithP: true,
    });
    // [UI-51] ADR 151: Inbox and Someday, each task's own setting: shared, or Mixed; following the parent names no value.
    expect(b.flags).toEqual([
      { field: 'inbox', own: null, mixed: false, follow: 'As parent' },
      { field: 'someday', own: null, mixed: true, follow: 'As parent' }, // [DATA-64] Book hotel, made with a do date in Someday, holds its own No
    ]);
    await store.run('task.setFlag', { field: 'someday', value: false }, store.testing.on([hotel]));
    await store.rowsInView([hotel]);
    await paneFor(store, train, hotel);
    expect(bulkShown(store)!.flags.find((f) => f.field === 'someday')).toMatchObject({ mixed: true });
    await store.run('task.setFlag', { field: 'someday', value: true }, store.testing.on([train, hotel])); // the menu's choice, for both
    await store.rowsInView([train, hotel]);
    await paneFor(store, train, hotel);
    expect(bulkShown(store)!.flags.find((f) => f.field === 'someday')).toEqual({
      field: 'someday',
      own: true,
      mixed: false,
      follow: 'As parent',
    });

    await paneFor(store, trip, train);
    expect(bulkShown(store)!.tags).toEqual({ mixed: false, text: '#travel' });
    expect(bulkShown(store)!.dates.find((x) => x.field === 'do_date')).toEqual({
      field: 'do_date',
      mixed: false,
      value: null,
    });

    await store.run('task.toggleComplete', undefined, store.testing.on([train]));
    await store.rowsInView([train]);
    await paneFor(store, train, hotel);
    expect(bulkShown(store)!.allDone).toBe(false); // one of them
    await store.run('task.toggleComplete', undefined, store.testing.on([hotel]));
    await store.rowsInView([hotel]);
    await paneFor(store, train, hotel);
    expect(bulkShown(store)!.allDone).toBe(true);
  });

  it('[UI-51] the same tags given in another order are the same (`tasks_v` orders them)', async () => {
    const { store, core } = await createTestStore();
    await jumpTo(store, 'All tasks');
    const ids = [
      await core.task({ title: 'Plan trip', tags: ['travel', 'call'] }),
      await core.task({ title: 'Call hotel', tags: ['call', 'travel'] }),
    ];
    await store.testing.idle();
    await store.rowsInView(ids);
    await paneFor(store, ...ids);
    expect(bulkShown(store)!.tags).toEqual({ mixed: false, text: '#call #travel' });
  });

  it('[UI-51] [CMD-26] R-319: Select all judges every task it selected, loaded or not; a task deleted elsewhere leaves it', async () => {
    const { store, core } = await createTestStore();
    await jumpTo(store, 'All tasks');
    const [a, b, c] = [
      await core.task({ title: 'Plan trip', tags: ['work'] }),
      await core.task({ title: 'Call mum', tags: ['work'] }),
      await core.task({ title: 'Pay rent' }),
    ];
    await store.testing.idle();
    await store.rowsInView([a, b]); // the list's first screen; Pay rent is out of view, never loaded
    await store.run('selection.all');
    await store.run('detail.open');
    expect([bulkShown(store)!.count, bulkShown(store)!.tags]).toEqual([3, { mixed: true, text: '#work' }]); // the probe read 3, #work shared
    await store.run('task.toggleComplete', undefined, store.testing.on([a, b]));
    await store.run('selection.all');
    expect([
      bulkShown(store)!.allDone,
      store.selectionBar.value.find((i) => i.id === 'task.toggleComplete')?.label,
    ]).toEqual([false, 'Complete']); // Pay rent is open
    await writtenElsewhere(core, 'task', c, { isDeleted: 1, deleted_at: '2026-09-27T10:00:00.000Z' }); // deleted on another device
    await store.testing.idle();
    await store.run('detail.open'); // [UI-48] a selected row that left closed it
    expect([store.state.selection.length, bulkShown(store)?.count, bulkShown(store)?.allDone]).toEqual([2, 2, true]);
  });

  it('[CMD-50] [UI-60] the pane opens for the selection, gives way to Filter syntax and back; Close side pane closes it alone', async () => {
    const { store, train } = await tripTasks();
    expect(await offersClosePane(store)).toBe(false);
    await selectOnly(store, train);
    expect(await offersClosePane(store)).toBe(false); // selected, the pane not open
    await store.run('detail.open');
    expect([store.state.detailOpen, await offersClosePane(store)]).toEqual([true, true]);

    await store.run('help.filterSyntax');
    expect([store.state.detailOpen, store.state.helpPane, await offersClosePane(store)]).toEqual([
      false,
      'syntax',
      true,
    ]);
    await store.run('detail.open'); // a task's details replace the help page
    expect([store.state.detailOpen, store.state.helpPane]).toEqual([true, null]);

    await store.run('pane.close'); // the details
    expect([store.state.detailOpen, store.state.selection]).toEqual([false, [train]]);
    await store.run('help.filterSyntax');
    await store.run('pane.close');
    expect([store.state.detailOpen, store.state.helpPane, store.state.selection]).toEqual([false, null, [train]]);
    expect(await offersClosePane(store)).toBe(false);
  });

  it('[UI-119] another view, which empties the selection, closes the pane: the next task selected is only selected', async () => {
    const { store, train, hotel } = await tripTasks();
    await paneFor(store, train);
    expect(detailShown(store)?.task.title).toBe('Book train');
    await jumpTo(store, 'Today');
    await jumpTo(store, 'All tasks');
    expect([store.state.selection, store.state.detailOpen]).toEqual([[], false]);
    await selectOnly(store, hotel);
    expect([store.state.selection, detailShown(store)]).toEqual([[hotel], null]);
  });

  it('[CMD-50] the pane open for several tasks shows them', async () => {
    const { store, train, hotel } = await tripTasks();
    await selectOnly(store, train, hotel);
    await store.run('detail.open');
    expect(await offersClosePane(store)).toBe(true);
  });

  it('[CMD-50] [UI-60] the pane says what it shows, the one answer the app draws: several tasks, one task, Filter syntax, nothing (R-69)', async () => {
    const { store, train, hotel } = await tripTasks();
    const kind = () => store.pane.value?.kind ?? null;
    await selectOnly(store, train);
    expect(kind()).toBeNull(); // selected, the pane closed
    await store.run('detail.open');
    expect([kind(), store.pane.value?.kind === 'detail' && store.pane.value.detail.task.id]).toEqual(['detail', train]);
    await selectOnly(store, train, hotel);
    expect([kind(), store.pane.value?.kind === 'bulk' && store.pane.value.bulk.count]).toEqual(['bulk', 2]);
    await store.run('help.filterSyntax');
    expect(kind()).toBe('syntax');
    await store.run('trash.open'); // Filter syntax shows only on the list
    expect(kind()).toBeNull();
  });

  it('[CMD-50] [UI-119] the pane closes with nothing selected, and Filter syntax counts only on the list', async () => {
    const { store, train } = await tripTasks();
    await selectOnly(store, train);
    await store.run('detail.open');
    await jumpTo(store, 'Today'); // nothing selected there: the pane closes
    expect([store.state.selection, store.state.detailOpen, await offersClosePane(store)]).toEqual([[], false, false]);

    await store.run('help.filterSyntax');
    expect(await offersClosePane(store)).toBe(true);
    await store.openSettings('general'); // every screen ends what belongs to the list, Filter syntax included (Q49, ADR 127)
    expect([store.state.helpPane, await offersClosePane(store)]).toEqual([null, false]);
  });
});
