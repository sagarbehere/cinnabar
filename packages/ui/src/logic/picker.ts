// What a picker lists (PickerDialog): one item shape for every list built in ui logic and the store (R-07).
import type { BareCommandId, TimeBoxEdit } from '@cinnabar/core';
import type { PropId } from '@cinnabar/filter';
import type { ThemePreference } from './theme';

/**
 * R-161: what a picker's item picks, typed, so no pick is a string to split. Each picker lists its own kinds of these
 * (the app's `PickOf`), and the item hands back exactly the one it was made with.
 */
export type PickValue =
  | { kind: 'command'; id: BareCommandId } // [CMD-31] the palette
  | { kind: 'view'; id: string }
  | { kind: 'task'; id: string }
  | { kind: 'top' } // [CMD-11] Move to…: no parent
  | { kind: 'group'; id: string | null } // Pin as view: a sidebar group, or none
  | { kind: 'new-group'; name: string }
  | { kind: 'option'; id: string } // a select's option
  | { kind: 'set'; text: string } // [PROP-20] [PROP-21] a value typed for a property, read by its type when picked
  | { kind: 'clear' }
  | { kind: 'date'; date: string; time?: string | null } // [UI-47]; [CMD-21] [CMD-57] a time (or none) only when typed or changed in the box (Q-N)
  | { kind: 'time'; time: string | null } // [CMD-21] [DATA-47] a time typed alone, or [CMD-57] *No time*: each task keeps its own date
  | { kind: 'tag'; tag: string } // [CMD-25] toggles one tag
  | { kind: 'add-tags'; tags: readonly string[] } // [CMD-34] several typed at once
  | { kind: 'theme'; theme: ThemePreference } // [CMD-49]
  | { kind: 'property'; id: PropId }
  | { kind: 'repeat'; phrase: string } // [UI-102] a repeat phrase, read for each task when it is set ([CMD-58])
  | { kind: 'keep-repeat' } // [UI-102] the current repeat: closes the picker, writing nothing
  | { kind: 'custom-repeat'; phrase: string }; // [UI-102] *Custom…*: the builder, on what was typed

interface ItemLook {
  label: string;
  /** Right-aligned hint, e.g. a shortcut or a date. */
  hint?: string;
  group?: string;
  /** [CMD-31] Shown only once something is typed that it matches (the palette's views and tasks). */
  searchOnly?: boolean;
}
/** An item that picks `pick`. */
interface PickerChoice<V> extends ItemLook {
  pick: V;
  /** Shown checked (for multi-pick lists such as tags). */
  checked?: boolean;
}
/** Shown but can't be picked (e.g. why the typed text can't be a tag, [CMD-34]). */
interface PickerNote extends ItemLook {
  note: true;
}
export type PickerItem<V = PickValue> = PickerChoice<V> | PickerNote;

/** An item's identity in the list (the combobox's value for it): from what it picks, never read back as a value. */
export const itemKey = (item: PickerItem<unknown>): string => ('pick' in item ? `pick:${JSON.stringify(item.pick)}` : `note:${item.label}`);

export interface PickerListOptions<V> {
  /** Items computed from the query (e.g. a parsed date), shown first. */
  extra?: ((query: string) => PickerItem<V>[]) | undefined;
  /** The whole list for a query, in order, instead of `items` narrowed by it ([CMD-34]: the tag picker ranks its own). */
  search?: ((query: string) => PickerItem<V>[]) | undefined;
  /** Maximum items shown in each group ([CMD-31]: one group can't crowd out another). */
  limit: number;
}

const normalize = (s: string) => s.toLowerCase();

/** [CMD-13] What a combobox shows for a query, in order: the label or hint contains it; `searchOnly` items only once typed. */
export function pickerList<V>(items: readonly PickerItem<V>[], query: string, o: PickerListOptions<V>): PickerItem<V>[] {
  if (o.search) return o.search(query).slice(0, o.limit);
  const q = normalize(query.trim());
  const matches = q ? items.filter((i) => normalize(i.label).includes(q) || normalize(i.hint ?? '').includes(q)) : items.filter((i) => !i.searchOnly);
  const perGroup = new Map<string, number>();
  return [...(o.extra?.(query) ?? []), ...matches].filter((i) => {
    const n = (perGroup.get(i.group ?? '') ?? 0) + 1;
    perGroup.set(i.group ?? '', n);
    return n <= o.limit;
  });
}

/** The list in groups, each where its first item is. */
export function pickerGroups<V>(list: readonly PickerItem<V>[]): { name: string; items: PickerItem<V>[] }[] {
  const out: { name: string; items: PickerItem<V>[] }[] = [];
  for (const item of list) {
    const name = item.group ?? '';
    const g = out.find((x) => x.name === name);
    if (g) g.items.push(item);
    else out.push({ name, items: [item] });
  }
  return out;
}

/** [CMD-57] A date pick with the time box's time: only when the box changed, and only where the pick has no time of its own (`fri 5pm` keeps 17:00). */
export function withTimeBox(pick: PickValue, edit: TimeBoxEdit): PickValue {
  if (pick.kind !== 'date' || pick.time !== undefined || !edit.reads || edit.time === undefined) return pick;
  return { ...pick, time: edit.time };
}

/** [CMD-57] A date picked waits while the time box doesn't read, so what was typed there isn't dropped unsaid (a pick with its own time, or a clear, doesn't). */
export const waitsForBox = (pick: PickValue, edit: TimeBoxEdit): boolean => pick.kind === 'date' && pick.time === undefined && !edit.reads;

/**
 * [CMD-57] Enter in the time box, or *No time* (an edit of `time: null`), on what the line typed (its top pick, or none): a date
 * or a time alone with the box's time when it changed, else the line's own; a clear as typed; with nothing typed, the time alone
 * (each task keeps its own date, [DATA-47]). Null when there is nothing to send (the box doesn't read, or nothing typed or changed).
 */
export function timeBoxPick(line: PickValue | null, edit: TimeBoxEdit): PickValue | null {
  if (!edit.reads) return null;
  const time = edit.time;
  if (line?.kind === 'clear') return line;
  if (line?.kind === 'date') return time === undefined ? line : { kind: 'date', date: line.date, time };
  if (line?.kind === 'time') return time === undefined ? line : { kind: 'time', time };
  return time === undefined ? null : { kind: 'time', time };
}

/** [CMD-57] D110, review F2 of 99a015a: the zone the box names, only while it reads as it opened (a time typed is this device's). */
export const timeBoxZone = (edit: TimeBoxEdit, zone: string | undefined): string | null => (edit.reads && edit.time === undefined ? (zone ?? null) : null);
