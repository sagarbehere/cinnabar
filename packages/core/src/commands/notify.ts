// [UI-106] Settings → Notifications' commands (ADR 200 decision 44): the morning summary's time, synced, so an undo step;
// this device's switch and the link to the OS's notification settings, kept or done on this device only, so none.
import { setMorningTime } from '../operations/settings';
import { device, stays, uiCommand, type Add } from './kit';
import { undoable } from './undoable';

export function addNotifyCommands(add: Add): void {
  add({
    id: 'settings.setMorningTime',
    title: 'Set morning summary time',
    palette: false,
    // [UI-106] Settings → Notifications' *Morning summary at*, synced.
    run: (ctx, { time }) => undoable(ctx, 'Morning summary time', (tx) => setMorningTime(tx, ctx.core, { time })),
  });
  // [UI-106] Settings → Notifications' switch: this device only (local, so no undo step); on, the app asks the OS first.
  // Not in the palette: a browser has no notifications of its own to turn on ([UI-107]); Settings shows the switch where they are.
  add({
    ...stays(uiCommand('settings.notifyOn', 'Turn notifications on', undefined, (ctx) => device(ctx).setNotify(true))),
    palette: false,
  });
  add({
    ...stays(
      uiCommand('settings.notifyOff', 'Turn notifications off', undefined, (ctx) => device(ctx).setNotify(false)),
    ),
    palette: false,
  });
  // [UI-106] ADR 225: *Morning summary*, this device's switch (local, so no undo step); not in the palette, as the switch above.
  add({
    ...stays(
      uiCommand('settings.morningSummaryOn', 'Turn morning summary on', undefined, (ctx) =>
        device(ctx).setMorningSummary(true),
      ),
    ),
    palette: false,
  });
  add({
    ...stays(
      uiCommand('settings.morningSummaryOff', 'Turn morning summary off', undefined, (ctx) =>
        device(ctx).setMorningSummary(false),
      ),
    ),
    palette: false,
  });
  // [UI-106] Settings → Notifications' link when the OS has notifications off for the app: System Settings on the Mac, Settings on iOS.
  add({
    ...stays(
      uiCommand('settings.notifySettings', 'Open notification settings', undefined, (ctx) =>
        device(ctx).openNotifySettings(),
      ),
    ),
    palette: false,
  });
  addDiagnosticsCommands(add);
}

/** [UI-113] [UI-116] Help → Diagnostics' commands: *Detailed timing*, this device's switch, and *Clear*. */
function addDiagnosticsCommands(add: Add): void {
  // [UI-113] ADR 232 decision 5: *Detailed timing*, this device's switch (local, so no undo step); shown where the
  // diagnostics are (iOS), so not in the palette, as the switches above.
  add({
    ...stays(
      uiCommand('settings.detailedTimingOn', 'Turn detailed timing on', undefined, (ctx) =>
        device(ctx).setDetailedTiming(true),
      ),
    ),
    palette: false,
  });
  add({
    ...stays(
      uiCommand('settings.detailedTimingOff', 'Turn detailed timing off', undefined, (ctx) =>
        device(ctx).setDetailedTiming(false),
      ),
    ),
    palette: false,
  });
  // [UI-116] *Clear*: the log emptied on this device. Its button and Help → Diagnostics' key run it; *Copy* is no command,
  // as a queued command runs after the click or key is handled, when iOS no longer allows the clipboard (ADR 144).
  add({
    ...stays(
      uiCommand('help.clearDiagnostics', 'Clear the diagnostics', undefined, (ctx) => device(ctx).clearDiagnostics()),
    ),
    palette: false,
  });
}
