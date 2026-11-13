// [UI-106] [UI-108] The OS's half of reminders (ADR 200 decision 49): asking for permission, and the notifications it
// holds for this app. Only the Mac app has one (`tauri-notifier.ts`); in a browser it is null ([UI-107]).
import type { Reminder, Scheduled } from '@cinnabar/core';

/** What the OS says of this app's notifications: allowed, refused (in System Settings), or not asked yet. */
export type NotifyPermission = 'granted' | 'denied' | 'prompt';

export interface Notifier {
  /** The OS's answer now, asking nothing. */
  permission: () => Promise<NotifyPermission>;
  /** Asks the person (macOS's own dialog, the first time); what they answered. */
  ask: () => Promise<NotifyPermission>;
  /**
   * This app's notifications the OS holds, still to come, with their keys (`reminderKey`): all of them, whatever process
   * scheduled them. A notifier that can list only its own process's withdraws the rest at its first call (R-439).
   */
  held: () => Promise<Scheduled[]>;
  /** Hands the OS these reminders, each under its number and key. */
  schedule: (items: readonly (Scheduled & { reminder: Reminder })[]) => Promise<void>;
  /** Withdraws these. */
  cancel: (ids: readonly number[]) => Promise<void>;
  /** Opens System Settings' notifications, where a refusal is changed. */
  openSettings: () => Promise<void>;
  /** [UI-110] Calls `clicked` with a clicked reminder's data; a click that launched the app is held until this listens. */
  onClick: (clicked: (data: Readonly<Record<string, unknown>>) => void) => Promise<void>;
}
