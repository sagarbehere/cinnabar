import { describe, expect, it } from 'vitest';
import {
  extendRange,
  followRows,
  listCursor,
  moveCursor,
  reconcile,
  reconcileOrFirst,
  successor,
  tintedKeys,
} from './list-cursor';

const items = ['a', 'b', 'c', 'd'];

describe('[UI-74] moving through a list', () => {
  it('[UI-74] [UI-58] [UI-65] [PROP-19] ↑ ↓ move one item and stop at the ends', () => {
    expect(moveCursor(items, 'b', 1)).toBe('c');
    expect(moveCursor(items, 'b', -1)).toBe('a');
    expect(moveCursor(items, 'd', 1)).toBe('d');
    expect(moveCursor(items, 'a', -1)).toBe('a');
  });

  it('[UI-74] [UI-63] from nothing, ↓ goes to the first item and ↑ to the last; an empty list has none', () => {
    expect(moveCursor(items, null, 1)).toBe('a');
    expect(moveCursor(items, null, -1)).toBe('d');
    expect(moveCursor([], null, 1)).toBeNull();
  });

  it('[UI-74] from a stale id (an item no longer listed), as from nothing', () => {
    expect(moveCursor(items, 'gone', 1)).toBe('a');
    expect(moveCursor(items, 'gone', -1)).toBe('d');
  });

  it('[UI-74] ⇧↑ ⇧↓ extend from the anchor, either way; without an anchor, only the item moved to', () => {
    expect(extendRange(items, 'b', 'd')).toEqual(['b', 'c', 'd']);
    expect(extendRange(items, 'c', 'a')).toEqual(['a', 'b', 'c']);
    expect(extendRange(items, null, 'c')).toEqual(['c']);
    expect(extendRange(items, 'gone', 'c')).toEqual(['c']);
  });
});

describe('[UI-74] the selection after the selected item goes', () => {
  it('[UI-74] [UI-63] [UI-65] removed in the middle: the next item', () => {
    expect(reconcile(items, ['a', 'c', 'd'], 'b')).toBe('c');
  });

  it('[UI-74] [UI-58] [PROP-19] removed at the end: the previous item', () => {
    expect(reconcile(items, ['a', 'b', 'c'], 'd')).toBe('c');
  });

  it('[UI-74] the last item removed: nothing', () => {
    expect(reconcile(['a'], [], 'a')).toBeNull();
  });

  it('[UI-74] several removed at once (a synced change): the next one still there, else the previous', () => {
    expect(reconcile(items, ['a', 'd'], 'b')).toBe('d');
    expect(reconcile(items, ['a'], 'c')).toBe('a');
  });

  it('[UI-74] an item still listed stays selected, wherever it moved; a renamed one is selected by its new name', () => {
    expect(reconcile(items, ['d', 'c', 'b', 'a'], 'b')).toBe('b');
    expect(reconcile(items, ['a', 'bb', 'c', 'd'], 'bb')).toBe('bb');
  });

  it('[UI-74] [UI-63] nothing selected, or a stale id (never in the list): nothing, as the Trash opens', () => {
    expect(reconcile(items, items, null)).toBeNull();
    expect(reconcile(items, items, 'gone')).toBeNull();
  });

  it('[UI-74] [UI-58] [UI-65] [PROP-19] a Settings list: its first item when nothing or a stale id is selected; the same rule otherwise', () => {
    expect(reconcileOrFirst(items, items, null)).toBe('a');
    expect(reconcileOrFirst(items, items, 'gone')).toBe('a');
    expect(reconcileOrFirst(items, ['a', 'c', 'd'], 'b')).toBe('c');
    expect(reconcileOrFirst(['a'], [], 'a')).toBeNull();
  });

  it('[UI-74] successor: the next, else the previous, of the list as it was', () => {
    expect(successor(items, ['a', 'b'], 'c')).toBe('b');
    expect(successor(items, items.slice(), 'x')).toBeNull();
  });
});

describe('[UI-48] the selection follows rows that leave the list', () => {
  const before = ['a', 'b', 'c', 'd'];

  it('[UI-48] nothing changes when no selected task and not the cursor left', () => {
    expect(followRows(before, ['a', 'b', 'd'], ['a'], 'a')).toBeNull();
  });

  it('[UI-48] a selected task that left is unselected, the pane closes, and the next row is selected', () => {
    expect(followRows(before, ['a', 'c', 'd'], ['b'], 'b')).toEqual({
      selection: [],
      closeDetail: true,
      cursor: { to: 'c', select: true },
    });
  });

  it('[UI-48] the last row leaving selects the previous one; the whole list leaving selects nothing', () => {
    expect(followRows(before, ['a', 'b', 'c'], ['d'], 'd')).toEqual({
      selection: [],
      closeDetail: true,
      cursor: { to: 'c', select: true },
    });
    expect(followRows(before, [], ['d'], 'd')).toEqual({
      selection: [],
      closeDetail: true,
      cursor: { to: null, select: false },
    });
  });

  it('[UI-48] with other tasks still selected, the cursor moves but the selection stays theirs', () => {
    expect(followRows(before, ['a', 'c', 'd'], ['a', 'b'], 'b')).toEqual({
      selection: ['a'],
      closeDetail: true,
      cursor: { to: 'c', select: false },
    });
    expect(followRows(before, ['b', 'c', 'd'], ['a', 'c'], 'c')).toEqual({
      selection: ['c'],
      closeDetail: true,
      cursor: 'keep',
    });
  });

  it('[UI-48] [FILT-14] a task that moved to another date group keeps the cursor on its new row', () => {
    expect(followRows(['a@2026-09-28', 'b'], ['b', 'a@2026-09-30'], ['a'], 'a@2026-09-28')).toEqual({
      selection: ['a'],
      closeDetail: false,
      cursor: { to: 'a@2026-09-30', select: false },
    });
  });

  it('[UI-48] a task that wasn’t in the list (opened from the palette) is left alone', () => {
    expect(followRows(before, before, ['elsewhere'], null)).toBeNull();
  });
});

