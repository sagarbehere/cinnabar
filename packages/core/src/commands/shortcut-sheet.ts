// [UI-60] Help → Keyboard shortcuts: every key, grouped, built from the command registry and the keys
// each scope declares (`keymaps.ts`, ADR 102 decision 6, P4), so it can't go stale.
import {
  CALENDAR_KEYS,
  TIME_BOX_KEYS,
  CHIP_KEYS,
  COMPLETION_KEYS,
  VALUE_BOX_KEYS,
  DEVICE_NAME_KEYS,
  DRAG_KEYS,
  ENTRY_ROW_KEYS,
  FIELD_TINT_KEYS,
  KEEP_TEXT_KEYS,
  PICKER_KEYS,
  QUESTION_KEYS,
  QUICK_FILTER_KEYS,
  ROW_EDITOR_KEYS,
  SYNC_DIALOG_KEYS,
  DIAGNOSTICS_KEYS,
  SYNC_SETTINGS_KEYS,
  VIEW_SETTINGS_KEYS,
  ADD_DEVICE_KEYS,
  TEXT_BOX_KEYS,
  TEXT_SIZE_KEYS,
  REPEAT_BUILDER_KEYS,
  TO_FIELDS_KEYS,
  VIEW_EDITOR_KEYS,
  type Keymap,
} from './keymaps';
import type { LoadedProperties } from '../property-for-p';
import { commandTitle, formatKeys, hasWhatItNeeds, type AnyCommand, type CommandRegistry } from './registry';
import type { KeyPlatform } from '../device';

interface ShortcutRow {
  label: string;
  /** Each way to press it, formatted for the platform. */
  keys: string[];
}
export interface ShortcutGroup {
  heading: string;
  rows: ShortcutRow[];
}

/** What a group lists: a command by id, a declared keymap, or one of the rows built from several commands. */
type Place = string | Keymap;
/** The task commands no group above names, then the drag ("Changing tasks"). */
const REST_OF_TASKS = 'task.*';
/** ⌘1 … ⌘9 as one row. */
const JUMPS = 'view.jump';
/** [UI-74] The Settings lists move with the selection commands' keys. */
const SETTINGS_LISTS = 'settings.lists';

/** [UI-60] The sheet's groups, in order (P4: every scope). */
export const SHEET_GROUPS: readonly (readonly [heading: string, places: readonly Place[]])[] = [
  ['Anywhere', ['palette.open', 'settings.open', 'edit.undo', 'edit.redo', 'help.shortcuts', JUMPS]],
  ['Views', ['view.quickFilter', 'view.editFilter', QUICK_FILTER_KEYS]],
  [
    'Moving around',
    [
      'selection.down',
      'selection.up',
      'selection.extendDown',
      'selection.extendUp',
      'selection.all',
      'tree.expand',
      'tree.collapse',
      'view.expandAll',
      'view.collapseAll',
      'view.unfoldGroup',
      'view.foldGroup',
      'selection.nextGroup',
      'selection.previousGroup',
      'detail.open',
      'detail.close',
      SETTINGS_LISTS,
      VIEW_SETTINGS_KEYS, // [UI-58] ADR 218 decision 4
    ],
  ],
  ['Creating', ['task.new', 'task.newBelow', 'task.newSubtask', ENTRY_ROW_KEYS, COMPLETION_KEYS, KEEP_TEXT_KEYS]],
  ['Changing tasks', [REST_OF_TASKS, DRAG_KEYS]],
  ['Editing a task in its row', [ROW_EDITOR_KEYS, TO_FIELDS_KEYS, FIELD_TINT_KEYS]],
  ['In the view editor', [VIEW_EDITOR_KEYS, VALUE_BOX_KEYS]],
  ['In a date picker', [CALENDAR_KEYS, TIME_BOX_KEYS]],
  ['Choosing chips', [CHIP_KEYS]],
  ['In a list to pick from (pickers, the palette)', [PICKER_KEYS]],
  ['In a question', [QUESTION_KEYS]],
  ['Setting up sync', [SYNC_DIALOG_KEYS, SYNC_SETTINGS_KEYS, ADD_DEVICE_KEYS]], // [UI-23] [UI-77] [UI-80]
  ['In a text box (a title, a property, a name)', [TEXT_BOX_KEYS, DEVICE_NAME_KEYS]],
  ['In the text size panel', [TEXT_SIZE_KEYS]], // [UI-94]
  ['In the repeat builder', [REPEAT_BUILDER_KEYS]], // [UI-102]
  ['In Help → Diagnostics (the iPhone and the iPad)', [DIAGNOSTICS_KEYS]], // [UI-116]
  ['In the Trash', ['trash.restore', 'trash.purge']], // [CMD-32]
];

