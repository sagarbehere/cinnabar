// What a picker lists (PickerDialog): one item shape for every list built in ui logic and the store (R-07).
import type { BareCommandId, DatePick, GroupBy } from '@cinnabar/core';
import { foldCase, type PropId } from '@cinnabar/filter';
import type { IconName } from './icons';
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
  | DatePick // [UI-47] a date; [CMD-21] [CMD-57] a time alone or *No time*; a clear (what the time box acts on: core's, R-452)
  | { kind: 'tag'; tag: string } // [CMD-25] toggles one tag
  | { kind: 'add-tags'; tags: readonly string[] } // [CMD-34] several typed at once
  | { kind: 'theme'; theme: ThemePreference } // [CMD-49]
  | { kind: 'zone'; zone: string } // [DATA-42] the home time zone
  | { kind: 'grouping'; group_by: GroupBy } // [UI-04] ADR 212's amendment, point 11: *Group this view by*
  | { kind: 'property'; id: PropId }
  | { kind: 'icon'; icon: IconName } // [VIEW-01] ADR 228: a view's icon
  | { kind: 'repeat'; phrase: string } // [UI-102] a repeat phrase, read for each task when it is set ([CMD-58])
  | { kind: 'keep-repeat' } // [UI-102] the current repeat: closes the picker, writing nothing
  | { kind: 'custom-repeat'; phrase: string }; // [UI-102] *Custom…*: the builder, on what was typed

interface ItemLook {
  label: string;
  /** Right-aligned hint, e.g. a shortcut or a date. */
  hint?: string;
  group?: string;
  /** [VIEW-01] ADR 228: an icon drawn before the label (a view's icon picker), at the size the sidebar draws a view's. */
  icon?: IconName;
  /** [CMD-31] Shown only once something is typed that it matches (the palette's views and tasks). */
  searchOnly?: boolean;
}
/** An item that picks `pick`. */
interface PickerChoice<V> extends ItemLook {
  pick: V;
  /** Shown checked: the values a multi-pick list holds (tags), or a single-pick list's current one ([CMD-13]: highlighted as it opens). */
  checked?: boolean;
}
/** Shown but can't be picked (e.g. why the typed text can't be a tag, [CMD-34]). */
interface PickerNote extends ItemLook {
  note: true;
}
export type PickerItem<V = PickValue> = PickerChoice<V> | PickerNote;

/** An item's identity in the list (the combobox's value for it): from what it picks, never read back as a value. */
export const itemKey = (item: PickerItem<unknown>): string =>
  'pick' in item ? `pick:${JSON.stringify(item.pick)}` : `note:${item.label}`;

export interface PickerListOptions<V> {
  /** Items computed from the query (e.g. a parsed date), shown first. */
  extra?: ((query: string) => PickerItem<V>[]) | undefined;
  /** The whole list for a query, in order, instead of `items` narrowed by it ([CMD-34]: the tag picker ranks its own). */
  search?: ((query: string) => PickerItem<V>[]) | undefined;
  /** Maximum items shown in each group ([CMD-31]: one group can't crowd out another). */
  limit: number;
}

/** [CMD-13] What a combobox shows for a query, in order: the label or hint contains it; `searchOnly` items only once typed. */
export function pickerList<V>(
  items: readonly PickerItem<V>[],
  query: string,
  o: PickerListOptions<V>,
): PickerItem<V>[] {
  if (o.search) return o.search(query).slice(0, o.limit);
  const q = foldCase(query.trim());
  const matches = q
    ? items.filter((i) => foldCase(i.label).includes(q) || foldCase(i.hint ?? '').includes(q))
    : items.filter((i) => !i.searchOnly);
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

/**
 * [CMD-13] The item a list highlights: as a single-pick list opens (nothing typed), its ticked item, so Enter keeps the
 * current value; else none here, and the combobox highlights the top match. Its key (`itemKey`).
 */
export function openingItem<V>(shown: readonly PickerItem<V>[], query: string, multi: boolean): string | undefined {
  if (multi || query !== '') return undefined;
  const ticked = shown.find((i) => 'pick' in i && i.checked === true);
  return ticked ? itemKey(ticked) : undefined;
}

/** [UI-121] ADR 261: what a picker's sheet shows and focuses, by the arrangement, the pointer and the on-screen keyboard. */
export interface PickerSheet {
  /** Its field takes the focus as it opens ([UI-88]); else the sheet itself does. */
  fieldFocusedOnOpen: boolean;
  /** Its calendar is drawn under the list (a date picker's, [UI-47]). */
  calendarShown: boolean;
  /** The calendar icon at the end of the field's row, which closes the keyboard so the calendar is back. */
  calendarKey: boolean;
  /** A pick held for the time box ([CMD-57]) moves the focus into the box, raising a phone's keyboard. */
  boxFocusedOnHold: boolean;
}

/**
 * [UI-121] ADR 261: on the phone under a finger (decision 7), a date picker opens with its sheet focused, so the on-screen
 * keyboard stays down, and a pick held for its time box shows the box's problem without focusing it (decision 8); in the
 * phone's arrangement, while the keyboard is up, its calendar steps aside for the list and the icon that brings it back
 * (decisions 2, 3). Everything else as [UI-88] and [UI-47] say: the field focused, the calendar shown.
 */
export function pickerSheet(o: { phone: boolean; finger: boolean; keyboardUp: boolean; date: boolean }): PickerSheet {
  const touchDate = o.phone && o.finger && o.date;
  const aside = o.phone && o.date && o.keyboardUp;
  return {
    fieldFocusedOnOpen: !touchDate,
    calendarShown: o.date && !aside,
    calendarKey: aside,
    boxFocusedOnHold: !touchDate,
  };
}
