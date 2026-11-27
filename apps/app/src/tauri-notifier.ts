// [UI-106] [UI-108] The shell's notifier (ADR 200 decision 49): reminders scheduled with the OS's notification centre
// through tauri-plugin-notifications, which fires them with the app closed. The OS's pending list carries no data of
// ours, so which reminder each number is (its key) is kept on this device beside it (`REMINDER_KEYS`, D147): the OS's
// list says which numbers are still to come, the kept keys what each is; a number with no key reads as unwanted.
// From 0.5.0-rc.17 the plugin lists what the OS holds, earlier runs' requests too (upstream PR 407, B-157: rc.16 listed only
// what this process scheduled, so each run began by withdrawing all, R-439, R-482). No number is handed out twice (the OS replaces a shown notification by a new one under its number), so the next is kept too (`REMINDER_NEXT`), and a
// fired reminder's key is let go when the next reminders are handed over, so the kept keys stay as many as the plan's.
import {
  clickData,
  firstReminderNumber,
  readLocal,
  REMINDER_KEYS,
  REMINDER_NEXT,
  updateLocal,
  type NativeOs,
  type NotifyPermission,
  type Scheduled,
} from '@cinnabar/core';
import type { LocalState } from '@cinnabar/storage/adapter';
import {
  cancel,
  isPermissionGranted,
  onNotificationClicked,
  pending,
  requestPermission,
  Schedule,
  sendNotification,
} from '@choochmeque/tauri-plugin-notifications-api';
import { invoke } from '@tauri-apps/api/core';
import type { Host } from './host';
import type { Notifier } from './notifier';

/** This device's notifier: the shell's, where the host offers one (R-443); none in a browser ([UI-107]). */
export const deviceNotifier = (host: Pick<Host, 'notifier'>, localState: LocalState): Notifier | null =>
  host.notifier ? tauriNotifier(localState, host.notifier) : null;

function tauriNotifier(localState: LocalState, os: NativeOs): Notifier {
  /** The kept keys, changed under the windows' lock (`updateLocal`). */
  const keep = (change: (keys: Record<string, string>) => Record<string, string>) =>
    updateLocal(localState, REMINDER_KEYS, (kept) => ({ keep: change({ ...kept }), answer: undefined }));
  return {
    os,
    // The plugin answers null while the OS hasn't asked yet.
    permission: async (): Promise<NotifyPermission> => {
      const granted: boolean | null = await isPermissionGranted();
      return granted === null ? 'prompt' : granted ? 'granted' : 'denied';
    },
    ask: async (): Promise<NotifyPermission> => {
      const answer = await requestPermission();
      return answer === 'granted' ? 'granted' : answer === 'denied' ? 'denied' : 'prompt';
    },
    held: async (): Promise<Scheduled[]> => {
      const keys = (await readLocal(localState, REMINDER_KEYS)) ?? {};
      return (await pending()).map(({ id }) => ({ id, key: keys[String(id)] ?? '' }));
    },
    next: async () =>
      (await readLocal(localState, REMINDER_NEXT)) ??
      firstReminderNumber((await readLocal(localState, REMINDER_KEYS)) ?? {}),
    schedule: async (items, next) => {
      // Kept before they are handed over, so a refusal partway leaves none sent without its key (R-462); a key whose
      // number never reached the OS is never listed. The keys of numbers the OS no longer holds (fired, or removed) go.
      const still = new Set((await pending()).map(({ id }) => String(id)));
      await keep((keys) => ({
        ...Object.fromEntries(Object.entries(keys).filter(([id]) => still.has(id))),
        ...Object.fromEntries(items.map((i) => [String(i.id), i.key])),
      }));
      await updateLocal(localState, REMINDER_NEXT, () => ({ keep: next, answer: undefined }));
      for (const { id, reminder } of items) {
        await sendNotification({
          id,
          title: reminder.title,
          body: reminder.body,
          // arch-exception(clock-new-date): the plugin takes a Date; this is the planner's instant, never the host's clock
          schedule: Schedule.at(new Date(reminder.at)),
          extra: clickData(reminder),
        });
      }
    },
    cancel: async (ids) => {
      await cancel([...ids]);
      await keep((keys) => Object.fromEntries(Object.entries(keys).filter(([id]) => !ids.includes(Number(id)))));
    },
    openSettings: () => invoke('open_notification_settings'), // lib.rs: System Settings' Notifications pane on the Mac; the app's notifications page in iOS's Settings
    // The plugin holds a click that launched the app until a listener is active (the spike, decision 49); `extra` comes back as `data`.
    onClick: async (clicked) => void (await onNotificationClicked((n) => clicked(n.data ?? {}))),
  };
}
