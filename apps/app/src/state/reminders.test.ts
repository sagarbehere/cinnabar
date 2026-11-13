import { NOTIFY, readLocal, type Reminder, type Scheduled } from '@cinnabar/core';
import { writtenElsewhere } from '@cinnabar/core/testing';
import { addDays } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import type { Notifier, NotifyPermission } from '../notifier';
import { createTestStore } from './testing';

// [UI-106] [UI-108] Reminders on this device: the switch, macOS's answer, and the plan handed to it.

/** A notifier as macOS would be: what it answers when asked, and what it holds. */
function testNotifier(answer: NotifyPermission = 'granted') {
  const os = { permission: 'prompt' as NotifyPermission, asks: 0, held: new Map<number, Scheduled & { reminder: Reminder }>(), calls: [] as string[] };
  const notifier: Notifier = {
    permission: async () => os.permission,
    ask: async () => {
      os.asks++;
      return (os.permission = answer);
    },
    held: async () => [...os.held.values()].map(({ id, key }) => ({ id, key })),
    schedule: async (items) => {
      os.calls.push(`schedule ${items.map((i) => i.id).join(',')}`);
      for (const i of items) os.held.set(i.id, i);
    },
    cancel: async (ids) => {
      os.calls.push(`cancel ${ids.join(',')}`);
      for (const id of ids) os.held.delete(id);
    },
    openSettings: async () => void os.calls.push('settings'),
  };
  return { os, notifier };
}
const TOMORROW = addDays(FIXTURE_TODAY, 1);
const shown = (os: ReturnType<typeof testNotifier>['os']) => [...os.held.values()].map((h) => [h.reminder.title, h.reminder.body]);

describe('[UI-106] [UI-108] reminders on this device', () => {
  it('[UI-106] off until turned on, never asking at start; on asks macOS, keeps it on this device and plans; off withdraws them', async () => {
    const { os, notifier } = testNotifier();
    const localState = createMemoryLocalState();
    const t = await createTestStore({ notifier, localState });
    await t.core.task({ title: 'Pay rent', due_date: TOMORROW });
    await t.store.idle();
    expect([os.asks, os.held.size, t.store.notifyShown.value]).toEqual([0, 0, { on: false, permission: 'prompt', full: false }]);

    await t.store.run('settings.notifyOn');
    await t.store.idle();
    expect([os.asks, await readLocal(localState, NOTIFY), t.store.state.notify.on]).toEqual([1, true, true]);
    expect(shown(os)).toEqual([['Today', 'Pay rent (due)']]);

    await t.store.run('settings.notifyOff');
    await t.store.idle();
    expect([os.held.size, await readLocal(localState, NOTIFY), t.store.state.notify.on]).toEqual([0, false, false]);
  });

  it('[UI-106] refused by macOS, it stays off and says so; the link opens System Settings', async () => {
    const { os, notifier } = testNotifier('denied');
    const localState = createMemoryLocalState();
    const t = await createTestStore({ notifier, localState });
    await t.store.run('settings.notifyOn');
    await t.store.idle();
    expect([t.store.state.notify, await readLocal(localState, NOTIFY), os.held.size]).toEqual([{ on: false, permission: 'denied', full: false }, undefined, 0]);
    await t.store.run('settings.notifySettings');
    expect(os.calls).toEqual(['settings']);
  });

  it('[UI-106] notifications turned off in System Settings while on: the next plan hands nothing over, and the plan is no longer full (review F1 of 7071c01)', async () => {
    const { os, notifier } = testNotifier();
    const t = await createTestStore({ notifier });
    for (let i = 0; i < 61; i++) await t.core.task({ title: `T${i}`, do_date: TOMORROW, do_time: `${10 + Math.floor(i / 6)}:${(i % 6) * 10}`.replace(/:0$/, ':00') });
    await t.store.run('settings.notifyOn');
    await t.store.idle();
    expect(t.store.state.notify.full).toBe(true);
    os.permission = 'denied';
    await t.core.task({ title: 'One more', due_date: TOMORROW }); // a change, so a refresh plans again
    await t.store.idle();
    expect([t.store.state.notify.full, t.store.state.notify.permission, os.held.size]).toEqual([false, 'denied', 60]);
  });

  it('[UI-108] after each change it plans again, handing macOS only what differs; on at the next start, it plans without asking', async () => {
    const { os, notifier } = testNotifier();
    const localState = createMemoryLocalState();
    const t = await createTestStore({ notifier, localState });
    const id = await t.core.task({ title: 'Call', due_date: TOMORROW, due_time: '15:00' });
    await t.store.run('settings.notifyOn');
    await t.store.idle();
    expect(shown(os)).toEqual([['Today', 'Call (due)'], ['Call', 'Due at 15:00']]);
    os.calls.length = 0;
    await writtenElsewhere(t.core, 'task', id, { title: 'Call the bank' }); // as from another device
    await t.store.idle();
    expect(os.calls).toEqual(['cancel 1,2', 'schedule 1,2']);
    expect(shown(os)).toEqual([['Today', 'Call the bank (due)'], ['Call the bank', 'Due at 15:00']]);

    os.calls.length = 0;
    const again = await createTestStore({ notifier, localState, storage: t.core.storage });
    await again.store.idle();
    expect([os.asks, os.calls, again.store.state.notify.on]).toEqual([1, [], true]); // the same plan: nothing to change
  });

  it('[UI-106] [UI-108] a new morning time plans the summaries again at it (review F4 of d3864f8)', async () => {
    const { os, notifier } = testNotifier();
    const t = await createTestStore({ notifier });
    await t.core.task({ title: 'Pay rent', due_date: TOMORROW });
    await t.store.run('settings.notifyOn');
    await t.store.idle();
    await t.store.run('settings.setMorningTime', { time: '07:30' });
    await t.store.idle();
    expect([...os.held.values()].map((h) => h.reminder.at)).toEqual([`${TOMORROW}T07:30:00.000Z`]);
  });

  it('[UI-107] in a browser there is no switch: Settings shows the browser’s words, and the morning time can still be changed', async () => {
    const t = await createTestStore({ notifier: null });
    expect(t.store.notifyShown.value).toBeNull();
    await t.store.run('settings.setMorningTime', { time: '07:30' });
    await t.store.idle();
    expect(t.store.morningTime.value).toBe('07:30');
  });
});
