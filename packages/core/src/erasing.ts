// [UI-93] [CMD-53] Erasing this device's data (ADR 176): the box in Settings → Data, its question, and the reason a
// failed erase gives ([UI-73]). Erasing itself is the app's (`apps/app/src/storage.ts`, `eraseAccount`).
import { APP_DISPLAY_NAME } from './app-info';
import type { SyncTone } from './sync-status';

/** [UI-93] The box that ends Settings → Data. */
export const ERASE_BOX = {
  title: 'Erase this device’s data',
  text: 'Removes every task, view and setting on this device and starts it over with a new, empty account. Nothing is removed from your relay or your other devices.',
} as const;

/** [UI-93] The question *Erase…* asks; while this device syncs, it says where the account's tasks stay. */
export function eraseQuestion(syncing: boolean): { message: string; detail: string[]; erase: string } {
  const removed =
    'Every task, view and setting on this device is removed, and it starts over with a new, empty account. This can’t be undone.';
  const stays =
    'Your tasks stay on your relay and your other devices; this device leaves that account. To join it again you need its recovery phrase.';
  return { message: 'Erase this device’s data?', detail: syncing ? [removed, stays] : [removed], erase: 'Erase' };
}

/**
 * [UI-93] Whether the question offers *Export first*: while this device has changes its relay hasn't received (its
 * status isn't *Synced*, [UI-76]: paused, syncing, a problem), or doesn't sync (`off`).
 */
export const eraseOffersExport = (tone: SyncTone): boolean => tone !== 'synced';

/** [UI-73] [CMD-53] Why an erase deleted nothing: another window still held the database (else the browser's own words). */
export const ERASE_HELD = `Another window of ${APP_DISPLAY_NAME} is still using it. Close it, then try again.`;
