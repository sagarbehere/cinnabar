import { describe, expect, it } from 'vitest';
import { itemKey, openingItem, pickerGroups, pickerList, pickerSheet, type PickerItem } from './picker';

const items: PickerItem<string>[] = [
  { pick: 'a', label: 'Anytime', group: 'Views' },
  { pick: 'b', label: 'Book dentist', group: 'Tasks', searchOnly: true },
  { pick: 'c', label: 'Complete', hint: '⌘⏎', group: 'Commands' },
  { pick: 'd', label: 'Delete', hint: '⌫', group: 'Commands' },
];

const pickOf = (i: PickerItem<string>) => ('pick' in i ? i.pick : null);

describe('what a combobox lists (R-26)', () => {
  it('[CMD-31] with nothing typed, everything but the search-only items, in order', () => {
    expect(pickerList(items, '', { limit: 50 }).map(pickOf)).toEqual(['a', 'c', 'd']);
  });

  it('[CMD-13] typed text narrows by label or hint, ignoring case, and reaches search-only items', () => {
    expect(pickerList(items, 'BOOK', { limit: 50 }).map(pickOf)).toEqual(['b']);
    expect(pickerList(items, '⌫', { limit: 50 }).map(pickOf)).toEqual(['d']);
  });

  it('[CMD-31] each group keeps at most `limit` items, so one can’t crowd out another', () => {
    expect(pickerList(items, '', { limit: 1 }).map(pickOf)).toEqual(['a', 'c']);
  });

  it('[CMD-13] items worked out from the query come first; a search replaces the narrowing', () => {
    const extra = (q: string): PickerItem<string>[] => (q ? [{ pick: `x:${q}`, label: q }] : []);
    expect(pickerList(items, 'del', { limit: 50, extra }).map(pickOf)).toEqual(['x:del', 'd']);
    const search = (q: string): PickerItem<string>[] => [
      { pick: q, label: q },
      { pick: 'z', label: 'z' },
    ];
    expect(pickerList(items, 'q', { limit: 1, search }).map(pickOf)).toEqual(['q']);
  });

  it('[CMD-13] groups the list where each group first appears', () => {
    const list = [items[2]!, items[0]!, items[3]!];
    expect(pickerGroups(list)).toEqual([
      { name: 'Commands', items: [items[2], items[3]] },
      { name: 'Views', items: [items[0]] },
    ]);
  });
});

describe('a picker item’s pick (R-161)', () => {
  it('an item hands back the value it was made with; its key in the list comes from it and is never read back', () => {
    const date: PickerItem = { pick: { kind: 'date', date: '2026-09-28' }, label: 'Tomorrow' };
    const note: PickerItem = { note: true, label: 'Not a date' };
    expect(itemKey(date)).not.toBe(itemKey({ pick: { kind: 'date', date: '2026-09-29' }, label: 'Tomorrow' })); // two picks, two keys
    expect(itemKey(note)).not.toBe(itemKey(date));
    expect(pickerList([date, note], '', { limit: 50 })).toEqual([date, note]);
  });
});

describe('[CMD-13] the item a list starts on', () => {
  const options: PickerItem<string>[] = [
    { pick: 'none', label: 'None' },
    { pick: 'priority', label: 'Priority', checked: true },
    { pick: 'stage', label: 'Stage' },
  ];
  it('[CMD-13] a single-pick list opens on its current value, so Enter keeps it', () => {
    expect(openingItem(options, '', false)).toBe(itemKey(options[1]!));
  });
  it('[CMD-13] once something is typed, a multi-pick list, or none ticked: the top match (none named here)', () => {
    expect(openingItem(options, 'st', false)).toBeUndefined();
    expect(openingItem(options, '', true)).toBeUndefined();
    expect(openingItem([options[0]!, options[2]!], '', false)).toBeUndefined();
  });
});

describe('a picker’s sheet by the arrangement, the pointer and the on-screen keyboard (ADR 261)', () => {
  const sheet = (phone: boolean, finger: boolean, keyboardUp: boolean, date: boolean) =>
    pickerSheet({ phone, finger, keyboardUp, date });
  const today = { fieldFocusedOnOpen: true, calendarShown: true, calendarKey: false, boxFocusedOnHold: true };

  it('[UI-121] [UI-47] the phone’s date picker under a finger opens with the sheet focused and its calendar shown; a held pick leaves the box unfocused', () => {
    expect(sheet(true, true, false, true)).toEqual({
      fieldFocusedOnOpen: false,
      calendarShown: true,
      calendarKey: false,
      boxFocusedOnHold: false,
    });
  });

  it('[UI-121] [UI-47] while the keyboard is up, the phone’s date picker sets its calendar aside and shows the icon that brings it back', () => {
    expect(sheet(true, true, true, true)).toEqual({
      fieldFocusedOnOpen: false,
      calendarShown: false,
      calendarKey: true,
      boxFocusedOnHold: false,
    });
  });

  it('[UI-121] [UI-88] the phone’s arrangement with a mouse (a narrow window) keeps the field focused on opening and the box focused on a held pick', () => {
    expect(sheet(true, false, false, true)).toEqual(today);
    // the keyboard's measure decides the calendar alone, wherever it reads one (a zoomed page, an iPad's narrow window)
    expect(sheet(true, false, true, true)).toEqual({ ...today, calendarShown: false, calendarKey: true });
  });

  it('[UI-121] [UI-88] every other picker on the phone opens with its field focused, with nothing under its list', () => {
    for (const keyboardUp of [false, true])
      expect(sheet(true, true, keyboardUp, false)).toEqual({ ...today, calendarShown: false });
  });

  it('[UI-121] [UI-47] the desktop’s arrangement, the iPad’s included, is unchanged: the field focused, the calendar shown, keyboard or not', () => {
    for (const finger of [false, true])
      for (const keyboardUp of [false, true]) {
        expect(sheet(false, finger, keyboardUp, true)).toEqual(today);
        expect(sheet(false, finger, keyboardUp, false)).toEqual({ ...today, calendarShown: false });
      }
  });
});
