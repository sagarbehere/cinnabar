import { childTitles, EDITOR_PHRASES, propertyIdOf, readTask, writtenElsewhere } from '@cinnabar/core/testing';
import { VIEW_ICONS, type PickerItem, type PickValue } from '@cinnabar/ui/logic';
import { describe, expect, it } from 'vitest';
import { isProxy } from 'vue';
import { createTestStore, inboxWith, jumpCommand, jumpTo, type TestStore } from './testing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';

type Store = TestStore['store'];

/** The Inbox with these tasks, each tagged travel. */
const travelInbox = (titles: string[]) => inboxWith(titles, { task: { tags: ['travel'] } });

/** Selects these tasks as a click and ⌘-clicks do, with their rows loaded as the list loads them. */
async function selectTasks(store: Store, ids: string[]) {
  await store.rowsInView(ids);
  ids.forEach((id, i) => store.select(id, i === 0 ? 'replace' : 'toggle'));
  await store.idle(); // a command's target is pinned when queued (ADR 055)
}

const labels = (store: Store) => store.pickerProps()?.items.map((i) => i.label);
/** What an item picks (R-161), or null for a note. */
const pickOf = (i: PickerItem<PickValue> | undefined) => (i && 'pick' in i ? i.pick : null);
/** [UI-47] The open date picker's calendar: the date it opens on. */
const calendarDate = (store: Store) =>
  (store.pickerProps() as { calendar?: { value: string | null } } | null)?.calendar?.value;

/** [CMD-57] The open date picker's time box: the text it opens with. */
const timeBoxOf = (store: Store) => (store.pickerProps() as { timeBox?: { opened: string } } | null)?.timeBox;

