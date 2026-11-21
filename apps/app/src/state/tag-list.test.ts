import { describe, expect, it } from 'vitest';
import { showsTags, type TagsShownState } from './tag-list';

const closed: TagsShownState = {
  entry: null,
  editingId: null,
  picker: null,
  screen: 'list',
  settings: { section: 'tags' },
};

describe('what shows the tag list (R-11)', () => {
  it('[CMD-43] [CMD-34] [CMD-35] [UI-65] the entry row, the row editor, the tag pickers and Settings → Tags each do', () => {
    expect(showsTags({ ...closed, entry: { parent: null } })).toBe(true);
    expect(showsTags({ ...closed, editingId: 'a' })).toBe(true);
    expect(showsTags({ ...closed, picker: { kind: 'tags' } })).toBe(true);
    expect(showsTags({ ...closed, picker: { kind: 'show-tag' } })).toBe(true);
    expect(showsTags({ ...closed, screen: 'settings' })).toBe(true);
  });

  it('[UI-65] nothing else does: the list alone, another picker, another Settings section', () => {
    expect(showsTags(closed)).toBe(false);
    expect(showsTags({ ...closed, picker: { kind: 'palette' } })).toBe(false);
    expect(showsTags({ ...closed, screen: 'settings', settings: { section: 'views' } })).toBe(false);
    expect(showsTags({ ...closed, screen: 'help' })).toBe(false);
  });
});
