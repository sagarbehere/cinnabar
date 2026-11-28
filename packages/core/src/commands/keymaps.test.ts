import { describe, expect, it } from 'vitest';
import * as keymaps from './keymaps';
import {
  COMPLETION_KEYS,
  COPY_KEY,
  SCOPED_KEYMAPS,
  ENTRY_ROW_KEYS,
  matchKey,
  QUESTION_KEYS,
  VALUE_BOX_KEYS,
  VIEW_EDITOR_KEYS,
  CALENDAR_KEYS,
  DRAG_KEYS,
  type Keymap,
} from './keymaps';
import { keyModifiers, keyName } from './registry';

describe('[CMD-07] the registry’s notation, read back', () => {
  it('keyName drops the modifiers; keyModifiers keeps only them', () => {
    expect(['Shift+Enter', 'Enter', 'Mod++', 'Shift+Mod+Z', '?'].map(keyName)).toEqual([
      'Enter',
      'Enter',
      '+',
      'Z',
      '?',
    ]);
    expect(['Shift+Enter', 'Enter', 'Mod++', 'Shift+Mod+Z'].map(keyModifiers)).toEqual([
      ['Shift'],
      [],
      ['Mod'],
      ['Shift', 'Mod'],
    ]);
  });
});

describe('[CMD-28] which declared key a press runs (ADR 102 decision 6)', () => {
  it('a key written exactly as pressed', () => {
    expect(matchKey(ENTRY_ROW_KEYS, 'Enter')).toBe('finish');
    expect(matchKey(ENTRY_ROW_KEYS, 'Shift+Enter')).toBe('another');
    expect(matchKey(VIEW_EDITOR_KEYS, 'Mod+Enter')).toBe('save');
  });

  it('`any`: with further modifiers too, the declared key with the most of its own winning', () => {
    expect(matchKey(ENTRY_ROW_KEYS, 'Mod+Enter')).toBe('finish');
    expect(matchKey(ENTRY_ROW_KEYS, 'Shift+Mod+Enter')).toBe('another');
    expect(matchKey(ENTRY_ROW_KEYS, 'Shift+Escape')).toBe('stop');
    expect(matchKey(ENTRY_ROW_KEYS, 'Shift+Tab')).toBe('outdent');
    expect(matchKey(ENTRY_ROW_KEYS, 'Mod+Tab')).toBe('indent');
  });

  it('`exact`: only as written', () => {
    expect(matchKey(VIEW_EDITOR_KEYS, 'Enter')).toBeUndefined();
    expect(matchKey(VIEW_EDITOR_KEYS, 'Shift+Mod+Enter')).toBeUndefined();
    expect(matchKey(COMPLETION_KEYS, 'Tab')).toBe('takeTab');
    expect(matchKey(COMPLETION_KEYS, 'Shift+Tab')).toBeUndefined(); // goes on to the entry row's level
    expect(matchKey(DRAG_KEYS, 'Shift+Escape')).toBeUndefined();
  });

  it('`shift`: with or without Shift, never with ⌘, Ctrl or ⌥', () => {
    expect(matchKey(QUESTION_KEYS, 'O')).toBe('letter');
    expect(matchKey(QUESTION_KEYS, 'Shift+O')).toBe('letter');
    expect(matchKey(QUESTION_KEYS, 'Shift+Enter')).toBe('choose');
    expect(matchKey(QUESTION_KEYS, 'Mod+O')).toBeUndefined();
    expect(matchKey(QUESTION_KEYS, 'Alt+Escape')).toBeUndefined();
  });

  it('a key the library or typing handles runs nothing of ours', () => {
    expect(matchKey(CALENDAR_KEYS, 'ArrowLeft')).toBeUndefined();
    expect(matchKey(ENTRY_ROW_KEYS, '/')).toBeUndefined();
    expect(matchKey(CALENDAR_KEYS, 'PageDown')).toBe('nextMonth');
  });

  it('a key no keymap declares runs nothing', () => {
    const keymap = { a: { title: 'A', keys: ['A'], match: 'any' } } as const satisfies Keymap;
    expect(matchKey(keymap, 'B')).toBeUndefined();
    expect(matchKey(keymap, 'Mod+A')).toBe('a');
  });
});

describe('[UI-60] every declared keymap is registered, so the sheet shows it (review F2 of acd645f)', () => {
  it('each `*_KEYS` keymaps.ts exports is in SCOPED_KEYMAPS', () => {
    const exported = Object.entries(keymaps).filter(([name]) => name.endsWith('_KEYS'));
    expect(exported.length).toBeGreaterThan(10);
    for (const [name, keymap] of exported) expect(Object.values(SCOPED_KEYMAPS), name).toContain(keymap);
  });
});

describe('[UI-80] the copy keys (ADR 144)', () => {
  it('every key on the system’s copy key, in every keymap, is marked as one, so it gives way to a selection; no other is', () => {
    const keys = Object.entries(SCOPED_KEYMAPS).flatMap(([name, keymap]) =>
      Object.entries(keymap as Keymap).map(([id, k]) => ({
        at: `${name}.${id}`,
        onCopy: k.keys.includes(COPY_KEY),
        copies: k.copies === true,
      })),
    );
    expect(keys.filter((k) => k.onCopy !== k.copies)).toEqual([]);
    expect(keys.filter((k) => k.copies).map((k) => k.at)).toEqual([
      'SYNC_DIALOG_KEYS.copy',
      'DIAGNOSTICS_KEYS.copy',
      'SYNC_SETTINGS_KEYS.copyOwnerId',
      'ADD_DEVICE_KEYS.copy',
    ]);
  });
});

describe('VALUE_BOX_KEYS', () => {
  it('[UI-97] a value box’s list takes Enter and Tab without modifiers, so ⌘⏎ goes on to save the view ([CMD-51])', () => {
    expect(matchKey(VALUE_BOX_KEYS, 'Enter')).toBe('take');
    expect(matchKey(VALUE_BOX_KEYS, 'Tab')).toBe('takeTab');
    expect(matchKey(VALUE_BOX_KEYS, 'Mod+Enter')).toBeUndefined();
    expect(matchKey(VIEW_EDITOR_KEYS, 'Mod+Enter')).toBe('save');
    expect(matchKey(VALUE_BOX_KEYS, 'Shift+Tab')).toBeUndefined(); // back a field, as without a list
  });
});
