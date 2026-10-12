import { describe, expect, it } from 'vitest';
import { closeInnermost, type EscState } from './escape';

const open = (): EscState => ({ screen: 'list', ask: { tasks: 1 }, picker: { kind: 'tags' }, editingId: 'a', entry: { parent: null }, detailOpen: true, helpPane: 'syntax', selection: ['a'] });

describe('what Esc closes ([CMD-28])', () => {
  it('[CMD-28] the innermost thing first, one per Esc: the question, a picker, the row editor, the entry row, the pane, Help’s pane, then the selection', () => {
    const s = open();
    const closed: string[] = [];
    const snapshot = () => JSON.stringify(s);
    for (let i = 0; i < 7; i++) {
      const before = snapshot();
      closeInnermost(s, () => closed.push('screen'));
      expect(snapshot()).not.toBe(before);
    }
    expect(s).toEqual({ screen: 'list', ask: null, picker: null, editingId: null, entry: null, detailOpen: false, helpPane: null, selection: [] });
    expect(closed).toEqual([]);
  });

  it('[CMD-28] [CMD-32] a screen other than the list, before anything inside the list', () => {
    const s = { ...open(), screen: 'settings' };
    const closed: string[] = [];
    closeInnermost(s, () => closed.push('screen'));
    expect(closed).toEqual(['screen']);
    expect(s.entry).not.toBeNull();
  });

  it('[CMD-28] the entry row before the pane behind it', () => {
    const s: EscState = { ...open(), ask: null, picker: null, editingId: null };
    closeInnermost(s, () => undefined);
    expect([s.entry, s.detailOpen]).toEqual([null, true]);
  });
});
