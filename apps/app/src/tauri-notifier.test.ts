import { readLocal, REMINDER_KEYS, type Reminder } from '@cinnabar/core';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// macOS's notification centre as the plugin shows it: what it holds, by number, and its answer about permission.
const os = vi.hoisted(() => ({ held: new Map<number, { title: string; extra: unknown; at: Date }>(), granted: null as boolean | null, answer: 'granted', opened: [] as string[], clicked: null as null | ((n: { id: number; data?: Record<string, string> }) => void) }));
vi.mock('@choochmeque/tauri-plugin-notifications-api', () => ({
  isPermissionGranted: async () => os.granted,
  requestPermission: async () => os.answer,
  pending: async () => [...os.held.keys()].map((id) => ({ id, title: '', body: '', schedule: {} })),
  cancel: async (ids: number[]) => ids.forEach((id) => os.held.delete(id)),
  sendNotification: async (o: { id: number; title: string; extra: unknown; schedule: { at: { date: Date } } }) => void os.held.set(o.id, { title: o.title, extra: o.extra, at: o.schedule.at.date }),
  Schedule: { at: (date: Date) => ({ at: { date } }) },
  onNotificationClicked: async (cb: (n: { id: number; data?: Record<string, string> }) => void) => void (os.clicked = cb),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (command: string) => void os.opened.push(command) }));
const { tauriNotifier } = await import('./tauri-notifier');

const reminder = (title: string): Reminder => ({ at: '2026-11-17T08:00:00.000Z', title, body: 'Due at 09:00', opens: { kind: 'task', taskId: title, kinds: ['due'], occurrence: null } });

describe('[UI-108] the Mac app’s notifier (D147)', () => {
  beforeEach(() => {
    os.held.clear();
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
    const n = tauriNotifier(createMemoryLocalState());
    await n.schedule([{ id: 1, key: 'k1', reminder: reminder('A') }]);
    os.held.delete(1); // delivered, or removed in Notification Centre
    os.held.set(7, { title: 'left by an older build', extra: {}, at: new Date() });
    expect(await n.held()).toEqual([{ id: 7, key: '' }]);
  });
});
