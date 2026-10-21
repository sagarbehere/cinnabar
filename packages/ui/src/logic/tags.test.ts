import { describe, expect, it } from 'vitest';
import { tagPickerItems } from './tags';

const TAGS = ['calls', 'deep-work', 'homework', 'network', 'work', 'workshop'];
const labels = (q: string, tags = TAGS) => tagPickerItems(q, tags, new Set()).map((i) => i.label);

describe('the tag picker', () => {
  it('[CMD-34] lists existing tags first, best match first, and "Create" last', () => {
    expect(labels('wor')).toEqual(['#work', '#workshop', '#deep-work', '#homework', '#network', 'Create #wor']);
    // A prefix of an existing tag: Enter (the first item) completes it instead of creating a near-duplicate.
    expect(labels('wor')[0]).toBe('#work');
    expect(labels('#Work')).toEqual(['#work', '#workshop', '#deep-work', '#homework', '#network']);
    expect(labels('zzz')).toEqual(['Create #zzz']);
    expect(labels('')).toEqual(TAGS.map((t) => `#${t}`));
  });

  it('[CMD-34] several words become one item that adds each, completed to existing tags', () => {
    const [add, ...rest] = tagPickerItems('wor, call #new', TAGS, new Set());
    expect(rest).toEqual([]);
    expect(add).toEqual({ pick: { kind: 'add-tags', tags: ['work', 'calls', 'new'] }, label: 'Add #work #calls #new' });
    expect(labels('work work')).toEqual(['Add #work']);
  });

  it('[CMD-34] a word that breaks [DATA-38] says why, and can’t be picked', () => {
    expect(tagPickerItems('a&b', TAGS, new Set())).toEqual([{ note: true, label: 'A tag can’t contain “&”' }]);
    expect(tagPickerItems('work a(b', TAGS, new Set())).toEqual([{ note: true, label: 'A tag can’t contain “(”' }]);
  });

  it('[CMD-34] picked tags are checked', () => {
    const [deep] = tagPickerItems('deep', TAGS, new Set(['deep-work']));
    expect(deep).toEqual({ pick: { kind: 'tag', tag: 'deep-work' }, label: '#deep-work', checked: true });
  });
});
