// [UI-23] Setting sync up (ADR 139): the dialog, opened from the palette and Settings → Sync; starting to sync
// through a relay; joining an account. [UI-76] The status (ADR 143), which opens Settings → Sync. [UI-78] [UI-79]
// Pausing, resuming and removing sync (ADR 145). Each is this device's, kept in its local state, so none has an undo step.
import { device, goes, onlyWhen, stays, ui, uiCommand, type Add } from './kit';

export function addSyncCommands(add: Add): void {
  // A device that already syncs doesn't set it up again: it pauses, or removes sync (ADR 137 decision 7).
  add(
    onlyWhen(
      (ctx) => !ctx.syncing,
      goes(uiCommand('sync.setUp', 'Set up sync…', undefined, (ctx) => ui(ctx).openSyncSetup())),
    ),
  );
  // [UI-76] The footer's status runs it: Settings → Sync holds the full words (ADR 143 decision 4).
  add(goes(uiCommand('sync.status', 'Sync status', undefined, (ctx) => ui(ctx).openSettings('sync'))));
  // [UI-78] Each offered only when it applies; Settings → Sync's switch runs one of them.
  add(
    onlyWhen(
      (ctx) => ctx.syncing === true && !ctx.syncPaused,
      stays(uiCommand('sync.pause', 'Pause sync', undefined, (ctx) => device(ctx).pauseSync(true))),
    ),
  );
  add(
    onlyWhen(
      (ctx) => ctx.syncing === true && ctx.syncPaused === true,
      stays(uiCommand('sync.resume', 'Resume sync', undefined, (ctx) => device(ctx).pauseSync(false))),
    ),
  );
  // [UI-80] The dialog with the code (ADR 146): only while this device syncs, as it holds the relay the code names.
  add(
    onlyWhen(
      (ctx) => ctx.syncing === true,
      stays(uiCommand('sync.addDevice', 'Add a device…', undefined, (ctx) => ui(ctx).openAddDevice())),
    ),
  );
  add({
    id: 'sync.remove',
    title: 'Remove sync from this device…',
    danger: true,
    screen: 'stays',
    when: (ctx) => ctx.syncing === true,
    // [UI-79] It asks first; the question's *Remove sync* runs it again, `confirmed`.
    run: async (ctx, args) => (args?.confirmed ? device(ctx).removeSync() : ui(ctx).askRemoveSync()),
  });
  add({
    id: 'sync.start',
    title: 'Start syncing',
    palette: false,
    screen: 'stays',
    // [SYNC-19] The relay kept on this device (`setRelay`, which refuses one that isn't), and sync starts.
    run: async (ctx, { relay }) => device(ctx).startSync(relay),
  });
  add({
    id: 'sync.join',
    title: 'Join an account',
    palette: false,
    screen: 'stays',
    // ADR 140: checked first (`joinPlan`), then the joined account replaces this device's, and the window reloads onto it.
    run: async (ctx, { phrase, relay }) => device(ctx).joinAccount(phrase, relay),
  });
}
