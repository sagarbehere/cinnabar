import { afterEach, describe, expect, it } from 'vitest';
import { ordinal } from '../../packages/filter/src/index';
import { asChanged } from '../../packages/core/src/changed';
import { exportData } from '../../packages/core/src/export';
import { builtinViewId } from '../../packages/core/src/ids';
import {
  seedThenRepair,
  addMockProperties,
  createTestCore,
  liveTasks,
  optionId,
  readTask,
  runOp,
  storedRows,
  taskByTitle,
  type TestCore,
} from '../../packages/core/src/testing';
import { maintenance } from '../../packages/core/src/maintenance';
import { groupDropOf } from '../../packages/core/src/group-drop';
import { importData } from '../../packages/core/src/operations/import';
import {
  setHomeTimeZone,
  setMorningTime,
  setPProperty,
  setTimeFormat,
  setWeekStart,
} from '../../packages/core/src/operations/settings';
import {
  createTask,
  dropTasks,
  editTaskInRow,
  moveAmongSiblings,
  reopenTasks,
  updateTask,
  updateTasks,
} from '../../packages/core/src/operations/tasks';
import {
  createSidebarGroup,
  createView,
  deleteView,
  pinTaskAsView,
  resetView,
  restoreBuiltinViews,
  setViewGrouping,
  setViewIcon,
  setViewPinned,
  updateView,
} from '../../packages/core/src/operations/views';
import { propertyForP } from '../../packages/core/src/property-for-p';
import { homeTimeZone, morningTime, timeFormat, weekStart } from '../../packages/core/src/settings';
import { zonedClock } from '../../packages/core/src/clock';
import { inTx } from '../../packages/core/src/tx';
import { getView, loadSidebarGroups, loadViews, seedNewAccount, type ViewPatch } from '../../packages/core/src/views';
import { twoReplicas, type TwoReplicas } from './harness';

// [SYNC-06] §4 rule 10 (B-11): each operation driven on one device while the other edits, on real Evolu replicas
// (ADR 049). Both devices end the same, and neither edit is lost.

let sync: TwoReplicas;
afterEach(() => sync?.close());

const titlesOf = async (t: TestCore) => (await liveTasks(t)).map((r) => r.title);
const same = async <T>(read: (t: TestCore) => Promise<T>): Promise<T> => {
  const [onMac, onPhone] = [await read(sync.mac), await read(sync.phone)];
  expect(onPhone).toEqual(onMac);
  return onMac;
};

