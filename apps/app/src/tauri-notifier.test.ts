import { readLocal, REMINDER_KEYS, updateLocal, type Reminder } from '@cinnabar/core';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// macOS's notification centre as the plugin shows it: what it holds, by number, and its answer about permission. The
// plugin lists only what this process scheduled (its `getPending` keeps a request only if its in-memory map holds it,
// R-439): `ours` is that map, emptied by `relaunch`.
const os = vi.hoisted(() => ({ held: new Map<number, { title: string; extra: unknown; at: Date }>(), ours: new Set<number>(), refuses: new Set<number>(), granted: null as boolean | null, answer: 'granted', opened: [] as string[], clicked: null as null | ((n: { id: number; data?: Record<string, string> }) => void) }));
vi.mock('@choochmeque/tauri-plugin-notifications-api', () => ({
  isPermissionGranted: async () => os.granted,
  requestPermission: async () => os.answer,
  pending: async () => [...os.held.keys()].filter((id) => os.ours.has(id)).map((id) => ({ id, title: '', body: '', schedule: {} })),
  cancel: async (ids: number[]) => ids.forEach((id) => os.held.delete(id)),
  cancelAll: async () => os.held.clear(),
  sendNotification: async (o: { id: number; title: string; extra: unknown; schedule: { at: { date: Date } } }) => {
    if (os.refuses.has(o.id)) throw new Error('pastScheduledTime');
    os.held.set(o.id, { title: o.title, extra: o.extra, at: o.schedule.at.date });
    os.ours.add(o.id);
  },
  Schedule: { at: (date: Date) => ({ at: { date } }) },
  onNotificationClicked: async (cb: (n: { id: number; data?: Record<string, string> }) => void) => void (os.clicked = cb),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (command: string) => void os.opened.push(command) }));
const { deviceNotifier } = await import('./tauri-notifier');
/** The notifier of a host that offers one (R-443: built only from the host). */
function tauriNotifier(localState: ReturnType<typeof createMemoryLocalState>) {
  const n = deviceNotifier({ notifier: 'macOS' }, localState);
  if (!n) throw new Error('a host that offers a notifier builds one');
  return n;
}

const reminder = (title: string): Reminder => ({ at: '2026-11-17T08:00:00.000Z', title, body: 'Due at 09:00', opens: { kind: 'task', taskId: title, kinds: ['due'], occurrence: null } });

describe('[UI-108] the shell’s notifier (D147)', () => {
  it('[UI-107] none where the host offers none (a browser, or a shell built without the plugin)', () => {
    expect(deviceNotifier({ notifier: null }, createMemoryLocalState())).toBeNull();
    expect(deviceNotifier({ notifier: 'iOS' }, createMemoryLocalState())?.os).toBe('iOS'); // [UI-106] its words name its OS
  });

  beforeEach(() => {
    os.held.clear();
    os.ours.clear();
    os.refuses.clear();
    os.granted = null;
    os.opened.length = 0;
  });

  it('[UI-106] macOS’s answer: not asked yet, allowed or refused; asking returns what the person chose; the button opens System Settings', async () => {
    const n = tauriNotifier(createMemoryLocalState());
    expect(await n.permission()).toBe('prompt');
    os.granted = false;
    expect(await n.permission()).toBe('denied');
    expect(await n.ask()).toBe('granted');
    await n.openSettings();
    expect(os.opened).toEqual(['open_notification_settings']);
  });

  it('[UI-108] each reminder handed over at its instant, with its click’s data; the keys kept on this device say which each number is', async () => {
    const local = createMemoryLocalState();
    const n = tauriNotifier(local);
    await n.schedule([{ id: 1, key: 'k1', reminder: reminder('A') }, { id: 2, key: 'k2', reminder: reminder('B') }]);
    expect(os.held.get(1)).toEqual({ title: 'A', extra: { opens: JSON.stringify(reminder('A').opens) }, at: new Date('2026-11-17T08:00:00.000Z') });
    expect(await n.held()).toEqual([{ id: 1, key: 'k1' }, { id: 2, key: 'k2' }]);
    await n.cancel([1]);
    expect([await n.held(), await readLocal(local, REMINDER_KEYS)]).toEqual([[{ id: 2, key: 'k2' }], { 2: 'k2' }]);
  });

  it('[UI-110] a click hands over the reminder’s data as macOS kept it; one with none, an empty record', async () => {
    const got: unknown[] = [];
    await tauriNotifier(createMemoryLocalState()).onClick((data) => got.push(data));
    os.clicked?.({ id: 1, data: { opens: '{"kind":"today","taskId":null}' } });
    os.clicked?.({ id: 2 });
    expect(got).toEqual([{ opens: '{"kind":"today","taskId":null}' }, {}]);
  });

  it('[UI-108] what macOS holds is the truth: a number it no longer holds is gone, and one with no key kept reads as unwanted', async () => {
    const local = createMemoryLocalState();
    const n = tauriNotifier(local);
    await n.schedule([{ id: 1, key: 'k1', reminder: reminder('A') }, { id: 2, key: 'k2', reminder: reminder('B') }]);
    os.held.delete(1); // delivered, or removed in Notification Centre
    await updateLocal(local, REMINDER_KEYS, (kept) => ({ keep: Object.fromEntries(Object.entries(kept ?? {}).filter(([id]) => id !== '2')), answer: undefined })); // lost
    expect(await n.held()).toEqual([{ id: 2, key: '' }]);
  });

  it('[UI-106] [UI-108] a new run of the app sees what earlier runs scheduled, which the plugin can’t list: `startRun` withdraws them all with their keys, so turning off or a smaller plan leaves none behind (R-439, D155, R-482)', async () => {
    const local = createMemoryLocalState();
    await tauriNotifier(local).schedule([1, 2, 3].map((id) => ({ id, key: `k${id}`, reminder: reminder(`T${id}`) })));
    os.ours.clear(); // the app quits and starts again
    const next = tauriNotifier(local);
    expect([await next.held(), os.held.size]).toEqual([[], 3]); // what the plugin can list: none of them
    await next.startRun();
    expect([await next.held(), os.held.size, await readLocal(local, REMINDER_KEYS)]).toEqual([[], 0, {}]);
    await next.schedule([{ id: 1, key: 'k1', reminder: reminder('T1') }]);
    expect([await next.held(), [...os.held.keys()]]).toEqual([[{ id: 1, key: 'k1' }], [1]]); // listed now, and not withdrawn again
  });

  it('[UI-108] a reminder macOS refuses partway leaves those already handed over with their keys (R-462)', async () => {
    const local = createMemoryLocalState();
    const n = tauriNotifier(local);
    os.refuses.add(2);
    await expect(n.schedule([{ id: 1, key: 'k1', reminder: reminder('A') }, { id: 2, key: 'k2', reminder: reminder('B') }])).rejects.toThrow('pastScheduledTime');
    expect(await n.held()).toEqual([{ id: 1, key: 'k1' }]);
  });
});
