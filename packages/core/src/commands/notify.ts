// [UI-106] Settings → Notifications' commands (ADR 200 decision 44): the morning summary's time, synced, so an undo step;
// this device's switch and the link to macOS's settings, kept or done on this device only, so none.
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
  // [UI-106] Settings → Notifications' switch: this device only (local, so no undo step); on, the app asks macOS first.
  // Not in the palette: a browser has no notifications of its own to turn on ([UI-107]); Settings shows the switch where they are.
  add({ ...stays(uiCommand('settings.notifyOn', 'Turn notifications on', undefined, (ctx) => device(ctx).setNotify(true))), palette: false });
  add({ ...stays(uiCommand('settings.notifyOff', 'Turn notifications off', undefined, (ctx) => device(ctx).setNotify(false))), palette: false });
  // [UI-106] Settings → Notifications' link when macOS has notifications off for Cinnabar.
  add({ ...stays(uiCommand('settings.notifySettings', 'Open macOS notification settings', undefined, (ctx) => device(ctx).openNotifySettings())), palette: false });
}
