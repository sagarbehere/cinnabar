// [UI-106] [UI-108] The OS's half of reminders (ADR 200 decision 49): asking for permission, and the notifications it
// holds for this app. A shell that offers one has it (`tauri-notifier.ts`, gated by `host.ts`); in a browser it is null ([UI-107]).
import type { NotifyOs, NotifyPermission, Reminder, Scheduled } from '@cinnabar/core';

export interface Notifier {
  /** [UI-106] The OS whose notification centre this is, as Settings' words name it (`notifyWords`). */
  readonly os: NotifyOs;
  /** The OS's answer now, asking nothing. */
  permission: () => Promise<NotifyPermission>;
  /** Asks the person (the OS's own dialog, the first time); what they answered. */
  ask: () => Promise<NotifyPermission>;
  /**
   * Once a run (again after it fails), before any call that lists, schedules or withdraws: what earlier runs left
   * withdrawn, so that `held` is the whole truth from here on, whether or not the OS lets this run list them (R-439, R-482).
   */
  startRun: () => Promise<void>;
  /** This app's notifications the OS holds, still to come, with their keys (`reminderKey`), since `startRun`. */
  held: () => Promise<Scheduled[]>;
  /** Hands the OS these reminders, each under its number and key. */
  schedule: (items: readonly (Scheduled & { reminder: Reminder })[]) => Promise<void>;
  /** Withdraws these. */
  cancel: (ids: readonly number[]) => Promise<void>;
  /** Opens the OS's notification settings, where a refusal is changed (System Settings on the Mac; the app's page in Settings on iOS). */
  openSettings: () => Promise<void>;
  /** [UI-110] Calls `clicked` with a clicked reminder's data; a click that launched the app is held until this listens. */
  onClick: (clicked: (data: Readonly<Record<string, unknown>>) => void) => Promise<void>;
}
