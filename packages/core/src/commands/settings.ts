// Settings' commands ([UI-22], [PROP-17], [PROP-23], [CMD-48], [CMD-49], [CMD-54], [UI-23]): opening it, the synced settings, this device's name, theme and text size, and Settings → Sync's.
import {
  setBuiltinChip,
  setHomeTimeZone,
  setInherited,
  setPProperty,
  setTimeFormat,
  setWeekStart,
  setWorkday,
} from '../operations/settings';
import { propertyById } from '../query';
import { device, goes, stays, ui, uiCommand, type Add } from './kit';
import { addNotifyCommands } from './notify';
import { addSyncCommands } from './sync';
import { textSizeAfter, textSizeIn } from './text-size';
import { addUpdateCommands } from './update';
import { undoable } from './undoable';

/** [PROP-17] What an inheritance box says, a built-in field's and a property's: its command's title and undo label (R-483). */
export const INHERITED_TEXT = 'Inherited by subtasks';
/** [PROP-13] What a chip box says, a built-in field's and a property's (ADR 190, ADR 206): likewise. */
export const CHIP_TEXT = 'Show as a chip by default';
/** [PROP-23] What a property's P switch says: `property.setP`'s title (review F1 of 6ab6529). */
export const SET_WITH_P_TEXT = 'Set with P';

export function addSettingsCommands(add: Add): void {
  add(goes(uiCommand('settings.open', 'Settings…', [{ keys: 'Mod+,' }], (ctx) => ui(ctx).openSettings())));
  add({
    id: 'settings.setInherited',
    title: INHERITED_TEXT,
    palette: false,
    // [PROP-17] Built-in fields; properties use property.update.
    run: (ctx, { field, inherited }) =>
      undoable(ctx, INHERITED_TEXT, (tx) => setInherited(tx, ctx.core, { field, inherited })),
  });
  add({
    id: 'settings.setBuiltinChip',
    title: CHIP_TEXT,
    palette: false,
    // [PROP-13] ADR 190: a built-in field (Notes); properties use property.update.
    run: (ctx, { field, chip }) => undoable(ctx, CHIP_TEXT, (tx) => setBuiltinChip(tx, ctx.core, { field, chip })),
  });
  add({
    id: 'property.setP',
    title: SET_WITH_P_TEXT,
    palette: false,
    // [PROP-23] The panel's switch: `P` moves to this property, or is unbound (ADR 108); by id (ADR 125).
    run: async (ctx, { id, on }) => {
      const schema = await ctx.schema();
      const p = propertyById(schema, id);
      await undoable(ctx, on ? `${SET_WITH_P_TEXT}: ${p.name}` : 'P unbound', (tx) =>
        setPProperty(tx, ctx.core, schema, { id: p.id, on }),
      );
    },
  });
  addGeneralCommands(add);
  addNotifyCommands(add); // [UI-106] Settings → Notifications
  add({
    id: 'settings.setTheme',
    title: 'Change theme…',
    screen: 'stays', // as `stays()` sets, written here so the arguments' type reaches `run` (ADR 138)
    // [CMD-49] From the palette: the Theme picker. With a choice: this device's theme (local, so no undo step).
    run: async (ctx, args) => (args === undefined ? ui(ctx).openPicker('theme') : device(ctx).setTheme(args.theme)),
  });
  add({
    id: 'settings.textSize',
    title: 'Text size…',
    screen: 'stays', // as `stays()` sets, written here so the arguments' type reaches `run` (ADR 138)
    // [CMD-54] From the palette: the panel. With a size: this device's, in the range (R-269; local, so no undo step);
    // `null`: the default again.
    run: async (ctx, args) =>
      args === undefined
        ? ui(ctx).openTextSize()
        : device(ctx).setTextSize(args.size === null ? null : textSizeIn(args.size)),
  });
  // [CMD-54] One pixel larger or smaller, from the palette only (⌘+ and ⌘− stay the browser's zoom); nothing at the range's ends.
  add(stays(uiCommand('settings.largerText', 'Larger text', undefined, (ctx) => stepTextSize(ctx, 1))));
  add(stays(uiCommand('settings.smallerText', 'Smaller text', undefined, (ctx) => stepTextSize(ctx, -1))));
  add({
    id: 'settings.renameDevice',
    title: 'Rename this device…',
    screen: 'goes', // as `goes()` sets, written here so the arguments' type reaches `run` (ADR 138)
    // [CMD-48] From the palette: the name's field in Settings → General. With a name: kept on this device
    // (renameDevice in device.ts); local, so no undo step.
    run: async (ctx, args) =>
      args === undefined ? ui(ctx).openSettings('general', 'device-name') : device(ctx).renameDevice(args.label),
  });
  addSyncCommands(add); // [UI-23] Settings → Sync
  addUpdateCommands(add); // [UI-81]
}

/** [CMD-54] This device's text size one pixel larger or smaller (local, so no undo step), unless it is at the range's end. */
async function stepTextSize(ctx: Parameters<typeof device>[0], by: 1 | -1) {
  const actions = device(ctx);
  const next = textSizeAfter(actions.textSize(), by);
  if (next !== null) await actions.setTextSize(next);
}

/** [UI-22] Settings → General's synced settings: the week start, the Workdays ([DATA-62], ADR 210), the time format ([UI-98]), the home time zone ([DATA-42]). */
function addGeneralCommands(add: Add): void {
  add({
    id: 'settings.setWeekStart',
    title: 'Set week start',
    palette: false,
    run: (ctx, { day }) => undoable(ctx, 'Week start', (tx) => setWeekStart(tx, ctx.core, { day })),
  });
  add({
    // [DATA-62] [UI-22] ADR 210: Settings → General's day buttons; one day's row, so the undo step names it
    id: 'settings.setWorkday',
    title: 'Set workday',
    palette: false,
    run: (ctx, { day, workday }) =>
      undoable(ctx, workday ? 'Workday added' : 'Workday removed', (tx) => setWorkday(tx, ctx.core, { day, workday })),
  });
  add({
    id: 'settings.setTimeFormat',
    title: 'Set time format',
    palette: false,
    run: (ctx, { format }) => undoable(ctx, 'Time format', (tx) => setTimeFormat(tx, ctx.core, { format })),
  });
  add({
    id: 'settings.setHomeTimeZone',
    title: 'Set home time zone…',
    screen: 'stays', // as `stays()` sets, written here so the arguments' type reaches `run` (ADR 138)
    // [DATA-42] ADR 128 decision 6: from the palette or Settings → General's button, the zones' picker; with a zone, the
    // synced setting, one undo step.
    run: async (ctx, args) =>
      args === undefined
        ? ui(ctx).openPicker('home-zone')
        : undoable(ctx, 'Home time zone', (tx) => setHomeTimeZone(tx, ctx.core, { zone: args.zone })),
  });
}
