// [UI-106] [UI-108] The OS's half of reminders (ADR 200 decision 49): asking for permission, and the notifications it
// holds for this app. A shell that offers one has it (`tauri-notifier.ts`, gated by `host.ts`); in a browser it is null ([UI-107]).
import type { NativeOs, NotifyPermission, Reminder, Scheduled } from '@cinnabar/core';

export interface Notifier {
  /** [UI-106] The OS whose notification centre this is, as Settings' words name it (`notifyWords`). */
  readonly os: NativeOs;
  /** The OS's answer now, asking nothing. */
  permission: () => Promise<NotifyPermission>;
  /** Asks the person (the OS's own dialog, the first time); what they answered. */
  ask: () => Promise<NotifyPermission>;
  /** This app's notifications the OS holds, still to come (earlier runs' too), with their keys (`reminderKey`). */
  held: () => Promise<Scheduled[]>;
  /** [UI-108] The number the next new reminder takes (`reminderChanges`' `from`). */
  next: () => Promise<number>;
  /** Hands the OS these reminders, each under its number and key; `next` is where the numbers go on. */
  schedule: (items: readonly (Scheduled & { reminder: Reminder })[], next: number) => Promise<void>;
  /** Withdraws these. */
  cancel: (ids: readonly number[]) => Promise<void>;
  /** Opens the OS's notification settings, where a refusal is changed (System Settings on the Mac; the app's notifications page in iOS's Settings). */
  openSettings: () => Promise<void>;
  /** [UI-110] Calls `clicked` with a clicked reminder's data; a click that launched the app is held until this listens. */
  onClick: (clicked: (data: Readonly<Record<string, unknown>>) => void) => Promise<void>;
}