describe('tasks', () => {
  it('[SYNC-06] [CMD-01] both devices add a task at the end of one list at once: both tasks, in one order on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await sync.concurrently(async () => {
      await runOp(mac, createTask, { title: 'Call mum' });
      await runOp(phone, createTask, { title: 'Pay rent' });
    });
    expect((await same(titlesOf)).sort()).toEqual(['Call mum', 'Pay rent']);
  });

  it('[SYNC-06] [CMD-44] a row edit sets a date while the other device renames the task: both survive', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await mac.task({ title: 'Plan trip' });
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(mac, editTaskInRow, {
        id,
        edit: asChanged({ values: { tags: [], do_date: '2026-10-05', props: {} } }),
      });
      await runOp(phone, updateTask, { id, patch: { title: 'Plan the trip' } });
    });
    expect(await same((t) => readTask(t, id))).toMatchObject({ title: 'Plan the trip', do_date: '2026-10-05' });
  });

  it('[SYNC-06] [CMD-18] B-96: Mark processed on two tasks while the other device sets one Someday and renames the other: all survive', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const [a, b] = [await mac.task({ title: 'A', inbox: true }), await mac.task({ title: 'B', inbox: true })];
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(mac, updateTasks, { ids: [a, b], patch: { inbox: false } });
      await runOp(phone, updateTasks, { ids: [a], patch: { someday: true } });
      await runOp(phone, updateTask, { id: b, patch: { title: 'B, renamed' } });
    });
    expect(await same((t) => readTask(t, a))).toMatchObject({ inbox__own: false, someday__own: true });
    expect(await same((t) => readTask(t, b))).toMatchObject({ inbox__own: false, title: 'B, renamed' });
  });

  it('[SYNC-06] [DATA-07] a task reopened while the other device renames it: open, and renamed', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await mac.task({ title: 'Plan trip', status: 'done' });
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, async (tx) => void (await reopenTasks(tx, mac.ctx, { ids: [id] })));
      await runOp(phone, updateTask, { id, patch: { title: 'Plan the trip' } });
    });
    expect(await same((t) => readTask(t, id))).toMatchObject({
      title: 'Plan the trip',
      status: 'open',
      completed_at: null,
    });
  });

  it('[SYNC-06] [TREE-06] a task dropped inside another while the other device renames it: moved, and renamed', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const [a, b] = [await mac.task({ title: 'A' }), await mac.task({ title: 'B' })];
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(
        mac.ctx,
        async (tx) =>
          void (await dropTasks(tx, mac.ctx, { ids: [a], target: b, placement: 'inside', view: undefined })),
      );
      await runOp(phone, updateTask, { id: a, patch: { title: 'A, renamed' } });
    });
    expect(await same((t) => readTask(t, a))).toMatchObject({ title: 'A, renamed', parent_id: b });
  });

  it('[SYNC-06] [TREE-06] [VIEW-18] ADR 212: one task dropped into P1’s group on one device and P3’s on the other at once: one group on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await addMockProperties(mac);
    await sync.settled();
    const s = await mac.schema();
    const p = (label: string) => optionId(s, 'priority', label);
    const a = await mac.task({ title: 'A', props: { priority: p('P2') } });
    const b = await mac.task({ title: 'B', props: { priority: p('P1') } });
    const c = await mac.task({ title: 'C', props: { priority: p('P3') } });
    await sync.settled();
    const byPriority = { group_by: { by: 'field', field: 'priority' } };
    const into = async (t: TestCore, label: string) => groupDropOf(await t.schema(), byPriority, p(label), 'UTC');
    const [toP1, toP3] = [await into(mac, 'P1'), await into(phone, 'P3')];
    await sync.concurrently(async () => {
      await inTx(
        mac.ctx,
        async (tx) =>
          void (await dropTasks(tx, mac.ctx, { ids: [a], target: b, placement: 'after', view: undefined, into: toP1 })),
      );
      await inTx(
        phone.ctx,
        async (tx) =>
          void (await dropTasks(tx, phone.ctx, {
            ids: [a],
            target: c,
            placement: 'after',
            view: undefined,
            into: toP3,
          })),
      );
    });
    const onBoth = await same(async (t) => (await readTask(t, a)).priority);
    expect([p('P1'), p('P3')]).toContain(onBoth); // the later write's value, the same on both
  });

  it('[SYNC-06] [CMD-09] a task moved up while the other device moves its neighbour down: one order on both, each moved', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const a = await mac.task({ title: 'A' });
    await mac.task({ title: 'B' });
    const c = await mac.task({ title: 'C' });
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => moveAmongSiblings(tx, mac.ctx, { id: c, direction: -1, view: undefined }));
      await inTx(phone.ctx, (tx) => moveAmongSiblings(tx, phone.ctx, { id: a, direction: 1, view: undefined }));
    });
    const order = await same(titlesOf);
    expect(order.indexOf('C')).toBeLessThan(order.indexOf('B')); // C went above B
    expect(order.indexOf('A')).toBeGreaterThan(order.indexOf('B')); // A went below B
  });

  it('[SYNC-06] [EXP-03] an import merged on one device while the other renames a task: the file’s task arrives, the rename stays', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await mac.task({ title: 'Plan trip' });
    const elsewhere = createTestCore();
    await elsewhere.task({ title: 'From the file' });
    const text = JSON.stringify(await exportData(elsewhere.ctx));
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, async (tx) => void (await importData(tx, mac.ctx, { text, mode: 'merge' })));
      await runOp(phone, updateTask, { id, patch: { title: 'Plan the trip' } });
    });
    expect((await same(titlesOf)).sort()).toEqual(['From the file', 'Plan the trip']);
  });
});

describe('a merge import that renames a twin property', () => {
  it('[SYNC-06] [DATA-39] [EXP-06] the import renames the account’s own twin in its step while the other device sets that property on a task: one key each, the value kept, no repair after, on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await addMockProperties(mac);
    await sync.settled();
    const elsewhere = createTestCore();
    await addMockProperties(elsewhere);
    const file = await exportData(elsewhere.ctx);
    const priority = file.tables.property_def!.find((r) => r.key === 'priority')!;
    const ours = String((await storedRows(mac, 'property_def')).find((r) => r.key === 'priority')!.id);
    let lowest = elsewhere.ctx.ids(); // an id the engine makes, below the account's: the account's own is renamed
    while (ordinal(lowest, ours) >= 0) lowest = elsewhere.ctx.ids();
    const text = JSON.stringify({ ...file, tables: { property_def: [{ ...priority, id: lowest }] } });
    const p1 = optionId(await phone.schema(), 'priority', 'P1');
    await sync.concurrently(async () => {
      await inTx(mac.ctx, async (tx) => void (await importData(tx, mac.ctx, { text, mode: 'merge' })));
      await phone.task({ title: 'Call the bank', props: { priority: p1 } });
    });
    const keys = await same(async (t) =>
      (await storedRows(t, 'property_def'))
        .filter((r) => String(r.key).startsWith('priority') && !r.isDeleted)
        .map((r) => [r.id === lowest ? 'file' : 'account', r.key, r.name])
        .sort(),
    );
    expect(keys).toEqual([
      ['account', 'priority_2', 'Priority (2)'],
      ['file', 'priority', 'Priority'],
    ]);
    // the phone's value stays with the account's property, now under its new key ([DATA-39]: values untouched)
    const task = (await taskByTitle(mac, 'Call the bank')).id;
    expect(
      await same(async (t) => (await storedRows(t, 'task_prop', { task_id: task })).map((r) => r.property_id)),
    ).toEqual([ours]);
    expect(await same(async (t) => (await maintenance(t.ctx)).keys)).toEqual([]);
  });
});

