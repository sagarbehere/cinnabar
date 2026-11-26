import { describe, expect, it } from 'vitest';
import { ref } from 'vue';
import type { CompletionRow } from './completion-list';
import { entryFieldKeys } from './entry-field-keys';

const item: CompletionRow = { id: 'due', label: 'Due date', insert: '/due ' };

/** A field with `text`, the caret at `caret` (or `from` there a selection), `own` own fields left, and what each key did to it. */
function field(o: {
  text?: string;
  caret?: number;
  from?: number;
  own?: number;
  open?: boolean;
  fresh?: { start: number; end: number };
}) {
  const text = o.text ?? 'Call mum';
  const caret = o.caret ?? text.length;
  const done: string[] = [];
  const ownAt = ref(-1);
  const dismissed = ref(false);
  const s = { open: o.open ?? false, highlighted: item as CompletionRow | undefined };
  const run = entryFieldKeys({
    input: () => ({ selectionStart: o.from ?? caret, selectionEnd: caret }) as HTMLInputElement,
    text: () => text,
    ownAt,
    ownCount: () => o.own ?? 0,
    removeOwn: (i) => void done.push(`remove ${i}`),
    caretToEnd: () => void done.push('caret to end'),
    dismissed,
    completionOpen: () => s.open && !dismissed.value,
    list: {
      move: (by) => void done.push(`move ${by}`),
      highlighted: () => s.highlighted,
      take: async (i) => void done.push(`take ${i.id}`),
    },
    fresh: () => o.fresh ?? null,
    keepAsText: (span) => void done.push(`keep ${span.start}-${span.end}`),
  });
  /** Presses `keys`: whether the field used it up (a handler that returns false passes it on). */
  const press = (keys: string) => {
    const then = run(keys);
    return then !== undefined && then() !== false;
  };
  return { press, done, ownAt, dismissed, s };
}

describe('the entry field’s keys with one of the task’s own fields highlighted', () => {
  it('[UI-70] Right and Left move along them, Right stopping at the last; Left past the first goes back to the end of the text', () => {
    const f = field({ own: 2 });
    f.ownAt.value = 0;
    f.press('ArrowRight');
    f.press('ArrowRight');
    expect(f.ownAt.value).toBe(1);
    f.press('ArrowLeft');
    f.press('ArrowLeft');
    expect(f.ownAt.value).toBe(-1);
    expect(f.done).toEqual(['caret to end']);
  });

  it('[UI-70] Backspace or Delete removes the highlighted one', () => {
    const f = field({ own: 3 });
    f.ownAt.value = 1;
    f.press('Backspace');
    f.press('Delete');
    expect(f.done).toEqual(['remove 1', 'remove 1']);
  });

  it('[UI-70] Enter, Esc and Tab close the highlight and the completion list, and pass on to save, cancel or leave', () => {
    for (const key of ['Enter', 'Escape', 'Tab']) {
      const f = field({ own: 1, open: true });
      f.ownAt.value = 0;
      expect(f.press(key)).toBe(false);
      expect([f.ownAt.value, f.dismissed.value, f.done]).toEqual([-1, true, []]);
    }
  });

  it('[UI-70] any other key goes back to the end of the text and acts there', () => {
    const f = field({ own: 1, open: true });
    f.ownAt.value = 0;
    expect(f.press('ArrowDown')).toBe(true); // the completion list at the end of the text takes it
    expect([f.ownAt.value, f.done]).toEqual([-1, ['caret to end', 'move 1']]);
    f.ownAt.value = 0;
    expect(f.press('x')).toBe(false); // typed into the text
  });
});

describe('the entry field’s keys in the text', () => {
  it('[UI-70] at the end of the text, Right reaches the task’s own fields and Delete removes the first, a completion list open or not', () => {
    for (const open of [false, true]) {
      const f = field({ own: 2, open });
      f.press('ArrowRight');
      expect(f.ownAt.value).toBe(0);
      f.ownAt.value = -1;
      f.press('Delete');
      expect(f.done).toEqual(['remove 0']);
    }
  });

  it('[UI-70] Right and Delete are the text’s own before its end, or with no own field left', () => {
    expect(field({ own: 2, caret: 3 }).press('ArrowRight')).toBe(false);
    expect(field({ own: 0 }).press('Delete')).toBe(false);
  });

  it('[CMD-41] Backspace with the caret at the end of the part just read keeps it as text; with the caret elsewhere or a selection it deletes', () => {
    const f = field({ text: 'Call mum fri', fresh: { start: 9, end: 12 } });
    expect(f.press('Backspace')).toBe(true);
    expect(f.done).toEqual(['keep 9-12']);
    expect(field({ text: 'Call mum fri', caret: 8, fresh: { start: 9, end: 12 } }).press('Backspace')).toBe(false);
    expect(field({ text: 'Call mum fri', from: 9, fresh: { start: 9, end: 12 } }).press('Backspace')).toBe(false);
    expect(field({ text: 'Call mum fri' }).press('Backspace')).toBe(false);
  });
});

describe('the entry field’s keys with its completion list open', () => {
  it('[CMD-43] Down and Up move the highlight; Enter and Tab take the highlighted item; Esc closes the list', () => {
    const f = field({ open: true });
    for (const key of ['ArrowDown', 'ArrowUp', 'Enter', 'Tab']) f.press(key);
    expect(f.done).toEqual(['move 1', 'move -1', 'take due', 'take due']);
    f.press('Escape');
    expect(f.dismissed.value).toBe(true);
  });

  it('[CMD-43] Shift+Tab is not the list’s: it goes on to the entry row; Enter with nothing highlighted takes nothing', () => {
    const f = field({ open: true });
    expect(f.press('Shift+Tab')).toBe(false);
    f.s.highlighted = undefined;
    f.press('Enter');
    expect(f.done).toEqual([]);
  });

  it('[CMD-41] Backspace is the text’s while the list is open', () => {
    const f = field({ text: 'Call mum fri', open: true, fresh: { start: 9, end: 12 } });
    expect(f.press('Backspace')).toBe(false);
  });
});
