// Settings' commands ([UI-22], [PROP-17], [PROP-23], [CMD-48], [CMD-49], [UI-23]): opening it, the synced settings, this device's name and theme, and Settings → Sync's.
import { setInherited, setPProperty, setWeekStart } from '../operations/settings';
import { propertyById } from '../query';
import { device, goes, ui, uiCommand, type Add } from './kit';
import { addSyncCommands } from './sync';
import { addUpdateCommands } from './update';
import { undoable } from './undoable';

export function addSettingsCommands(add: Add): void {
  add(goes(uiCommand('settings.open', 'Settings…', [{ keys: 'Mod+,' }], (ctx) => ui(ctx).openSettings())));
  add({
    id: 'settings.setInherited',
    title: 'Inherited by subtasks',
    palette: false,
    // [PROP-17] Built-in fields; properties use property.update.
    run: (ctx, { field, inherited }) => undoable(ctx, 'Inherited by subtasks', (tx) => setInherited(tx, ctx.core, { field, inherited })),
  });
  add({
    id: 'property.setP',
    title: 'Set with P',
    palette: false,
    // [PROP-23] The panel's switch: `P` moves to this property, or is unbound (ADR 108); by id (ADR 125).
    run: async (ctx, { id, on }) => {
      const schema = await ctx.schema();
      const p = propertyById(schema, id);
      await undoable(ctx, on ? `Set with P: ${p.name}` : 'P unbound', (tx) => setPProperty(tx, ctx.core, schema, { id: p.id, on }));
    },
  });
  add({
    id: 'settings.setWeekStart',
    title: 'Set week start',
    palette: false,
    run: (ctx, { day }) => undoable(ctx, 'Week start', (tx) => setWeekStart(tx, ctx.core, { day })),
  });
  add({
    id: 'settings.setTheme',
    title: 'Change theme…',
    screen: 'stays', // as `stays()` sets, written here so the arguments' type reaches `run` (ADR 138)
    // [CMD-49] From the palette: the Theme picker. With a choice: this device's theme (local, so no undo step).
    run: async (ctx, args) => (args === undefined ? ui(ctx).openPicker('theme') : device(ctx).setTheme(args.theme)),
  });
  add({
    id: 'settings.renameDevice',
    title: 'Rename this device…',
    screen: 'goes', // as `goes()` sets, written here so the arguments' type reaches `run` (ADR 138)
    // [CMD-48] From the palette: the name's field in Settings → General. With a name: kept on this device
    // (renameDevice in device.ts); local, so no undo step.
    run: async (ctx, args) => (args === undefined ? ui(ctx).openSettings('general', 'device-name') : device(ctx).renameDevice(args.label)),
  });
  addSyncCommands(add); // [UI-23] Settings → Sync
  addUpdateCommands(add); // [UI-81]
}