describe('views and groups', () => {
  it('[SYNC-06] both devices make a view at once: both views, in one sidebar order on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await sync.concurrently(async () => {
      await runOp(mac, createView, { name: 'Calls', filter: { all: [] }, pinned: true });
      await runOp(phone, createView, { name: 'Errands', filter: { all: [] }, pinned: true });
    });
    const names = await same(async (t) => (await loadViews(t.ctx)).map((v) => v.name));
    expect(names).toEqual(expect.arrayContaining(['Calls', 'Errands']));
  });

  it('[SYNC-06] both devices make a sidebar group at once: both groups, in one order on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await sync.concurrently(async () => {
      await inTx(mac.ctx, async (tx) => void (await createSidebarGroup(tx, mac.ctx, { name: 'Work' })));
      await inTx(phone.ctx, async (tx) => void (await createSidebarGroup(tx, phone.ctx, { name: 'Home' })));
    });
    expect((await same(async (t) => (await loadSidebarGroups(t.ctx)).map((g) => g.name))).sort()).toEqual([
      'Home',
      'Work',
    ]);
  });

  it('[SYNC-06] [VIEW-16] a view unpinned while the other device renames it: unpinned, and renamed', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await runOp(mac, createView, { name: 'Calls', filter: { all: [] }, pinned: true });
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => setViewPinned(tx, mac.ctx, { id, pinned: false }));
      await runOp(phone, updateView, { id, view: asChanged({ name: 'Phone calls' }) });
    });
    expect(await same((t) => getView(t.ctx, id))).toMatchObject({ name: 'Phone calls', pinned: false });
  });

  it('[SYNC-06] [VIEW-01] ADR 228: a view’s icon changed while the other device renames it keeps both; two icons meet as one of them', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await runOp(mac, createView, { name: 'Calls', filter: { all: [] }, pinned: true });
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => setViewIcon(tx, mac.ctx, { id, icon: 'phone' }));
      await runOp(phone, updateView, { id, view: asChanged({ name: 'Phone calls' }) });
    });
    expect(await same((t) => getView(t.ctx, id))).toMatchObject({ name: 'Phone calls', icon: 'phone' });
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => setViewIcon(tx, mac.ctx, { id, icon: 'home' }));
      await inTx(phone.ctx, (tx) => setViewIcon(tx, phone.ctx, { id, icon: 'briefcase' }));
    });
    expect(['home', 'briefcase']).toContain((await same((t) => getView(t.ctx, id))).icon);
  });

  it('[SYNC-06] [VIEW-18] ADR 212’s amendment, point 11: a view regrouped from its pill while the other device renames it keeps both; two regroupings meet as one of them whole, never a mix', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await runOp(mac, createView, { name: 'Calls', filter: { all: [] }, pinned: true });
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(mac, setViewGrouping, { id, group_by: { by: 'field', field: 'do_date', dir: 'desc' } });
      await runOp(phone, updateView, { id, view: asChanged({ name: 'Phone calls' }) });
    });
    expect(await same((t) => getView(t.ctx, id))).toMatchObject({
      name: 'Phone calls',
      group_by: { by: 'field', field: 'do_date', dir: 'desc' },
    });
    await sync.concurrently(async () => {
      await runOp(mac, setViewGrouping, { id, group_by: { by: 'field', field: 'due_date' } });
      await runOp(phone, setViewGrouping, { id, group_by: null });
    });
    const merged = (await same((t) => getView(t.ctx, id))).group_by;
    expect([null, JSON.stringify({ by: 'field', field: 'due_date' })]).toContain(
      merged === null ? null : JSON.stringify(merged),
    ); // one whole value, never a mix
  });

  it('[SYNC-06] [VIEW-03] a built-in view reset while the other device renames it: its filter is the default again, and the name stays', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await seedThenRepair(mac.ctx, { created: true });
    const id = builtinViewId(mac.ctx, 'today');
    const seeded = await getView(mac.ctx, id);
    await runOp(mac, updateView, {
      id,
      view: asChanged<ViewPatch>({ filter: { field: 'status', op: 'eq', value: 'open' } }),
    }); // one Today's rules still make a new task match (D99)
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => resetView(tx, mac.ctx, { id }));
      await runOp(phone, updateView, { id, view: asChanged({ name: 'My day' }) });
    });
    expect(await same((t) => getView(t.ctx, id))).toMatchObject({ name: 'My day', filter: seeded.filter });
  });

  it('[SYNC-06] [VIEW-02] both devices restore the built-in views at once: one of each, live on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await seedThenRepair(mac.ctx, { created: true });
    const id = builtinViewId(mac.ctx, 'upcoming');
    await inTx(mac.ctx, (tx) => deleteView(tx, mac.ctx, { id }));
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, async (tx) => void (await restoreBuiltinViews(tx, mac.ctx)));
      await inTx(phone.ctx, async (tx) => void (await restoreBuiltinViews(tx, phone.ctx)));
    });
    const ids = await same(async (t) => (await loadViews(t.ctx)).map((v) => v.id));
    expect(ids.filter((v) => v === id)).toEqual([id]);
  });

  it('[SYNC-06] [VIEW-05] a task pinned as a view while the other device renames it: the view follows the task', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const task = await mac.task({ title: 'Plan trip' });
    await sync.settled();
    let view = '';
    await sync.concurrently(async () => {
      view = await runOp(mac, pinTaskAsView, { taskId: task, groupId: null });
      await runOp(phone, updateTask, { id: task, patch: { title: 'Plan the trip' } });
    });
    expect(await same(async (t) => (await getView(t.ctx, view)).filter)).toEqual({
      all: [{ field: 'status', op: 'eq', value: 'open' }, { under: task }],
    });
    expect(await same((t) => readTask(t, task))).toMatchObject({ title: 'Plan the trip' });
  });
});

