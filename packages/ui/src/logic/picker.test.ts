import { describe, expect, it } from 'vitest';
import { pickerGroups, pickerList, type PickerItem } from './picker';

const items: PickerItem[] = [
  { value: 'a', label: 'Anytime', group: 'Views' },
  { value: 'b', label: 'Book dentist', group: 'Tasks', searchOnly: true },
  { value: 'c', label: 'Complete', hint: '⌘⏎', group: 'Commands' },
  { value: 'd', label: 'Delete', hint: '⌫', group: 'Commands' },
];

describe('what a combobox lists (R-26)', () => {
  it('[CMD-31] with nothing typed, everything but the search-only items, in order', () => {
    expect(pickerList(items, '', { limit: 50 }).map((i) => i.value)).toEqual(['a', 'c', 'd']);
  });

  it('[CMD-13] typed text narrows by label or hint, ignoring case, and reaches search-only items', () => {
    expect(pickerList(items, 'BOOK', { limit: 50 }).map((i) => i.value)).toEqual(['b']);
    expect(pickerList(items, '⌫', { limit: 50 }).map((i) => i.value)).toEqual(['d']);
  });

  it('[CMD-31] each group keeps at most `limit` items, so one can’t crowd out another', () => {
    expect(pickerList(items, '', { limit: 1 }).map((i) => i.value)).toEqual(['a', 'c']);
  });

  it('[CMD-13] items worked out from the query come first; a search replaces the narrowing', () => {
    const extra = (q: string): PickerItem[] => (q ? [{ value: `x:${q}`, label: q }] : []);
    expect(pickerList(items, 'del', { limit: 50, extra }).map((i) => i.value)).toEqual(['x:del', 'd']);
    const search = (q: string): PickerItem[] => [{ value: q, label: q }, { value: 'z', label: 'z' }];
    expect(pickerList(items, 'q', { limit: 1, search }).map((i) => i.value)).toEqual(['q']);
  });

  it('[CMD-13] groups the list where each group first appears', () => {
    const list = [items[2]!, items[0]!, items[3]!];
    expect(pickerGroups(list)).toEqual([{ name: 'Commands', items: [items[2], items[3]] }, { name: 'Views', items: [items[0]] }]);
  });
});