describe('[UI-74] a Settings list’s cursor', () => {
  const list = (initial: string[], selected: string | null = null) => {
    const s = { items: initial, selected, chosen: [] as (string | null)[] };
    const cursor = listCursor({
      items: () => s.items,
      selected: () => s.selected,
      choose: (id, followed) => {
        s.selected = id;
        s.chosen.push(followed ? `followed ${id}` : id);
      },
    });
    return { s, cursor };
  };

  it('[UI-74] [UI-58] [UI-65] [PROP-19] opens on its first item, keeps a listed one, and moves with ↑ ↓', async () => {
    const { s, cursor } = list(['a', 'b', 'c']);
    expect(await cursor.settle()).toBe(true);
    expect(s.selected).toBe('a');
    expect(await cursor.move(1)).toBe(true);
    expect(await cursor.move(1)).toBe(true);
    expect(await cursor.move(1)).toBe(false); // the end
    expect(s.chosen).toEqual(['a', 'b', 'c']);
    expect(await cursor.settle()).toBe(false);
  });

  it('[UI-74] [UI-58] after the selected item goes, the one that took its place, by the list it last settled on', async () => {
    const { s, cursor } = list(['a', 'b', 'c'], 'b');
    await cursor.settle();
    s.items = ['a', 'c'];
    await cursor.settle();
    expect(s.selected).toBe('c');
    s.items = ['a'];
    await cursor.settle();
    expect(s.selected).toBe('a');
    s.items = [];
    await cursor.settle();
    expect(s.selected).toBeNull();
  });

  it('[UI-74] [UI-87] a rename announced: the selected item, gone under its old name and listed under its new one, is followed, not replaced; until then it stays, and after `done` a going is a going (R-277)', async () => {
    const { s, cursor } = list(['a', 'b', 'c'], 'b');
    await cursor.settle();
    const done = cursor.renaming('b', 'z');
    await cursor.settle(); // a refresh before the rename's write: still listed as it was
    expect(s.selected).toBe('b');
    s.items = ['a', 'c', 'z'];
    await cursor.settle(); // the rename's own refresh
    expect(s.chosen.at(-1)).toBe('followed z');
    done();
    s.items = ['a', 'c'];
    await cursor.settle();
    expect(s.chosen.at(-1)).toBe('c'); // gone: the one that took its place
  });

  it('[UI-74] two renames of one item announced back to back: an older one’s `done` leaves the newer, which is followed', async () => {
    const { s, cursor } = list(['a', 'b'], 'b');
    await cursor.settle();
    const first = cursor.renaming('b', 'x');
    const second = cursor.renaming('b', 'y');
    s.items = ['a', 'x']; // the first's own refresh
    await cursor.settle();
    expect(s.chosen.at(-1)).toBe('followed x');
    first();
    // the second was asked for as a rename of b; by its turn the tag is x, so it renames x (review F4 of 92fe8b0): nothing to follow there
    second();
    s.items = ['a', 'x'];
    expect(await cursor.settle()).toBe(false);
  });

  it('[UI-74] a stale selection (never listed) gives way to the first', async () => {
    const { s, cursor } = list(['a', 'b'], 'deleted-view');
    await cursor.settle();
    expect(s.selected).toBe('a');
  });
});

describe('[UI-54] the rows a selection tints (ADR 212’s amendment of 2026-11-23, decision 16)', () => {
  // "app" drawn in two groups, "spike" once, "call" once
  const keys = ['app@p1', 'spike@p1', 'app@p2', 'call@p2'];

  it('[UI-54] a task drawn in two groups is tinted in one row: where it was chosen, else the cursor’s, else its first', () => {
    expect([...tintedKeys(keys, ['app'], new Map([['app', 'app@p2']]), 'call@p2')]).toEqual(['app@p2']);
    expect([...tintedKeys(keys, ['app'], new Map(), 'app@p2')]).toEqual(['app@p2']); // the cursor's
    expect([...tintedKeys(keys, ['app'], new Map(), null)]).toEqual(['app@p1']); // selected by no row: its first
    expect([...tintedKeys(keys, ['app'], new Map([['app', 'app@gone']]), null)]).toEqual(['app@p1']); // a row no longer drawn
  });

  it('[UI-54] every selected task has its row, a task drawn once its only one; an unselected task none', () => {
    expect([...tintedKeys(keys, ['spike', 'app'], new Map([['app', 'app@p2']]), 'spike@p1')].sort()).toEqual([
      'app@p2',
      'spike@p1',
    ]);
    expect(tintedKeys(keys, [], new Map(), 'app@p1').size).toBe(0);
  });
});