describe('settings', () => {
  it('[SYNC-06] [DATA-27] both devices change the week start at once: one value on both, one of the two', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => setWeekStart(tx, mac.ctx, { day: 7 }));
      await inTx(phone.ctx, (tx) => setWeekStart(tx, phone.ctx, { day: 6 }));
    });
    expect([6, 7]).toContain(await same((t) => weekStart(t.ctx)));
  });

  it('[SYNC-06] [UI-98] both devices change the time format at once: one value on both, one of the two', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => setTimeFormat(tx, mac.ctx, { format: '12h' }));
      await inTx(phone.ctx, (tx) => setTimeFormat(tx, phone.ctx, { format: '24h' }));
    });
    expect(['12h', '24h']).toContain(await same((t) => timeFormat(t.ctx)));
  });

  it('[SYNC-06] [UI-106] both devices change the morning summary’s time at once: one value on both, one of the two', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => setMorningTime(tx, mac.ctx, { time: '07:30' }));
      await inTx(phone.ctx, (tx) => setMorningTime(tx, phone.ctx, { time: '08:15' }));
    });
    expect(['07:30', '08:15']).toContain(await same((t) => morningTime(t.ctx)));
  });

  it('[SYNC-06] [DATA-42] both devices change the home time zone at once: one value on both, one of the two', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => setHomeTimeZone(tx, mac.ctx, { zone: 'Asia/Kolkata' }));
      await inTx(phone.ctx, (tx) => setHomeTimeZone(tx, phone.ctx, { zone: 'Europe/Stockholm' }));
    });
    expect(['Asia/Kolkata', 'Europe/Stockholm']).toContain(await same((t) => homeTimeZone(t.ctx)));
  });

  it('[DATA-42] the device that creates the account gives it its zone; a device that joins in another zone keeps it', async () => {
    sync = await twoReplicas({
      macClock: zonedClock('Asia/Kolkata'),
      phoneClock: zonedClock('America/New_York'),
    });
    await seedNewAccount(sync.mac.ctx); // the Mac creates the account; the phone joins it, and never seeds (ADR 083)
    await sync.settled();
    expect(await same((t) => homeTimeZone(t.ctx))).toBe('Asia/Kolkata');
    expect(sync.phone.ctx.clock.timeZone).toBe('America/New_York'); // its own zone stays its own "today"'s
  });

  it('[SYNC-06] [PROP-23] P moved to a property on one device while the other turns it off for another: one binding on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await addMockProperties(mac);
    await sync.settled();
    const idOf = async (t: TestCore, key: string) => (await t.schema()).properties.find((p) => p.key === key)!.id;
    const [energy, priority] = [await idOf(phone, 'energy'), await idOf(mac, 'priority')];
    await sync.concurrently(async () => {
      await runOp(phone, setPProperty, { id: energy, on: true });
      await runOp(mac, setPProperty, { id: priority, on: false });
    });
    const key = await same(async (t) => propertyForP(await t.schema())?.key ?? null);
    expect(['energy', null]).toContain(key);
  });
});