export function shortcutSheet(
  registry: CommandRegistry,
  platform: KeyPlatform,
  loaded: LoadedProperties,
): ShortcutGroup[] {
  const withKeys = registry.all().filter((c) => c.keys?.length && hasWhatItNeeds(c, loaded)); // ADR 108: `P` only with its property
  const title = (c: AnyCommand) => commandTitle(c, loaded);
  const show = (keys: readonly string[]) => keys.map((k) => formatKeys(k, platform));
  const keysOf = (c: AnyCommand | undefined) => show(c?.keys?.map((k) => k.keys) ?? []);
  const named = new Set(SHEET_GROUPS.flatMap(([, places]) => places.filter((p): p is string => typeof p === 'string')));
  const placed = (c: AnyCommand) => named.has(c.id) || c.id.startsWith(`${JUMPS}.`);
  const rest = withKeys.filter((c) => !placed(c));

  const rowsOf = (place: Place): ShortcutRow[] => {
    if (typeof place !== 'string') return Object.values(place).map((k) => ({ label: k.title, keys: show(k.keys) }));
    if (place === REST_OF_TASKS)
      return rest.filter((c) => c.id.startsWith('task.')).map((c) => ({ label: title(c), keys: keysOf(c) }));
    if (place === SETTINGS_LISTS) {
      const keys = [...keysOf(registry.get('selection.down')), ...keysOf(registry.get('selection.up'))];
      return keys.length ? [{ label: 'In Settings → Views, Tags and Properties: next · previous', keys }] : [];
    }
    if (place === JUMPS) {
      const jumps = withKeys.filter((c) => c.id.startsWith(`${JUMPS}.`));
      const first = jumps[0]?.keys?.[0];
      const last = jumps.at(-1)?.keys?.[0];
      return first && last
        ? [
            {
              label: `Jump to pinned view 1–${jumps.length}`,
              keys: [`${formatKeys(first.keys, platform)} … ${formatKeys(last.keys, platform)}`],
            },
          ]
        : [];
    }
    const c = withKeys.find((x) => x.id === place);
    return c ? [{ label: title(c), keys: keysOf(c) }] : [];
  };
  const groups = SHEET_GROUPS.map(([heading, places]) => ({ heading, rows: mergeByLabel(places.flatMap(rowsOf)) }));
  // Anything not placed above, so no key is ever left out.
  const other = rest.filter((c) => !c.id.startsWith('task.'));
  if (other.length) groups.push({ heading: 'Other', rows: other.map((c) => ({ label: title(c), keys: keysOf(c) })) });
  return groups.filter((g) => g.rows.length);
}

/** Keys with the same words share a row ("Next · previous field": → and ←), in the order first met. */
function mergeByLabel(rows: ShortcutRow[]): ShortcutRow[] {
  const byLabel = new Map<string, ShortcutRow>();
  for (const r of rows) {
    const seen = byLabel.get(r.label);
    if (seen) seen.keys.push(...r.keys.filter((k) => !seen.keys.includes(k)));
    else byLabel.set(r.label, { label: r.label, keys: [...r.keys] });
  }
  return [...byLabel.values()];
}
