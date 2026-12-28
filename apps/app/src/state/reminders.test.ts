import { APP_DISPLAY_NAME } from '@cinnabar/core/app-info';
import {
  notifyWords,
  builtinViewId,
  clickData,
  MORNING_SUMMARY,
  NOTIFY,
  zonedClock,
  readLocal,
  writeLocal,
  type NativeOs,
  type NotifyPermission,
  type Reminder,
  type Scheduled,
} from '@cinnabar/core';
import { writtenElsewhere } from '@cinnabar/core/testing';
import { addDays } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { shareTyped } from '@cinnabar/ui/logic';
import { describe, expect, it } from 'vitest';
import type { Notifier } from '../notifier';
import { createTestStore, loggingShell, type TestStore } from './testing';

// [UI-106] [UI-108] Reminders on this device: the switch, macOS's answer, and the plan handed to it.

/** A notifier as macOS would be: what it answers when asked, and what it holds. */
function testNotifier(answer: NotifyPermission = 'granted', name: NativeOs = 'macOS') {
  const os = {
    permission: 'prompt' as NotifyPermission,
    asks: 0,
    held: new Map<number, Scheduled & { reminder: Reminder }>(),
    calls: [] as string[],
    click: (_data: Record<string, unknown>) => undefined as void,
    next: 1,
  };
  const notifier: Notifier = {
    os: name,
    permission: async () => os.permission,
    ask: async () => {
      os.asks++;
      return (os.permission = answer);
    },
    held: async () => [...os.held.values()].map(({ id, key }) => ({ id, key })),
    next: async () => os.next,
    schedule: async (items, next) => {
      os.calls.push(`schedule ${items.map((i) => i.id).join(',')}`);
      for (const i of items) os.held.set(i.id, i);
      os.next = next;
    },
    cancel: async (ids) => {
      os.calls.push(`cancel ${ids.join(',')}`);
      for (const id of ids) os.held.delete(id);
    },
    openSettings: async () => void os.calls.push('settings'),
    onClick: async (clicked) => void (os.click = clicked),
  };
  return { os, notifier };
}
const TOMORROW = addDays(FIXTURE_TODAY, 1);
/** A notifier as at a start by a click on a reminder: it hands the store what macOS held for that click. */
function clickedNotifier(held: Record<string, unknown>): Notifier {
  return { ...testNotifier().notifier, onClick: async (clicked) => clicked(held) };
}
/** [UI-110] Where a click on a task's reminder leaves the app: on Today, the task selected and its detail open. */
const expectOpenOnToday = (t: TestStore, id: string) =>
  expect([t.store.state.viewId, t.store.state.selection, t.store.state.detailOpen]).toEqual([
    builtinViewId(t.core.ctx, 'today'),
    [id],
    true,
  ]);
const shown = (os: ReturnType<typeof testNotifier>['os']) =>
  [...os.held.values()].map((h) => [h.reminder.title, h.reminder.body]);

