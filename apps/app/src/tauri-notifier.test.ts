import { readLocal, REMINDER_KEYS, updateLocal, type Reminder } from '@cinnabar/core';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// macOS's notification centre as the plugin shows it from 0.5.0-rc.17: what it holds, by number, earlier runs' requests
// too (B-157), and its answer about permission.
const os = vi.hoisted(() => ({
  held: new Map<number, { title: string; extra: unknown; at: Date }>(),
  refuses: new Set<number>(),
  granted: null as boolean | null,
  answer: 'granted',
  opened: [] as string[],
  clicked: null as null | ((n: { id: number; data?: Record<string, string> }) => void),
}));
vi.mock('@choochmeque/tauri-plugin-notifications-api', () => ({
  isPermissionGranted: async () => os.granted,
  requestPermission: async () => os.answer,
  pending: async () => [...os.held.keys()].map((id) => ({ id, title: '', body: '', schedule: {} })),
  cancel: async (ids: number[]) => ids.forEach((id) => os.held.delete(id)),
  sendNotification: async (o: { id: number; title: string; extra: unknown; schedule: { at: { date: Date } } }) => {
    if (os.refuses.has(o.id)) throw new Error('pastScheduledTime');
    os.held.set(o.id, { title: o.title, extra: o.extra, at: o.schedule.at.date });
  },
  Schedule: { at: (date: Date) => ({ at: { date } }) },
  onNotificationClicked: async (cb: (n: { id: number; data?: Record<string, string> }) => void) =>
    void (os.clicked = cb),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (command: string) => void os.opened.push(command) }));
const { deviceNotifier } = await import('./tauri-notifier');
/** The notifier of a host that offers one (R-443: built only from the host). */
function tauriNotifier(localState: ReturnType<typeof createMemoryLocalState>) {
  const n = deviceNotifier({ notifier: 'macOS' }, localState);
  if (!n) throw new Error('a host that offers a notifier builds one');
  return n;
}

const reminder = (title: string): Reminder => ({
  at: '2026-11-17T08:00:00.000Z',
  title,
  body: 'Due at 09:00',
  opens: { kind: 'task', taskId: title, kinds: ['due'], occurrence: null },
});
/** Two reminders, numbers 1 and 2, as a plan hands them over. */
const TWO = [
  { id: 1, key: 'k1', reminder: reminder('A') },
  { id: 2, key: 'k2', reminder: reminder('B') },
];

describe('[UI-108] the shell’s notifier (D147)', () => {
  it('[UI-107] none where the host offers none (a browser, or a shell built without the plugin)', () => {
    expect(deviceNotifier({ notifier: null }, createMemoryLocalState())).toBeNull();
    expect(deviceNotifier({ notifier: 'iOS' }, createMemoryLocalState())?.os).toBe('iOS'); // [UI-106] its words name its OS
  });

  beforeEach(() => {
    os.held.clear();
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
    await n.schedule(TWO, 3);
    expect(os.held.get(1)).toEqual({
      title: 'A',
      extra: { opens: JSON.stringify(reminder('A').opens) },
      at: new Date('2026-11-17T08:00:00.000Z'),
    });
    expect(await n.held()).toEqual([
      { id: 1, key: 'k1' },
      { id: 2, key: 'k2' },
    ]);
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
    await n.schedule(TWO, 3);
    os.held.delete(1); // delivered, or removed in Notification Centre
    await updateLocal(local, REMINDER_KEYS, (kept) => ({
      keep: Object.fromEntries(Object.entries(kept ?? {}).filter(([id]) => id !== '2')),
      answer: undefined,
    })); // lost
    expect(await n.held()).toEqual([{ id: 2, key: '' }]);
  });

  it('[UI-106] [UI-108] a new run of the app sees what earlier runs scheduled, with their keys, so turning off or a smaller plan leaves none behind (B-157: rc.17 lists them; R-439, R-482)', async () => {
    const local = createMemoryLocalState();
    await tauriNotifier(local).schedule(
      [1, 2, 3].map((id) => ({ id, key: `k${id}`, reminder: reminder(`T${id}`) })),
      4,
    );
    const next = tauriNotifier(local); // the app quits and starts again
    expect(await next.held()).toEqual([1, 2, 3].map((id) => ({ id, key: `k${id}` })));
    await next.cancel([2, 3]);
    expect([await next.held(), [...os.held.keys()], await readLocal(local, REMINDER_KEYS)]).toEqual([
      [{ id: 1, key: 'k1' }],
      [1],
      { 1: 'k1' },
    ]);
  });

  it('[UI-108] a reminder macOS refuses partway leaves those already handed over with their keys (R-462)', async () => {
    const local = createMemoryLocalState();
    const n = tauriNotifier(local);
    os.refuses.add(2);
    await expect(n.schedule(TWO, 3)).rejects.toThrow('pastScheduledTime');
    expect(await n.held()).toEqual([{ id: 1, key: 'k1' }]);
  });

  it('[UI-108] the next number is kept, so none is handed out twice; a fired reminder’s key goes at the next hand-over; with none kept, the count starts past every kept key', async () => {
    const local = createMemoryLocalState();
    const n = tauriNotifier(local);
    expect(await n.next()).toBe(1);
    await n.schedule([{ id: 1, key: 'k1', reminder: reminder('A') }], 2);
    os.held.delete(1); // fired: shown in Notification Centre, no longer pending
    expect(await n.next()).toBe(2); // not 1 again, which would replace the one shown
    await n.schedule([{ id: 2, key: 'k2', reminder: reminder('B') }], 3);
    expect([await readLocal(local, REMINDER_KEYS), await n.next()]).toEqual([{ 2: 'k2' }, 3]);
    await n.schedule([{ id: 3, key: 'k3', reminder: reminder('C') }], 4); // 2 still held: its key stays
    expect([await readLocal(local, REMINDER_KEYS), await n.held()]).toEqual([
      { 2: 'k2', 3: 'k3' },
      [
        { id: 2, key: 'k2' },
        { id: 3, key: 'k3' },
      ],
    ]);
    const before = createMemoryLocalState(); // a device from before the count was kept
    await updateLocal(before, REMINDER_KEYS, () => ({ keep: { 4: 'k4', 9: 'k9' }, answer: undefined }));
    expect(await tauriNotifier(before).next()).toBe(10);
  });
});