describe('the pickers (ADR 112)', () => {
  it('[CMD-31] [UI-61] the palette: commands with their keys; views with their ⌘ number and tasks only once typed', async () => {
    const { store, ids } = await travelInbox(['Plan trip']);
    await store.run('palette.open');
    const items: readonly PickerItem[] = store.pickerProps()!.items;
    expect(items.find((i) => pickOf(i)?.kind === 'command' && i.label === 'Quick filter')).toMatchObject({
      pick: { kind: 'command', id: 'view.quickFilter' },
      group: 'Commands',
      hint: 'F',
    });
    expect(items.find((i) => i.group === 'Views')).toMatchObject({ label: 'Inbox', hint: '⌘1', searchOnly: true });
    expect(items.filter((i) => i.group === 'Tasks')).toEqual([
      { pick: { kind: 'task', id: ids[0] }, label: 'Plan trip', group: 'Tasks', searchOnly: true },
    ]);
  });

  it('[UI-88] the palette is drawn before its tasks are read, so its field takes the focus within the tap (the iPhone check’s I1)', async () => {
    let held: Promise<void> | null = null;
    const { store, ids } = await inboxWith(['Plan trip'], {
      onStorage: (event) => (event === 'query' ? (held ?? undefined) : undefined),
    });
    let release = () => {};
    held = new Promise<void>((r) => (release = r));
    const opened = store.run('palette.open');
    await new Promise((r) => setTimeout(r, 0));
    const items = (): readonly PickerItem[] => store.pickerProps()?.items ?? [];
    expect(items().some((i) => i.group === 'Commands')).toBe(true); // open, its reads still held
    expect(items().filter((i) => i.group === 'Tasks')).toEqual([]);
    expect(store.pickerProps()?.loading).toBe(true); // D87: a return now waits for the tasks (review F1 of 9ec6b09)
    held = null;
    release();
    await opened;
    expect(
      items()
        .filter((i) => i.group === 'Tasks')
        .map((i) => pickOf(i)),
    ).toEqual([{ kind: 'task', id: ids[0] }]);
    expect(store.pickerProps()?.loading).toBe(false);
  });

  it('[CMD-51] a task picked in the palette while Settings is open: the list comes back with the task selected and its pane open', async () => {
    const { store, ids } = await travelInbox(['Plan trip']);
    await store.run('settings.open');
    expect(store.state.screen).toBe('settings');
    await store.run('palette.open');
    await store.onPick({ kind: 'task', id: ids[0]! });
    await store.idle();
    expect([store.state.picker, store.state.screen, store.state.selection, store.state.detailOpen]).toEqual([
      null,
      'list',
      ids,
      true,
    ]);
  });

  it('[CMD-11] Move to… lists views, the top level and tasks; a task picked nests the selected one under it', async () => {
    const { store, core, ids } = await travelInbox(['Plan trip', 'Book train']);
    await selectTasks(store, [ids[1]!]);
    await store.run('task.moveTo');
    expect(store.pickerProps()?.items.find((i) => pickOf(i)?.kind === 'top')).toMatchObject({
      label: 'Top level (no parent)',
      group: 'Tasks',
    });
    expect(store.pickerProps()?.items.some((i) => pickOf(i)?.kind === 'task' && i.label === 'Plan trip')).toBe(true);
    await store.onPick({ kind: 'task', id: ids[0]! });
    expect(store.state.picker).toBeNull();
    expect(await childTitles(core, ids[0]!)).toEqual(['Book train']);
  });

  it('B-87: the lists of a view’s or every task stay raw, as each is replaced whole: Move to…’s, the palette’s, the outline and the Trash', async () => {
    const { store, ids } = await inboxWith(['Plan trip', 'Book train']);
    await selectTasks(store, [ids[1]!]);
    await store.run('task.moveTo');
    const lists: (readonly unknown[])[] = [];
    const keep = (...l: (readonly unknown[])[]) => void lists.push(...l);
    keep(store.state.pickerTasks, store.state.pickerViews, store.state.outline);
    store.closePicker(); // as Esc does
    await store.run('palette.open');
    keep(store.state.pickerTasks); // the palette's own writer (review F1 of b553bd5)
    store.closePicker();
    await store.run('task.delete');
    await store.run('trash.open');
    keep(store.state.trash.items);
    expect(lists.map((l) => l.length > 0)).toEqual([true, true, true, true, true]); // each loaded, so its raw mark is the loader's
    expect(lists.map((l) => isProxy(l))).toEqual([false, false, false, false, false]);
  });

  it('[UI-47] [CMD-21] a date picker: Today, Tomorrow, Next week and Clear, typed dates, the calendar on the task’s date; a pick sets it', async () => {
    const { store, core, ids } = await travelInbox(['Plan trip']);
    await selectTasks(store, ids);
    await store.run('task.setDoDate');
    const props = store.pickerProps()!;
    expect(labels(store)).toEqual(['Today', 'Tomorrow', 'Next week', 'Clear']);
    expect(pickOf(props.items[1])).toEqual({ kind: 'date', date: '2026-09-28' });
    expect('extra' in props && pickOf(props.extra?.('day after tomorrow')[0])).toEqual({
      kind: 'date',
      date: '2026-09-29',
    });
    // [AGENT-10] the phrase the agent's tests give a date property is one this picker takes (one table for both)
    expect('extra' in props && pickOf(props.extra?.(EDITOR_PHRASES.date)[0])).toEqual({
      kind: 'date',
      date: '2026-10-02',
      time: '17:00',
    });
    expect('calendar' in props && props.calendar).toEqual({ value: null, today: FIXTURE_TODAY, weekStart: 1 });
    await store.onPick({ kind: 'date', date: '2026-09-28' });
    expect(store.state.picker).toBeNull();
    expect((await readTask(core, ids[0]!)).do_date).toBe('2026-09-28');
    await store.run('task.setDoDate', undefined, store.on(ids)); // again: the calendar opens on its date
    expect(calendarDate(store)).toBe('2026-09-28');
  });

  it('[CMD-21] [DATA-47] a time typed alone is offered as a time: picked, each task keeps its date and one without gets today’s (R-382)', async () => {
    const { store, core, ids } = await travelInbox(['Plan trip', 'Call home']);
    await selectTasks(store, [ids[0]!]);
    await store.run('task.setDueDate', { date: '2026-10-02' });
    await selectTasks(store, ids);
    await store.run('task.setDueDate');
    const props = store.pickerProps()!;
    const extra = (q: string) => ('extra' in props ? (props.extra?.(q) ?? []) : []);
    expect(extra('5pm').map((i) => [pickOf(i), i.label, i.hint])).toEqual([
      [{ kind: 'time', time: '17:00' }, '17:00', 'each task keeps its own date; one without gets today'],
    ]); // D109's words
    expect(extra('midnight')).toEqual([]); // D106
    await store.onPick({ kind: 'time', time: '17:00' });
    expect(await readTask(core, ids[0]!)).toMatchObject({ due_date: '2026-10-02', due_time: '17:00' });
    expect(await readTask(core, ids[1]!)).toMatchObject({ due_date: FIXTURE_TODAY, due_time: '17:00' });
  });

  it('[CMD-57] the time box opens with the one task’s own time in the time format, empty for several; No time alone clears each time and keeps each date', async () => {
    const { store, core, ids } = await travelInbox(['Standup', 'Call home']);
    await store.run('settings.setTimeFormat', { format: '12h' });
    await selectTasks(store, [ids[0]!]);
    await store.run('task.setDueDate', { date: '2026-10-02', time: '17:00' });
    await store.run('task.setDueDate');
    expect(timeBoxOf(store)).toEqual({ opened: '5:00 pm' });
    await store.onPick({ kind: 'time', time: null });
    expect(store.state.picker).toBeNull();
    expect(await readTask(core, ids[0]!)).toMatchObject({ due_date: '2026-10-02', due_time: null });
    await store.run('task.setDoDate');
    expect(timeBoxOf(store)).toEqual({ opened: '' }); // no time of its own
    store.closePicker();
    await selectTasks(store, ids);
    await store.run('task.setDueDate');
    expect(timeBoxOf(store)).toEqual({ opened: '' });
  });

  it('[CMD-57] [UI-47] D110: a time set in another zone opens as stored, its zone named; the calendar on its stored date', async () => {
    const { store, core, ids } = await travelInbox(['Standup']);
    await selectTasks(store, [ids[0]!]);
    await writtenElsewhere(core, 'task', ids[0]!, {
      due_date: '2026-10-02',
      due_time: '02:00',
      due_zone: 'Asia/Kolkata',
      due_at: '2026-10-01T20:30:00.000Z',
    });
    await store.idle();
    await store.rowsInView([ids[0]!]);
    await store.run('task.setDueDate');
    expect(timeBoxOf(store)).toEqual({ opened: '02:00', zone: 'Asia/Kolkata' }); // the viewer is in UTC
    expect(calendarDate(store)).toBe('2026-10-02'); // Kolkata's date, though 20:30 on the 1st here
  });

  it('[CMD-57] R-387: the box keeps the reading it opened with when a synced change refreshes the task, so "changed" means changed here', async () => {
    const { store, core, ids } = await travelInbox(['Standup']);
    await selectTasks(store, [ids[0]!]);
    await store.run('task.setDueDate', { date: '2026-10-02', time: '17:00' });
    await store.run('task.setDueDate');
    expect(timeBoxOf(store)).toEqual({ opened: '17:00' });
    await writtenElsewhere(core, 'task', ids[0]!, {
      due_date: '2026-10-02',
      due_time: '18:00',
      due_zone: 'UTC',
      due_at: '2026-10-02T18:00:00.000Z',
    });
    await store.idle(); // the refresh reads the task again while the picker is open (R-11)
    expect((await readTask(core, ids[0]!)).due_time).toBe('18:00');
    expect(timeBoxOf(store)).toEqual({ opened: '17:00' }); // what the box showed, and compares with: a day picked sends no time
  });

  it('[CMD-57] [DATA-47] R-388, D109: a task whose due date is inherited opens an empty box, and a time picked alone gives it today’s date', async () => {
    const { store, core, ids } = await travelInbox(['Trip']);
    await selectTasks(store, [ids[0]!]);
    await store.run('task.setDueDate', { date: '2026-10-02', time: '17:00' });
    const sub = await core.task({ title: 'Book train', parentId: ids[0]! });
    await store.idle();
    await selectTasks(store, [sub]);
    await store.run('task.setDueDate');
    expect([timeBoxOf(store), calendarDate(store)]).toEqual([{ opened: '' }, '2026-10-02']); // the calendar marks the date it shows
    await store.onPick({ kind: 'time', time: '09:00' });
    expect(await readTask(core, sub)).toMatchObject({ due_date: FIXTURE_TODAY, due_time: '09:00' }); // no date of its own: today's
  });

  it('[CMD-25] [CMD-34] the tag picker for several tasks: a tag they all have is checked; a toggle keeps it open', async () => {
    const { store, core, ids } = await travelInbox(['Plan trip', 'Book train']);
    await selectTasks(store, ids);
    await store.run('task.setTags');
    const props = store.pickerProps()!;
    expect('search' in props && props.search?.('trav').find((i) => i.label === '#travel')).toMatchObject({
      pick: { kind: 'tag', tag: 'travel' },
      checked: true,
    });
    await store.onPick({ kind: 'tag', tag: 'travel' });
    expect(store.state.picker).not.toBeNull();
    expect((await readTask(core, ids[1]!)).tags).toEqual([]);
  });

  it('[CMD-25] [CMD-34] R-342: the open tag picker’s checks follow a toggle: the refresh reads the selection’s summary before the picker takes it (review F1 of 40e6e44)', async () => {
    const { store, ids } = await travelInbox(['Plan trip', 'Book train', 'Pack']); // Pack keeps #travel in the tag list
    await selectTasks(store, ids.slice(0, 2));
    await store.run('task.setTags');
    const travel = () => {
      const p = store.pickerProps();
      return p && 'search' in p ? p.search?.('trav').find((i) => i.label === '#travel') : undefined;
    };
    expect(travel()).toMatchObject({ checked: true });
    await store.onPick({ kind: 'tag', tag: 'travel' });
    await store.idle();
    expect(travel()).toMatchObject({ checked: false });
  });

  it('[CMD-25] [CMD-34] R-319: after Select all, a tag or option is checked only when every task has it, loaded or not', async () => {
    const { store, core } = await createTestStore();
    await store.run('property.create', {
      key: 'priority',
      name: 'Priority',
      type: 'select',
      options: [{ label: 'P1' }],
    });
    await jumpTo(store, 'All tasks');
    const p1 = (await core.schema()).properties.find((p) => p.key === 'priority')!.options[0]!.id;
    const ids = [
      await core.task({ title: 'Plan trip', tags: ['travel'], props: { priority: p1 } }),
      await core.task({ title: 'Book train', tags: ['travel'], props: { priority: p1 } }),
    ];
    await core.task({ title: 'Pay rent' }); // untagged, no priority, never loaded
    await store.idle();
    await store.rowsInView(ids); // the two in view
    await store.run('selection.all');
    expect(store.state.selection.length).toBe(3);
    await store.run('task.setTags');
    const props = store.pickerProps()!;
    expect('search' in props && props.search?.('trav').find((i) => i.label === '#travel')).toMatchObject({
      checked: false,
    });
    store.closePicker();
    await store.run('task.setPriority');
    expect(store.pickerProps()!.items.find((i) => i.label === 'P1')).toMatchObject({ checked: false });
  });

  it('[CMD-25] [CMD-34] R-342: the tag picker for the selection takes the selection’s summary, reading only the tag list; for another task, that task’s own', async () => {
    let queries = 0;
    const { store, ids } = await inboxWith(['Plan trip', 'Book train'], {
      onStorage: (event) => void (event === 'query' && queries++),
    });
    await store.run('task.setTags', { add: ['travel'] }, store.on([ids[0]!]));
    await selectTasks(store, [ids[0]!]);
    queries = 0;
    await store.run('task.setTags');
    expect([queries, [...(store.state.pickerEvery?.tags ?? [])]]).toEqual([1, ['travel']]); // the tag list alone ([CMD-34]); the checks are the summary's
    store.closePicker();
    await store.run('task.setTags', undefined, store.on([ids[1]!])); // a row's menu on the other task
    expect([...(store.state.pickerEvery?.tags ?? [])]).toEqual([]);
  });

  it('[CMD-07] [PROP-23] a value picked in P’s picker goes to the property the picker shows, even when P moves meanwhile (ADR 138)', async () => {
    const t = await inboxWith(['Plan trip']);
    await t.store.run('property.create', {
      key: 'priority',
      name: 'Priority',
      type: 'select',
      options: [{ label: 'P1' }],
    });
    await t.store.run('property.create', {
      key: 'energy',
      name: 'Energy',
      type: 'select',
      options: [{ label: 'High' }],
    });
    await selectTasks(t.store, t.ids);
    await t.store.run('task.setPriority');
    expect(labels(t.store)).toEqual(['P1', 'Clear']);
    const p1 = pickOf(t.store.pickerProps()!.items.find((i) => i.label === 'P1'));
    if (p1?.kind !== 'option') throw new Error('P1 is an option');
    await t.store.run('property.setP', { id: await propertyIdOf(t.core, 'energy'), on: true }); // P moves to Energy
    await t.store.onPick(p1);
    const task = await readTask(t.core, t.ids[0]!);
    expect([task.priority, task.energy ?? null]).toEqual([p1.id, null]);
  });

  it('[CMD-35] [CMD-49] a pick that is its command’s one argument: Show tag… filters by it, Theme sets it, each closes', async () => {
    const t = await travelInbox(['Plan trip']);
    await t.store.run('tag.show');
    expect(labels(t.store)).toEqual(['#travel']);
    await t.store.onPick({ kind: 'tag', tag: 'travel' });
    expect(t.store.state.picker).toBeNull();
    expect(t.store.state.quick?.text).toBe('#travel');

    await t.store.run('settings.setTheme');
    expect(
      t.store
        .pickerProps()
        ?.items.filter((i) => 'checked' in i && i.checked)
        .map(pickOf),
    ).toEqual([{ kind: 'theme', theme: 'system' }]);
    await t.store.onPick({ kind: 'theme', theme: 'dark' });
    expect(t.store.state.picker).toBeNull();
    await t.store.run('settings.setTheme');
    expect(
      t.store
        .pickerProps()
        ?.items.filter((i) => 'checked' in i && i.checked)
        .map(pickOf),
    ).toEqual([{ kind: 'theme', theme: 'dark' }]);
  });

  it('[DATA-42] Set home time zone… lists this device’s zone first, the account’s ticked; a pick is one undo step', async () => {
    const t = await createTestStore(); // a new account: it started with this device's zone
    const device = t.store.core.clock.timeZone;
    const checked = () =>
      t.store
        .pickerProps()
        ?.items.filter((i) => 'checked' in i && i.checked)
        .map(pickOf);
    expect(t.store.homeTimeZone.value).toBe(device);
    await t.store.run('settings.setHomeTimeZone');
    expect(t.store.pickerProps()?.title).toBe('Home time zone');
    expect(labels(t.store)?.[0]).toBe(`${device.replaceAll('_', ' ')} (this device)`);
    expect(checked()).toEqual([{ kind: 'zone', zone: device }]);
    // Node's list, as Chromium's, names Kolkata by its older name: shown by its current one, the older its hint
    const items = t.store.pickerProps()?.items ?? [];
    expect(items.find((i) => i.label === 'Asia/Kolkata')).toMatchObject({ hint: 'Asia/Calcutta' });
    expect(items.some((i) => i.label === 'Asia/Calcutta')).toBe(false);
    const other = device === 'Asia/Kolkata' ? 'Europe/Stockholm' : 'Asia/Kolkata';
    await t.store.onPick({ kind: 'zone', zone: other });
    expect(t.store.state.picker).toBeNull();
    expect(t.store.homeTimeZone.value).toBe(other);
    await t.store.run('edit.undo');
    expect(t.store.homeTimeZone.value).toBe(device);
  });

  it('[UI-04] ADR 212’s amendment, point 11: Group this view by ticks the view’s grouping, which keeps its order; another starts at its defaults (review F3 of 81e7c90)', async () => {
    const t = await createTestStore();
    await t.store.run('property.create', {
      key: 'priority',
      name: 'Priority',
      type: 'select',
      options: [{ label: 'P1' }, { label: 'P2' }],
    });
    await t.store.run('view.save', {
      view: {
        name: 'By priority',
        filter: { all: [] },
        group_by: { by: 'field', field: (await t.core.schema()).properties[0]!.key, dir: 'desc', empty: 'first' },
      },
    });
    await t.store.openFromSidebar(t.store.state.views.find((v) => v.name === 'By priority')!.id);
    await t.store.run('view.groupBy');
    const props = t.store.pickerProps()!;
    expect(props.title).toBe('Group this view by');
    expect(props.items.filter((i) => 'checked' in i && i.checked).map((i) => [i.label, pickOf(i)])).toEqual([
      ['Priority', { kind: 'grouping', group_by: { by: 'field', field: 'priority', dir: 'desc', empty: 'first' } }],
    ]);
    expect(pickOf(props.items.find((i) => i.label === 'Due date'))).toEqual({
      kind: 'grouping',
      group_by: { by: 'field', field: 'due_date' },
    });
    await t.store.onPick(pickOf(props.items.find((i) => i.label === 'Priority'))!); // the ticked one: nothing changes, no step
    expect(t.store.state.picker).toBeNull();
    expect(t.store.state.toast?.message).toBe('New view'); // still the view's making: no regrouping step
  });

  it('[VIEW-01] ADR 228: Change icon… lists every icon a view may have, drawn beside its name, the view’s own ticked; a pick sets it; a name it doesn’t draw ticks none', async () => {
    const t = await createTestStore();
    await t.store.run('view.jump.2'); // Today, a star
    await t.store.run('view.setIcon');
    const props = t.store.pickerProps()!;
    expect(props.title).toBe('Change icon');
    expect(props.items.map((i) => ('icon' in i ? i.icon : null))).toEqual(VIEW_ICONS.map((i) => i.name));
    expect(props.items.filter((i) => 'checked' in i && i.checked).map((i) => i.label)).toEqual(['Star']);
    await t.store.onPick(pickOf(props.items.find((i) => i.label === 'Home'))!);
    expect(t.store.state.picker).toBeNull();
    await t.store.idle();
    expect(t.store.state.views.find((v) => v.name === 'Today')?.icon).toBe('home');
    expect(t.store.state.toast?.message).toBe('Changed the icon of “Today”');
    await t.store.run('view.setIcon', { icon: 'a-newer-builds-icon' });
    await t.store.run('view.setIcon');
    expect(t.store.pickerProps()!.items.filter((i) => 'checked' in i && i.checked)).toEqual([]);
  });

  it('[PROP-06] a property’s values open while another device renames its key: the pick lands on that property (R-127, ADR 125 decision 5)', async () => {
    const { store, core, ids } = await travelInbox(['Plan trip']);
    await store.run('property.create', { key: 'zone', name: 'Zone', type: 'text' });
    await selectTasks(store, ids);
    const zone = await propertyIdOf(core, 'zone');
    await store.run('task.setProperty', { id: zone }); // a pane's field opens its values
    await writtenElsewhere(core, 'property_def', zone, { key: 'region' }); // synced in while it is open
    await store.idle();
    expect(store.pickerProps()).not.toBeNull(); // still the same property's values
    await store.onPick({ kind: 'set', text: 'north' });
    await store.idle();
    expect(await readTask(core, ids[0]!)).toMatchObject({ region: 'north' });
  });

  it('[CMD-57] [PROP-27] D110: a pane’s way into a date property’s picker has the time box too; a time set in another zone opens as stored, its zone named', async () => {
    const { store, core, ids } = await travelInbox(['Standup']);
    await store.run('property.create', { key: 'leave', name: 'Leave', type: 'date' });
    const leave = await propertyIdOf(core, 'leave');
    await selectTasks(store, [ids[0]!]);
    // a value set in Kolkata, as a device there writes it: 02:00 on the 2nd there is 20:30 on the 1st here (UTC)
    await store.run('task.setProperty', {
      id: leave,
      value: { date: '2026-10-02', time: '02:00', zone: 'Asia/Kolkata', at: '2026-10-01T20:30:00.000Z' },
    });
    await store.idle();
    await store.rowsInView([ids[0]!]);
    await store.run('task.setProperty', { id: leave }); // a pane's field: the property named, its values at once
    expect(timeBoxOf(store)).toEqual({ opened: '02:00', zone: 'Asia/Kolkata' });
    expect(calendarDate(store)).toBe('2026-10-02'); // Kolkata's date, as stored
    await store.onPick({ kind: 'date', date: '2026-10-05' }); // a date alone keeps the time and its zone
    expect(await readTask(core, ids[0]!)).toMatchObject({
      leave: '2026-10-05',
      leave__time: '02:00',
      leave__zone: 'Asia/Kolkata',
    });
  });

  it('[PROP-21] [PROP-20] a property’s value: Yes, No and Clear for a yes/no; a typed duration that doesn’t read leaves the picker open', async () => {
    const { store, core, ids } = await travelInbox(['Plan trip']);
    await store.run('property.create', { key: 'booked', name: 'Booked', type: 'boolean' });
    await store.run('property.create', { key: 'effort', name: 'Effort', type: 'duration' });
    await store.run('property.create', { key: 'leave', name: 'Leave', type: 'date' });
    await selectTasks(store, ids);
    // the property picker picks a property by its id (ADR 125)
    const [booked, effort, leave] = [
      await propertyIdOf(core, 'booked'),
      await propertyIdOf(core, 'effort'),
      await propertyIdOf(core, 'leave'),
    ];
    await store.run('task.setProperty');
    expect(labels(store)).toContain('Booked');
    expect(store.pickerProps()?.items.find((i) => i.label === 'Booked')).toMatchObject({ hint: 'yes / no' }); // R-135: the type's word, not "boolean"
    await store.onPick({ kind: 'property', id: booked });
    expect(labels(store)).toEqual(['Yes', 'No', 'Clear']);
    await store.onPick({ kind: 'set', text: 'Yes' });
    expect(store.state.picker).toBeNull();
    expect((await readTask(core, ids[0]!)).booked).toBe(true);

    await store.run('task.setProperty');
    await store.onPick({ kind: 'property', id: effort });
    await store.onPick({ kind: 'set', text: 'soon' });
    expect(store.state.picker).not.toBeNull();
    await store.onPick({ kind: 'set', text: '1h 30m' });
    expect(store.state.picker).toBeNull();
    expect((await readTask(core, ids[0]!)).effort).toBe(90);

    await store.run('task.setProperty');
    await store.onPick({ kind: 'property', id: leave }); // [UI-47] a date property: the date picker
    expect(labels(store)).toEqual(['Today', 'Tomorrow', 'Next week', 'Clear']);
    await store.onPick({ kind: 'date', date: '2026-10-02' });
    await store.run('task.setProperty');
    await store.onPick({ kind: 'property', id: leave });
    expect(calendarDate(store)).toBe('2026-10-02');
    expect(timeBoxOf(store)).toEqual({ opened: '' }); // [CMD-57] [PROP-27] a date property's picker has the time box: no own time yet
    await store.onPick({ kind: 'time', time: '17:00' }); // a time alone keeps the task's own date
    expect(await readTask(core, ids[0]!)).toMatchObject({ leave: '2026-10-02', leave__time: '17:00' });
    await store.run('task.setProperty');
    await store.onPick({ kind: 'property', id: leave });
    expect(timeBoxOf(store)).toEqual({ opened: '17:00' });
    await store.onPick({ kind: 'date', date: '2026-10-05' }); // a date alone keeps the time
    expect(await readTask(core, ids[0]!)).toMatchObject({ leave: '2026-10-05', leave__time: '17:00' });
  });

  it('[VIEW-05] Pin as view: a new group is offered only for a name no group has; picking it pins the task’s view there', async () => {
    const { store, ids } = await travelInbox(['Plan trip', 'Book train']);
    await selectTasks(store, [ids[0]!]);
    await store.run('task.pinAsView');
    const props = store.pickerProps()!;
    expect('extra' in props && props.extra?.('Home')).toEqual([
      { pick: { kind: 'new-group', name: 'Home' }, label: 'New group “Home”' },
    ]);
    await store.onPick({ kind: 'new-group', name: 'Home' });
    expect(store.state.picker).toBeNull();
    expect(store.state.groups.map((g) => g.name)).toEqual(['Home']);
    await selectTasks(store, [ids[1]!]);
    await store.run('task.pinAsView');
    expect(labels(store)).toEqual(['Home', 'No group (Saved views)']);
    const again = store.pickerProps()!;
    expect('extra' in again && again.extra?.('home')).toEqual([]);
  });
  it('[VIEW-05] Pin as view in a new group runs New sidebar group, then pins into it: Undo takes the view, a second Undo the group (B-39)', async () => {
    const { store, ids } = await travelInbox(['Plan trip']);
    await selectTasks(store, [ids[0]!]);
    await store.run('task.pinAsView');
    await store.onPick({ kind: 'new-group', name: 'Home' });
    await store.idle();
    const home = store.sidebar.value.groups.find((g) => g.name === 'Home');
    expect(home?.views.map((v) => v.name)).toEqual(['Plan trip']);
    await store.run('edit.undo');
    expect(store.sidebar.value.groups.find((g) => g.name === 'Home')?.views ?? []).toEqual([]);
    expect(store.state.groups.map((g) => g.name)).toEqual(['Home']);
    await store.run('edit.undo');
    expect(store.state.groups).toEqual([]);
  });
  it('[CMD-62] Move view to sidebar group… opens the same picker on the open view, its own group ticked; a new group typed is made, then the view moved into it', async () => {
    const { store, ids } = await travelInbox(['Plan trip']);
    await store.run('group.create', { name: 'Home' });
    await selectTasks(store, [ids[0]!]);
    await store.run('task.pinAsView', { groupId: store.state.groups[0]!.id });
    await store.idle();
    await store.run(jumpCommand(store.sidebar.value.builtin.length + 1)); // the first view after the built-in ones
    await store.run('view.moveToGroup');
    const props = store.pickerProps()!;
    expect(props.title).toBe('Move view to sidebar group');
    expect(props.items.map((i) => [i.label, 'checked' in i && i.checked])).toEqual([
      ['Home', true],
      ['No group (Saved views)', false],
    ]);
    await store.onPick({ kind: 'new-group', name: 'Areas' });
    await store.idle();
    expect(store.sidebar.value.groups.find((g) => g.name === 'Areas')?.views.map((v) => v.name)).toEqual(['Plan trip']);
    await store.run('edit.undo');
    expect(store.sidebar.value.groups.find((g) => g.name === 'Home')?.views.map((v) => v.name)).toEqual(['Plan trip']);
  });
});
