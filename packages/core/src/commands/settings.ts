// Settings' commands ([UI-22], [PROP-17], [CMD-48]): opening it, the synced settings, and this device's name.
import { setInherited, setWeekStart } from '../operations/settings';
import { goes, ui, uiCommand, type Add } from './kit';
import { undoable } from './undoable';

export function addSettingsCommands(add: Add): void {
  add(goes(uiCommand('settings.open', 'Settings…', [{ keys: 'Mod+,' }], (ctx) => ui(ctx).openSettings())));
  add<{ field: string; inherited: boolean }>({
    id: 'settings.setInherited',
    title: 'Inherited by subtasks',
    palette: false,
    // [PROP-17] Built-in fields; properties use property.update.
    run: (ctx, { field, inherited }) => undoable(ctx, 'Inherited by subtasks', (tx) => setInherited(tx, ctx.core, { field, inherited })),
  });
  add<{ day: number }>({
    id: 'settings.setWeekStart',
    title: 'Set week start',
    palette: false,
    run: (ctx, { day }) => undoable(ctx, 'Week start', (tx) => setWeekStart(tx, ctx.core, { day })),
  });
  add<{ label: string } | undefined>(goes({
    id: 'settings.renameDevice',
    title: 'Rename this device…',
    // [CMD-48] From the palette: the name's field in Settings → General. With a name: kept on this device
    // (renameDevice in device.ts); local, so no undo step.
    run: async (ctx, args) => (args === undefined ? ui(ctx).openSettings('general', 'device-name') : ui(ctx).renameDevice(args.label)),
  }));
}
