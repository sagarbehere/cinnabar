import { describe, expect, it } from 'vitest';
import { itemKey, pickerGroups, pickerList, timeBoxPick, timeBoxZone, waitsForBox, withTimeBox, type PickerItem } from './picker';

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
    const search = (q: string): PickerItem<string>[] => [{ pick: q, label: q }, { pick: 'z', label: 'z' }];
    expect(pickerList(items, 'q', { limit: 1, search }).map(pickOf)).toEqual(['q']);
  });

  it('[CMD-13] groups the list where each group first appears', () => {
    const list = [items[2]!, items[0]!, items[3]!];
    expect(pickerGroups(list)).toEqual([{ name: 'Commands', items: [items[2], items[3]] }, { name: 'Views', items: [items[0]] }]);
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

describe('the date picker’s time box (ADR 200 decision 10)', () => {
  const fri = { kind: 'date', date: '2026-10-02' } as const;
  it('[CMD-57] a date picked takes the box’s time only when the box changed, and only where the line typed no time of its own', () => {
    expect(withTimeBox(fri, { reads: true })).toEqual(fri); // Q-N: unchanged, nothing sent
    expect(withTimeBox(fri, { reads: true, time: '09:00' })).toEqual({ ...fri, time: '09:00' });
    expect(withTimeBox(fri, { reads: true, time: null })).toEqual({ ...fri, time: null }); // emptied: cleared
    expect(withTimeBox({ ...fri, time: '17:00' }, { reads: true, time: '09:00' })).toEqual({ ...fri, time: '17:00' }); // `fri 5pm` keeps its own
    expect(withTimeBox({ kind: 'clear' }, { reads: true, time: '09:00' })).toEqual({ kind: 'clear' });
  });
  it('[CMD-57] Enter in the box takes what the line typed, with the box’s time when it changed; nothing typed, the time alone (review F1 of 96571b5)', () => {
    const fri5 = { ...fri, time: '17:00' };
    expect(timeBoxPick(fri, { reads: true, time: '09:00' })).toEqual({ ...fri, time: '09:00' });
    expect(timeBoxPick(fri, { reads: true })).toEqual(fri);
    expect(timeBoxPick(fri5, { reads: true })).toEqual(fri5); // `fri 5pm` in the line, the box untouched: 17:00 kept
    expect(timeBoxPick(fri5, { reads: true, time: '09:00' })).toEqual({ ...fri, time: '09:00' }); // the box changed: Enter there sets its time
    expect(timeBoxPick(fri5, { reads: true, time: null })).toEqual({ ...fri, time: null }); // No time
    expect(timeBoxPick({ kind: 'time', time: '17:00' }, { reads: true })).toEqual({ kind: 'time', time: '17:00' }); // `5pm` in the line
    expect(timeBoxPick({ kind: 'time', time: '17:00' }, { reads: true, time: '09:00' })).toEqual({ kind: 'time', time: '09:00' });
    expect(timeBoxPick({ kind: 'clear' }, { reads: true, time: '09:00' })).toEqual({ kind: 'clear' }); // `clear` typed: cleared, the group with it
    expect(timeBoxPick(null, { reads: true, time: '09:00' })).toEqual({ kind: 'time', time: '09:00' });
    expect(timeBoxPick(null, { reads: true, time: null })).toEqual({ kind: 'time', time: null }); // No time
    expect(timeBoxPick(null, { reads: true })).toBeNull();
    expect(timeBoxPick(fri, { reads: false })).toBeNull();
  });
  it('[CMD-57] a date pick waits while the box isn’t a time; one with its own time, a time alone or a clear doesn’t (review F2 of 96571b5)', () => {
    expect(waitsForBox(fri, { reads: false })).toBe(true);
    expect(waitsForBox(fri, { reads: true })).toBe(false);
    expect(waitsForBox({ ...fri, time: '17:00' }, { reads: false })).toBe(false);
    expect(waitsForBox({ kind: 'time', time: '17:00' }, { reads: false })).toBe(false);
    expect(waitsForBox({ kind: 'clear' }, { reads: false })).toBe(false);
  });
  it('[CMD-57] D110: the box names the zone its time was set in only while it reads as it opened (review F2 of 99a015a)', () => {
    expect(timeBoxZone({ reads: true }, 'Asia/Kolkata')).toBe('Asia/Kolkata');
    expect(timeBoxZone({ reads: true, time: '09:00' }, 'Asia/Kolkata')).toBeNull(); // typed: set in this device's zone
    expect(timeBoxZone({ reads: true, time: null }, 'Asia/Kolkata')).toBeNull();
    expect(timeBoxZone({ reads: false }, 'Asia/Kolkata')).toBeNull();
    expect(timeBoxZone({ reads: true }, undefined)).toBeNull();
  });
});
