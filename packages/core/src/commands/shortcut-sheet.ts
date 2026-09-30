// [UI-60] Help → Keyboard shortcuts: every key, grouped, built from the command registry (and the
// entry row's keys, which aren't commands), so it can't go stale.
import { formatKeys, type CommandRegistry } from './registry';

export interface ShortcutRow {
  label: string;
  /** Each way to press it, formatted for the platform. */
  keys: string[];
}
export interface ShortcutGroup {
  heading: string;
  rows: ShortcutRow[];
}

const GROUPS: [heading: string, ids: string[]][] = [
  ['Anywhere', ['palette.open', 'settings.open', 'edit.undo', 'edit.redo', 'help.shortcuts', 'view.jump']],
  ['Views', ['view.quickFilter', 'view.editFilter']],
  ['Moving around', ['selection.down', 'selection.up', 'selection.extendDown', 'selection.extendUp', 'selection.all', 'tree.expand', 'tree.collapse', 'detail.open', 'detail.close']],
  ['Creating', ['task.new', 'task.newBelow', 'task.newSubtask', 'entry']],
];
/** Placed after "Changing tasks". */
const LAST_GROUPS: [heading: string, ids: string[]][] = [['In the Trash', ['trash.restore', 'trash.purge']]]; // [CMD-32]

/** [CMD-27] The entry row's keys: not commands, so listed here. */
const ENTRY_ROWS: [label: string, keys: string[]][] = [
  ['In the entry row: add the task and finish', ['Enter']],
  ['In the entry row: add it and start another', ['Shift+Enter']],
  ['In the entry row: make it a subtask · move it out', ['Tab', 'Shift+Tab']],
  ['In the entry row: choose a field · a tag', ['/', '#']], // quick entry, [CMD-43]
  ['In the entry row: keep what was just recognised as text', ['Backspace']], // [CMD-41]
  ['In the entry row: stop', ['Escape']],
];

export function shortcutSheet(registry: CommandRegistry, platform: 'mac' | 'other'): ShortcutGroup[] {
  const withKeys = registry.all().filter((c) => c.keys?.length);
  const row = (c: (typeof withKeys)[number]): ShortcutRow => ({ label: c.title, keys: c.keys!.map((k) => formatKeys(k.keys, platform)) });
  const used = new Set<string>();
  const place = ([heading, ids]: [string, string[]]): ShortcutGroup => ({
    heading,
    rows: ids.flatMap((id): ShortcutRow[] => {
      if (id === 'entry') return ENTRY_ROWS.map(([label, keys]) => ({ label, keys: keys.map((k) => formatKeys(k, platform)) }));
      if (id === 'view.jump') {
        const jumps = withKeys.filter((c) => c.id.startsWith('view.jump.'));
        jumps.forEach((c) => used.add(c.id));
        const first = jumps[0]?.keys?.[0];
        const last = jumps.at(-1)?.keys?.[0];
        return first && last ? [{ label: `Jump to pinned view 1–${jumps.length}`, keys: [`${formatKeys(first.keys, platform)} … ${formatKeys(last.keys, platform)}`] }] : [];
      }
      const c = withKeys.find((x) => x.id === id);
      if (!c) return [];
      used.add(id);
      return [row(c)];
    }),
  });
  const groups = GROUPS.map(place);
  const last = LAST_GROUPS.map(place);
  // Everything else: changing tasks, and anything not placed above (so no key is ever left out).
  const rest = withKeys.filter((c) => !used.has(c.id));
  groups.push({ heading: 'Changing tasks', rows: rest.filter((c) => c.id.startsWith('task.')).map(row) }, ...last);
  const other = rest.filter((c) => !c.id.startsWith('task.'));
  if (other.length) groups.push({ heading: 'Other', rows: other.map(row) });
  return groups.filter((g) => g.rows.length);
}
