// [UI-23] Setting sync up (ADR 139): the dialog, opened from the palette and Settings → Sync; starting to sync
// through a relay; joining an account. [UI-76] [UI-77] The status, and the owner id to copy (ADR 143). Each is this
// device's, kept in its local state, so none has an undo step.
import { goes, onlyWhen, stays, ui, uiCommand, type Add } from './kit';

export function addSyncCommands(add: Add): void {
  // A device that already syncs doesn't set it up again (pausing and stopping are ADR 137 decision 7's).
  add(onlyWhen((ctx) => !ctx.syncing, goes(uiCommand('sync.setUp', 'Set up sync…', undefined, (ctx) => ui(ctx).openSyncSetup()))));
  // [UI-76] The footer's status runs it: Settings → Sync holds the full words (ADR 143 decision 4).
  add(goes(uiCommand('sync.status', 'Sync status', undefined, (ctx) => ui(ctx).openSettings('sync'))));
  // [UI-77] The id a relay's list of owners names; only while this device syncs, as Settings → Sync shows it then.
  add(onlyWhen((ctx) => ctx.syncing === true, stays(uiCommand('sync.copyOwnerId', 'Copy owner id', undefined, (ctx) => ui(ctx).copyOwnerId()))));
  add({
    id: 'sync.start',
    title: 'Start syncing',
    palette: false,
    screen: 'stays',
    // [SYNC-19] The relay kept on this device (`setRelay`, which refuses one that isn't), and sync starts.
    run: async (ctx, { relay }) => ui(ctx).startSync(relay),
  });
  add({
    id: 'sync.join',
    title: 'Join an account',
    palette: false,
    screen: 'stays',
    // ADR 140: checked first (`joinPlan`), then the joined account replaces this device's, and the window reloads onto it.
    run: async (ctx, { phrase, relay }) => ui(ctx).joinAccount(phrase, relay),
  });
}
