import { parseQuickEntry } from '@cinnabar/core';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { listEntry, type ListEntry } from './list-entry';

/** Lets the watchers run, the focus be given and the microtasks after a patch finish. */
async function settle() {
  for (let i = 0; i < 5; i++) await nextTick();
}

/** A list with an entry (`open`), on a stand-in page; what the entry told the list and did to the page. */
function list(o: { keyInText?: () => boolean } = {}) {
  const entry = ref<ListEntry | null>(null);
  const rows = ref(3);
  const done: string[] = [];
  const page = { row: () => null };
  const scope = effectScope();
  const e = scope.run(() =>
    listEntry(
      {
        entry: () => entry.value,
        rowCount: () => rows.value,
        phone: () => false,
        rowKey: () => (entry.value ? 'entry' : undefined),
        reveal: (key, row) => void done.push(`reveal ${key}${row === page.row ? ' (its row)' : ''}`),
        submit: (title, values) => void done.push(`submit ${title} ${JSON.stringify(values?.tags ?? [])}`),
        indent: () => void done.push('indent'),
        outdent: () => void done.push('outdent'),
        end: (title) => void done.push(`end "${title}"`),
      },
      { row: page.row, keyInText: o.keyInText ?? (() => true), focusList: () => void done.push('focus list') },
    ),
  )!;
  const field = { focus: () => void done.push('focus field'), refused: false };
  /** Types `text` in the entry's field, read as quick entry reads it. */
  const type = (text: string) => {
    e.text.value = text;
    e.onParsed(parseQuickEntry(text, { properties: [], today: FIXTURE_TODAY, weekStart: 1 }));
  };
  /** Presses `keys` in the entry: whether its scope took it. */
  const press = (keys: string) => {
    const then = e.keys(keys);
    then?.();
    return then !== undefined;
  };
  const open = async (more: Partial<ListEntry> = {}) => {
    entry.value = { anchorKey: null, depth: 0, placeholder: 'New task', ...more };
    await settle();
  };
  return { e, entry, rows, done, field, type, press, open, stop: () => scope.stop() };
}

describe('the task list’s entry, opened and moved', () => {
  it('[CMD-27] [UI-52] opened, its row is brought into view and its field takes the focus', async () => {
    const l = list();
    l.e.keepField(l.field);
    await l.open();
    expect(l.done).toEqual(['reveal entry (its row)', 'focus field']);
    l.stop();
  });

  it('[CMD-27] a field not drawn yet takes the focus once it is drawn', async () => {
    const l = list();
    await l.open();
    expect(l.done).toEqual(['reveal entry (its row)']);
    l.e.keepField(l.field);
    await settle();
    expect(l.done).toEqual(['reveal entry (its row)', 'focus field']);
    l.stop();
  });

  it('[UI-90] it opens with the text kept while the app was hidden; moved, it keeps what is typed; closed, it is emptied', async () => {
    const l = list();
    await l.open({ text: 'Call mum' });
    expect(l.e.text.value).toBe('Call mum');
    l.type('Call mum tomorrow');
    l.entry.value = { anchorKey: 't1', depth: 1, placeholder: 'New task', text: 'Call mum' }; // Tab: a subtask now
    await settle();
    expect(l.e.text.value).toBe('Call mum tomorrow');
    l.entry.value = null;
    await settle();
    expect(l.e.text.value).toBe('');
    l.stop();
  });
});

describe('the task list’s entry keys', () => {
  it('[CMD-27] Enter creates the task and ends the entry, the list taking the focus back first', async () => {
    const l = list();
    await l.open();
    l.type('Buy milk #errand');
    expect(l.press('Enter')).toBe(true);
    expect(l.done).toEqual(['reveal entry (its row)', 'focus list', 'end "Buy milk"']);
    expect(l.e.text.value).toBe('');
    l.stop();
  });

  it('[CMD-27] Shift+Enter creates the task and stays for the next, its field focused again', async () => {
    const l = list();
    l.e.keepField(l.field);
    await l.open();
    l.done.length = 0;
    l.type('Buy milk #errand');
    l.press('Shift+Enter');
    expect(l.done).toEqual(['submit Buy milk ["errand"]', 'focus field']);
    expect(l.e.text.value).toBe('');
    l.stop();
  });

  it('[CMD-27] Enter or Shift+Enter on an empty row, or Esc with text typed, ends the entry without a task', async () => {
    for (const [text, key] of [
      ['', 'Enter'],
      ['  ', 'Shift+Enter'],
      ['Buy milk', 'Escape'],
    ] as const) {
      const l = list();
      await l.open();
      l.done.length = 0;
      l.type(text);
      l.press(key);
      expect(l.done).toEqual(['focus list', 'end ""']);
      l.stop();
    }
  });

  it('[CMD-36] [CMD-60] text with nothing left for a title, or a repeat the write would refuse, creates nothing and stays', async () => {
    const l = list();
    l.e.keepField(l.field);
    await l.open();
    l.done.length = 0;
    l.type('#errand');
    l.press('Enter');
    l.type('Water plants every mon');
    l.field.refused = true;
    l.press('Enter');
    l.press('Shift+Enter');
    expect(l.done).toEqual([]);
    expect(l.e.task()).toBeNull();
    l.stop();
  });

  it('[CMD-27] Tab and Shift+Tab make the row a subtask and move it out', async () => {
    const l = list();
    await l.open();
    l.done.length = 0;
    l.press('Tab');
    l.press('Shift+Tab');
    expect(l.done).toEqual(['indent', 'outdent']);
    l.stop();
  });

  it('[UI-25] with a button of the quick-add sheet focused, Enter and Tab are the button’s; Esc still ends the entry', async () => {
    const l = list({ keyInText: () => false });
    await l.open();
    l.done.length = 0;
    l.type('Buy milk');
    expect([l.press('Enter'), l.press('Shift+Enter'), l.press('Tab')]).toEqual([false, false, false]);
    expect(l.done).toEqual([]);
    expect(l.press('Escape')).toBe(true);
    expect(l.done).toEqual(['focus list', 'end ""']);
    l.stop();
  });
});

describe('the task list’s entry, ended by a press elsewhere', () => {
  it('[CMD-27] keeps a typed title as a task, leaving the focus where the press put it', async () => {
    const l = list();
    await l.open();
    l.done.length = 0;
    l.type('Buy milk');
    l.e.endOutside();
    expect(l.done).toEqual(['end "Buy milk"']);
    expect(l.e.text.value).toBe('');
    l.stop();
  });
});