describe('[UI-106] [UI-108] reminders on this device', () => {
  it('[UI-106] off until turned on, never asking at start; on asks macOS, keeps it on this device and plans; off withdraws them', async () => {
    const { os, notifier } = testNotifier();
    const localState = createMemoryLocalState();
    const t = await createTestStore({ notifier, localState });
    await t.core.task({ title: 'Pay rent', due_date: TOMORROW });
    await t.store.testing.idle();
    expect([os.asks, os.held.size, t.store.notifyShown.value, t.store.state.notify.permission]).toEqual([
      0,
      0,
      { state: 'off', switchOn: false, full: false, morning: true, words: notifyWords('macOS') },
      null,
    ]); // off: macOS isn't asked at a refresh (review F1 of c18cad5)

    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    expect([os.asks, await readLocal(localState, NOTIFY), t.store.state.notify.on]).toEqual([1, true, true]);
    expect(shown(os)).toEqual([['Today', 'Pay rent (due)'], ...Array(6).fill(['Today', 'Pay rent (overdue)'])]); // ADR 225: Today's list each morning

    await t.store.run('settings.notifyOff');
    await t.store.testing.idle();
    expect([os.held.size, await readLocal(localState, NOTIFY), t.store.state.notify.on]).toEqual([0, false, false]);
  });

  it('[UI-106] with notifications off, a start withdraws what the OS still holds once, finishing a turning off that failed; later refreshes ask nothing (R-482, review F3 of 51bc871)', async () => {
    const { os, notifier } = testNotifier();
    const left: Reminder = {
      at: `${TOMORROW}T08:00:00.000Z`,
      title: 'Left behind',
      body: 'Due at 09:00',
      opens: { kind: 'today', taskId: null },
    };
    os.held.set(4, { id: 4, key: 'k4', reminder: left }); // turned off in a run whose withdrawal failed
    const t = await createTestStore({ notifier });
    await t.store.testing.idle();
    expect([os.held.size, os.asks, t.store.state.notify.on, os.calls]).toEqual([0, 0, false, ['cancel 4']]);
    await t.store.run('view.jump.2'); // more refreshes: once a run
    await t.store.testing.idle();
    expect(os.calls).toEqual(['cancel 4']);
  });

  it('[UI-108] a start plans against what an earlier run left: what is no longer planned is withdrawn, the rest kept under its number (B-157: rc.17 lists them; R-439)', async () => {
    const { os, notifier } = testNotifier('granted');
    os.permission = 'granted'; // allowed by an earlier run
    const localState = createMemoryLocalState();
    await writeLocal(localState, NOTIFY, true); // kept on by an earlier run
    const left: Reminder = {
      at: `${TOMORROW}T08:00:00.000Z`,
      title: 'Left behind',
      body: 'Due at 09:00',
      opens: { kind: 'today', taskId: null },
    };
    os.held.set(40, { id: 40, key: 'k40', reminder: left }); // the last run's, for a task since done
    const t = await createTestStore({ notifier, localState });
    await t.core.task({ title: 'Call', due_date: TOMORROW, due_time: '15:00' });
    await t.store.testing.idle();
    expect(os.held.has(40)).toBe(false);
    const planned = [...os.held.values()].map((h) => [h.id, h.key]);
    expect(planned.length).toBeGreaterThan(0);
    await t.store.run('view.jump.2'); // another refresh: what is held and still planned stays as it is
    await t.store.testing.idle();
    expect([...os.held.values()].map((h) => [h.id, h.key])).toEqual(planned);
    expect(os.asks).toBe(0);
  });

  it('[UI-106] refused by macOS, the switch keeps the choice, nothing is planned and it says so; the link opens System Settings; allowed there, it plans at once, with no second tap (the owner, 2026-11-18)', async () => {
    const { os, notifier } = testNotifier('denied');
    const localState = createMemoryLocalState();
    const t = await createTestStore({ notifier, localState });
    await t.core.task({ title: 'Call', due_date: TOMORROW, due_time: '15:00' });
    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    expect([t.store.state.notify, await readLocal(localState, NOTIFY), os.held.size]).toEqual([
      { on: true, permission: 'denied', full: false, morning: true },
      true,
      0,
    ]);
    expect(t.store.notifyShown.value).toMatchObject({ state: 'refused', switchOn: true });
    await t.store.run('settings.notifySettings');
    expect(os.calls).toEqual(['settings']);
    os.permission = 'granted'; // allowed in System Settings
    t.store.recheckNotify(); // back in the app
    await t.store.testing.idle();
    expect([t.store.notifyShown.value?.state, os.held.size, os.asks]).toEqual(['on', 8, 1]); // 7 summaries (tomorrow's, then overdue) and the 15:00 reminder; asked once
  });

  it('[UI-106] turned off while refused: kept off, every reminder withdrawn, the refusal still said (review F1 of d035723)', async () => {
    const { os, notifier } = testNotifier('denied');
    const localState = createMemoryLocalState();
    const t = await createTestStore({ notifier, localState });
    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    await t.store.run('settings.notifyOff');
    await t.store.testing.idle();
    expect([
      await readLocal(localState, NOTIFY),
      t.store.notifyShown.value?.switchOn,
      t.store.notifyShown.value?.state,
      os.held.size,
    ]).toEqual([false, false, 'refused', 0]);
  });

  it('[UI-106] an ask the OS gives no answer to keeps nothing: the OS allowing later doesn’t turn the switch on (review F3 of d035723)', async () => {
    const { os, notifier } = testNotifier('prompt');
    const localState = createMemoryLocalState();
    const t = await createTestStore({ notifier, localState });
    await t.core.task({ title: 'Call', due_date: TOMORROW, due_time: '15:00' });
    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    expect([await readLocal(localState, NOTIFY), t.store.notifyShown.value?.switchOn]).toEqual([undefined, false]);
    os.permission = 'granted';
    t.store.recheckNotify();
    await t.store.testing.idle();
    expect([t.store.notifyShown.value?.switchOn, os.held.size]).toEqual([false, 0]);
  });

  it('[UI-106] the OS allowing notifications never turns the switch on: off, nothing is planned (the owner, 2026-11-18)', async () => {
    const { os, notifier } = testNotifier();
    os.permission = 'granted';
    const t = await createTestStore({ notifier });
    await t.core.task({ title: 'Call', due_date: TOMORROW, due_time: '15:00' });
    t.store.recheckNotify();
    await t.store.testing.idle();
    expect([t.store.notifyShown.value?.switchOn, os.held.size, os.asks]).toEqual([false, 0, 0]);
  });

  it('[UI-106] on iOS, Settings’ words name iOS; on the Mac, macOS (ADR 207 decision 3)', async () => {
    const ios = await createTestStore({ notifier: testNotifier('denied', 'iOS').notifier });
    await ios.store.run('settings.notifyOn');
    await ios.store.testing.idle();
    expect(ios.store.notifyShown.value).toEqual({
      state: 'refused',
      switchOn: true,
      full: false,
      morning: true,
      words: notifyWords('iOS'),
    });
    expect(notifyWords('iOS').refused).toBe(`iOS has notifications off for ${APP_DISPLAY_NAME}`);
    const mac = await createTestStore({ notifier: testNotifier().notifier });
    expect(mac.store.notifyShown.value?.words.line).toContain('which macOS keeps outside');
  });

  it('[UI-106] notifications turned off in System Settings while on: the next plan hands nothing over, and the plan is no longer full (review F1 of 7071c01)', async () => {
    const { os, notifier } = testNotifier();
    const t = await createTestStore({ notifier });
    const pad = (n: number) => String(n).padStart(2, '0');
    for (let i = 0; i < 61; i++)
      await t.core.task({
        title: `T${i}`,
        do_date: TOMORROW,
        do_time: `${pad(10 + Math.floor(i / 6))}:${pad((i % 6) * 10)}`,
      }); // review F1 of c55ab43: 10:00, 10:10, …
    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    expect(t.store.state.notify.full).toBe(true);
    os.permission = 'denied';
    await t.core.task({ title: 'One more', due_date: TOMORROW }); // a change, so a refresh plans again
    await t.store.testing.idle();
    expect([t.store.state.notify.full, t.store.state.notify.permission, os.held.size]).toEqual([false, 'denied', 60]);
  });

  it('[UI-106] notifications turned off in System Settings while the app runs: Settings → Notifications shows it when it opens, and when the window comes back (the owner’s smoke test)', async () => {
    const { os, notifier } = testNotifier();
    const t = await createTestStore({ notifier });
    await t.core.task({ title: 'Call', due_date: FIXTURE_TODAY, due_time: '15:00' });
    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    os.permission = 'denied'; // no change to any task, so no refresh plans again
    await t.store.openSettings('notifications');
    await t.store.testing.idle();
    expect(t.store.state.notify.permission).toBe('denied');
    os.held.clear(); // as if macOS had dropped them while refused
    os.permission = 'granted';
    t.store.recheckNotify();
    await t.store.testing.idle();
    expect(t.store.state.notify.permission).toBe('granted');
    expect(shown(os)).toContainEqual(['Call', 'Due at 15:00']); // allowed again: planned at once (review F1 of 7651317)
  });

  it('[UI-108] after each change it plans again, handing macOS only what differs; on at the next start, it plans without asking', async () => {
    const { os, notifier } = testNotifier();
    const localState = createMemoryLocalState();
    const t = await createTestStore({ notifier, localState });
    const id = await t.core.task({ title: 'Call', due_date: TOMORROW, due_time: '15:00' });
    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    expect(shown(os).slice(0, 3)).toEqual([
      ['Today', 'Call (due)'],
      ['Call', 'Due at 15:00'],
      ['Today', 'Call (overdue)'],
    ]);
    os.calls.length = 0;
    await writtenElsewhere(t.core, 'task', id, { title: 'Call the bank' }); // as from another device
    await t.store.testing.idle();
    expect(os.calls).toEqual(['cancel 1,2,3,4,5,6,7,8', 'schedule 9,10,11,12,13,14,15,16']); // new numbers: none handed out twice
    expect(shown(os).slice(0, 2)).toEqual([
      ['Today', 'Call the bank (due)'],
      ['Call the bank', 'Due at 15:00'],
    ]);

    os.calls.length = 0;
    const again = await createTestStore({ notifier, localState, storage: t.core.storage });
    await again.store.testing.idle();
    expect([os.asks, os.calls, again.store.state.notify.on]).toEqual([1, [], true]); // what the last run handed over is listed (B-157: rc.17) and still the plan: nothing withdrawn or handed over again
  });

  it('[UI-106] [UI-108] a new morning time plans the summaries again at it (review F4 of d3864f8)', async () => {
    const { os, notifier } = testNotifier();
    const t = await createTestStore({ notifier });
    await t.core.task({ title: 'Pay rent', due_date: TOMORROW });
    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    await t.store.run('settings.setMorningTime', { time: '07:30' });
    await t.store.testing.idle();
    const ats = [...os.held.values()].map((h) => h.reminder.at);
    expect([ats[0], ats.length, new Set(ats.map((a) => a.slice(10)))]).toEqual([
      `${TOMORROW}T07:30:00.000Z`,
      7,
      new Set(['T07:30:00.000Z']),
    ]);
  });

  it('[UI-110] a click opens the app with the reminder’s task selected, placed as a jump; one deleted since says so; the summary opens Today at its top, nothing selected (ADR 239)', async () => {
    const { os, notifier } = testNotifier();
    const t = await createTestStore({ notifier });
    const [call, rent] = [
      await t.core.task({ title: 'Call', due_date: TOMORROW, due_time: '15:00' }),
      await t.core.task({ title: 'Rent', due_date: TOMORROW }),
    ];
    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    const data = (title: string) => clickData([...os.held.values()].find((h) => h.reminder.title === title)!.reminder);
    os.click(data('Call'));
    await t.store.testing.idle();
    expect([t.store.state.selection, t.store.state.detailOpen, t.store.state.listJump.to]).toEqual([
      [call],
      true,
      call,
    ]);
    const asked = t.store.state.listJump.n;
    os.click(data('Today'));
    await t.store.testing.idle();
    expect([t.store.state.viewId, t.store.state.selection, t.store.state.detailOpen]).toEqual([
      builtinViewId(t.core.ctx, 'today'),
      [],
      false,
    ]);
    expect(t.store.state.listJump).toEqual({ to: null, n: asked + 1 }); // Today at its top
    await writtenElsewhere(t.core, 'task', rent, { isDeleted: 1, deleted_at: '2026-01-01T00:00:00.000Z' });
    os.click({ opens: JSON.stringify({ kind: 'task', taskId: rent, kinds: ['due'], occurrence: null }) });
    await t.store.testing.idle();
    expect(t.store.state.toast?.message).toBe('That task is in the Trash'); // [UI-124]'s words for a task not live
    os.click({ opens: 'left by another version' }); // opens nothing more than the app
    await t.store.testing.idle();
    expect(t.faults).toEqual([]);
  });

  it('[UI-106] ADR 225: *Morning summary* off withdraws this device’s summaries and keeps its other reminders; on again plans them; kept on this device', async () => {
    const { os, notifier } = testNotifier();
    const localState = createMemoryLocalState();
    const t = await createTestStore({ notifier, localState });
    await t.core.task({ title: 'Call', due_date: TOMORROW, due_time: '15:00' });
    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    const titles = () => new Set(shown(os).map(([title]) => title));
    expect([titles(), t.store.notifyShown.value?.morning]).toEqual([new Set(['Today', 'Call']), true]);
    await t.store.run('settings.morningSummaryOff');
    await t.store.testing.idle();
    expect([shown(os), await readLocal(localState, MORNING_SUMMARY), t.store.notifyShown.value?.morning]).toEqual([
      [['Call', 'Due at 15:00']],
      false,
      false,
    ]);
    const again = await createTestStore({ notifier, localState, storage: t.core.storage });
    await again.store.testing.idle();
    expect(shown(os)).toEqual([['Call', 'Due at 15:00']]); // the next start keeps it off
    await again.store.run('settings.morningSummaryOn');
    await again.store.testing.idle();
    expect(titles()).toEqual(new Set(['Today', 'Call']));
  });

  it('[UI-105] [UI-110] ADR 225: a Today that needs repair sends its notice each morning instead; a click on it opens Today’s editor', async () => {
    const { os, notifier } = testNotifier();
    const t = await createTestStore({ notifier });
    const today = builtinViewId(t.core.ctx, 'today');
    await writtenElsewhere(t.core, 'view', today, {
      filter: JSON.stringify({ field: 'estimate', op: 'gt', value: 3 }),
    });
    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    const notices = [...os.held.values()].filter((h) => h.reminder.opens.kind === 'todayProblem');
    expect([notices.length, notices[0]?.reminder.body]).toEqual([
      7,
      `Today’s filter needs repair: open ${APP_DISPLAY_NAME} to fix it.`,
    ]);
    const asked = t.store.state.listJump.n;
    os.click(clickData(notices[0]!.reminder));
    await t.store.testing.idle();
    expect([t.store.state.viewId, t.store.state.screen, t.store.state.editor?.viewId]).toEqual([
      today,
      'editor',
      today,
    ]);
    expect(t.store.state.listJump.n).toBe(asked); // ADR 239 decision 3: the notice as before, no jump to Today's top
    expect(t.faults).toEqual([]);
  });

  it('[UI-110] a click that launched the app, held by macOS until the app listens, opens its task once the app has started (review F1 of 8e5abda)', async () => {
    const first = await createTestStore({ notifier: null });
    const id = await first.core.task({ title: 'Call', due_date: TOMORROW, due_time: '15:00' });
    await first.store.testing.idle();
    const held = { opens: JSON.stringify({ kind: 'task', taskId: id, kinds: ['due'], occurrence: null }) };
    const coldLaunch = clickedNotifier(held); // handed over as soon as it listens
    const t = await createTestStore({ notifier: coldLaunch, storage: first.core.storage });
    await t.store.testing.idle();
    expect([t.store.state.selection, t.store.state.detailOpen]).toEqual([[id], true]);
  });

  it('[UI-110] a click on a task that has left the open view (the Inbox) opens Today, where it is listed, with it selected (the owner’s check, 2026-11-13)', async () => {
    const localState = createMemoryLocalState();
    const first = await createTestStore({ notifier: null, localState });
    await first.store.run('view.jump.1'); // the Inbox, kept as the last view
    const id = await first.core.task({ title: 'Blog image', do_date: FIXTURE_TODAY, do_time: '16:36', inbox: false });
    await first.store.testing.idle();
    const held = { opens: JSON.stringify({ kind: 'task', taskId: id, kinds: ['do'], occurrence: null }) };
    const t = await createTestStore({ notifier: clickedNotifier(held), storage: first.core.storage, localState });
    await t.store.testing.idle();
    expectOpenOnToday(t, id);
  });

  it('[UI-110] ADR 239 decision 3: a reminder of a task neither Today nor the open view (the Inbox) holds opens it in All tasks, placed as a jump', async () => {
    const localState = createMemoryLocalState();
    const first = await createTestStore({ notifier: null, localState });
    await first.store.run('view.jump.1'); // the Inbox, kept as the last view
    const id = await first.core.task({ title: 'Call', due_date: TOMORROW, due_time: '15:00', inbox: false });
    await first.store.testing.idle();
    const held = { opens: JSON.stringify({ kind: 'task', taskId: id, kinds: ['due'], occurrence: null }) };
    const t = await createTestStore({ notifier: clickedNotifier(held), storage: first.core.storage, localState });
    await t.store.testing.idle();
    expect([
      t.store.state.viewId,
      t.store.state.selection,
      t.store.state.detailOpen,
      t.store.state.listJump.to,
    ]).toEqual([builtinViewId(t.core.ctx, 'all'), [id], true, id]);
  });

  it('[UI-107] in a browser there is no switch: Settings shows the browser’s words, and the morning time can still be changed', async () => {
    const t = await createTestStore({ notifier: null });
    expect(t.store.notifyShown.value).toBeNull();
    await t.store.run('settings.setMorningTime', { time: '07:30' });
    await t.store.testing.idle();
    expect(t.store.morningTime.value).toBe('07:30');
  });

  it('[UI-108] a notifier that fails stops neither the start nor a refresh: the plan is a job of its own, and says so; off, a refresh asks the OS nothing (R-440, review F1 of c18cad5)', async () => {
    const { notifier } = testNotifier();
    let calls = 0;
    const fail = async () => {
      calls++;
      throw new Error('plugin not available');
    };
    const failing: Notifier = { ...notifier, permission: fail, held: fail };
    const localState = createMemoryLocalState();
    await writeLocal(localState, NOTIFY, true);
    const t = await createTestStore({ notifier: failing, localState });
    await t.store.testing.idle();
    expect([t.store.state.toast?.message, calls]).toEqual(['Couldn’t finish “Plan reminders”.', 1]);
    await t.core.task({ title: 'Still listed', do_date: FIXTURE_TODAY });
    await t.store.testing.idle();
    expect(t.store.state.counts[builtinViewId(t.core.ctx, 'today')]).toEqual({ rest: 1, someday: 0 }); // the refresh went on
    await t.store.run('settings.notifyOff'); // off: its withdrawal fails (the plugin is gone)
    await t.store.testing.idle();
    await t.core.task({ title: 'Another', do_date: FIXTURE_TODAY }); // the run's one try while off (`withdrawOnce`)
    await t.store.testing.idle();
    const asked = calls;
    await t.core.task({ title: 'And another', do_date: FIXTURE_TODAY });
    await t.store.testing.idle();
    expect(calls).toBe(asked); // then refreshes ask the OS nothing
  });

  it('[UI-110] [UI-90] a reminder that launched the app opens its task in Today though text was kept in another view; the text comes back as the entry’s draft (R-442, D151)', async () => {
    const localState = createMemoryLocalState();
    const first = await createTestStore({ notifier: null, localState });
    const id = await first.core.task({ title: 'Call', due_date: FIXTURE_TODAY, due_time: '23:00' });
    await first.store.testing.idle();
    await first.store.run('view.jump.1');
    await first.store.run('task.new');
    const stop = shareTyped('entry', () => 'Buy milk');
    first.store.pageHidden();
    await first.store.testing.idle();
    stop(); // the app ended while hidden
    const held = { opens: JSON.stringify({ kind: 'task', taskId: id, kinds: ['due'], occurrence: null }) };
    const t = await createTestStore({
      notifier: clickedNotifier(held),
      localState,
      storage: first.core.storage,
      newAccount: false,
      device: first.core.ctx.device,
      clock: first.core.ctx.clock,
    });
    await t.store.testing.idle();
    expectOpenOnToday(t, id);
    expect(t.store.state.entry).toMatchObject({ text: 'Buy milk' });
  });

  for (const screen of ['settings.open', 'trash.open', 'help.shortcuts', 'view.new'] as const) {
    it(`[UI-110] a reminder clicked while ${screen} shows opens its task on the list, as quick find does (R-441, D153)`, async () => {
      const { os, notifier } = testNotifier();
      const t = await createTestStore({ notifier });
      const id = await t.core.task({ title: 'Call', due_date: TOMORROW, due_time: '15:00' });
      await t.store.run('settings.notifyOn');
      await t.store.testing.idle();
      await t.store.run(screen);
      await t.store.testing.idle();
      os.click(clickData([...os.held.values()].find((h) => h.reminder.title === 'Call')!.reminder));
      await t.store.testing.idle();
      expect([t.store.state.screen, t.store.state.selection, t.store.state.detailOpen]).toEqual(['list', [id], true]);
    });
  }

  it('[UI-110] [UI-67] a reminder clicked over the view editor with unsaved changes asks first; Discard then opens its task (R-441, D153)', async () => {
    const { os, notifier } = testNotifier();
    const t = await createTestStore({ notifier });
    const id = await t.core.task({ title: 'Call', due_date: TOMORROW, due_time: '15:00' });
    await t.store.run('settings.notifyOn');
    await t.store.run('view.edit');
    await t.store.testing.idle();
    t.store.editorSession.value!.setName('Capture');
    os.click(clickData([...os.held.values()].find((h) => h.reminder.title === 'Call')!.reminder));
    await t.store.testing.idle();
    expect([t.store.state.screen, t.store.state.editor?.leaving]).toEqual(['editor', expect.any(Function)]);
    await t.store.editorLeave.discard();
    expect([t.store.state.screen, t.store.state.selection]).toEqual(['list', [id]]);
  });

  it('[UI-106] on, but macOS has forgotten its answer for the app: the switch reads off, nothing is planned, and turning it on asks again (R-456, D148)', async () => {
    const { os, notifier } = testNotifier();
    const localState = createMemoryLocalState();
    await writeLocal(localState, NOTIFY, true); // kept on by an earlier run
    const t = await createTestStore({ notifier, localState });
    await t.core.task({ title: 'Call', due_date: TOMORROW, due_time: '15:00' });
    await t.store.testing.idle();
    expect([t.store.notifyShown.value?.state, t.store.notifyShown.value?.switchOn, os.held.size, os.asks]).toEqual([
      'off',
      false,
      0,
      0,
    ]); // os.permission: 'prompt'
    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    expect([t.store.notifyShown.value?.state, os.held.size, os.asks]).toEqual(['on', 8, 1]); // 7 summaries and the 15:00 reminder
  });

  it('[UI-106] the window back while notifications are off and Settings → Notifications isn’t shown asks macOS nothing (note F1 of 81ac982)', async () => {
    const { notifier } = testNotifier();
    let asked = 0;
    const t = await createTestStore({ notifier: { ...notifier, permission: async () => (asked++, 'prompt') } });
    await t.store.testing.idle();
    t.store.recheckNotify();
    await t.store.testing.idle();
    expect(asked).toBe(0);
    await t.store.openSettings('notifications');
    t.store.recheckNotify();
    t.store.recheckNotify(); // the page shown and the window's focus, together on the Mac: one read (review F1 of f8ad0af)
    await t.store.testing.idle();
    expect(asked).toBe(2); // the section opening, and the window back while it shows
    t.store.recheckNotify();
    await t.store.testing.idle();
    expect(asked).toBe(3); // a later return reads again
  });

  it('[UI-113] on iOS, each plan that changes what the OS holds writes one line to the diagnostic log, the measure on; a plan with nothing to change, none', async () => {
    const { notifier } = testNotifier('granted', 'iOS');
    const logged: string[] = [];
    const shell = loggingShell(logged);
    const t = await createTestStore({ notifier, wakes: shell, log: shell });
    await t.core.task({ title: 'Call', due_date: TOMORROW, due_time: '10:00' });
    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    const plans = () => logged.filter((l) => l.startsWith('plan '));
    expect(plans()).toHaveLength(1);
    expect(plans()[0]).toMatch(/^plan 1\t7\t\d{4}-/); // one timed reminder, 7 summaries (tomorrow's first), its instant
    await t.store.run('view.jump.2'); // a refresh: the same plan, nothing to change
    await t.store.testing.idle();
    expect(plans()).toHaveLength(1);
  });

  it('[UI-113] [UI-110] ADR 243 decision 8: each click’s line says what it did once done, never a title or an id', async () => {
    const { os, notifier } = testNotifier();
    const logged: string[] = [];
    const shell = loggingShell(logged);
    const t = await createTestStore({ notifier, log: shell });
    const call = await t.core.task({ title: 'Call zqx', due_date: TOMORROW, due_time: '15:00' });
    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    const data = (title: string) => clickData([...os.held.values()].find((h) => h.reminder.title === title)!.reminder);
    os.click(data('Call zqx'));
    await t.store.testing.idle();
    os.click(data('Today'));
    await t.store.testing.idle();
    await writtenElsewhere(t.core, 'task', call, { isDeleted: 1, deleted_at: '2026-01-01T00:00:00.000Z' });
    os.click({ opens: JSON.stringify({ kind: 'task', taskId: call, kinds: ['due'], occurrence: null }) });
    await t.store.testing.idle();
    os.click({
      opens: JSON.stringify({ kind: 'task', taskId: 'not-synced-here-yet000', kinds: ['due'], occurrence: null }),
    });
    await t.store.testing.idle();
    os.click({ opens: 'left by another version' });
    await t.store.testing.idle();
    const clicks = logged.filter((l) => l.startsWith('click '));
    expect(clicks).toEqual([
      expect.stringMatching(/^click A notification clicked: its task opened in (Today|another list)$/),
      'click A notification clicked: Today opened at its top',
      'click A notification clicked: its task was in the Trash',
      'click A notification clicked: its task wasn’t on this device',
      'click A notification clicked: nothing opened (its data didn’t read)',
    ]);
    expect(clicks.join('\n')).not.toMatch(new RegExp(`zqx|${call}`));
  });

  it('[UI-113] ADR 243 decision 10: the permission as read, written when it changed this page, from its one setter', async () => {
    const { os, notifier } = testNotifier('denied');
    const logged: string[] = [];
    const t = await createTestStore({ notifier, log: loggingShell(logged) });
    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    t.store.recheckNotify(); // still refused: no line
    await t.store.testing.idle();
    os.permission = 'granted';
    t.store.recheckNotify();
    await t.store.testing.idle();
    expect(logged.filter((l) => l.startsWith('permission '))).toEqual([
      'permission Notifications: not allowed',
      'permission Notifications: allowed',
    ]);
  });

  it('[UI-113] on iOS the store hands every module the measured storage, values and notifier: a slow job names its slow call (review F2 of 9c9fb93)', async () => {
    const { notifier } = testNotifier('granted', 'iOS');
    const slow: Notifier = {
      ...notifier,
      permission: () => new Promise((resolve) => setTimeout(() => void resolve(notifier.permission()), 1_200)),
    };
    const logged: string[] = [];
    const shell = loggingShell(logged);
    const t = await createTestStore({ notifier: slow, wakes: shell, log: shell });
    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    const busy = logged.filter((l) => l.startsWith('busy '));
    expect(
      busy.some((l) => /iOS: permission 1\.\d\u00a0s/.test(l) && l.includes('Turn notifications on')),
      busy.join('\n'),
    ).toBe(true);
  });

  it("[UI-108] the clock jumping (a wake, the clock set) plans again at the minute's turn, with no change to any task (R-457, D156)", async () => {
    const { os, notifier } = testNotifier();
    let at = `${FIXTURE_TODAY}T08:00:00.000Z`;
    let moved = (): void => undefined;
    const t = await createTestStore({ notifier, clock: zonedClock('UTC', () => at), watchMinute: (f) => (moved = f) });
    await t.core.task({ title: 'Call', due_date: FIXTURE_TODAY, due_time: '10:00' });
    await t.store.run('settings.notifyOn');
    await t.store.testing.idle();
    expect(shown(os)).toContainEqual(['Call', 'Due at 10:00']);
    at = `${FIXTURE_TODAY}T11:00:00.000Z`; // slept past it
    moved();
    await t.store.testing.idle();
    expect(shown(os)).not.toContainEqual(['Call', 'Due at 10:00']); // planned again from the new now
  });

  it('[UI-108] ADR 230: a plan reads the two switches together, neither waiting for the other', async () => {
    const { notifier } = testNotifier('granted');
    const kept = createMemoryLocalState();
    await writeLocal(kept, NOTIFY, true);
    const reads: string[] = [];
    const localState = {
      ...kept,
      get: (key: string) => {
        reads.push(`asked ${key}`);
        return kept.get(key).then((value) => (reads.push(`had ${key}`), value));
      },
    };
    const t = await createTestStore({ notifier, localState });
    await t.store.testing.idle();
    const switches = reads.filter((r) => r.endsWith(NOTIFY.key) || r.endsWith(MORNING_SUMMARY.key));
    expect(switches.slice(0, 2).sort()).toEqual([`asked ${MORNING_SUMMARY.key}`, `asked ${NOTIFY.key}`].sort());
  });
});
