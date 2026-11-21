import { describe, expect, it } from 'vitest';
import { glyphsAfter, keyOfFor, withKey, type InputPress } from './key-hints';

describe('key hints', () => {
  it('[UI-61] a tooltip is "Name (key)", or just the name when the command has no key (ADR 101)', () => {
    expect(withKey('Delete task', '⌫')).toBe('Delete task (⌫)');
    expect(withKey('View options', undefined)).toBe('View options');
  });

  it('[UI-61] [CMD-07] a written-out key is shown as the platform shows it; a command id asks the registry (R-67)', () => {
    const keyOf = keyOfFor(
      (id) => (id === 'task.delete' ? '⌫' : undefined),
      'mac',
      () => true,
    );
    expect([keyOf('keys:Mod+Enter'), keyOf('task.delete'), keyOf('view.edit')]).toEqual(['⌘⏎', '⌫', undefined]);
    expect(
      keyOfFor(
        () => undefined,
        'other',
        () => true,
      )('keys:Mod+Enter'),
    ).toBe('Ctrl+Enter');
  });

  it("[UI-86] while the glyphs are hidden, neither a command's key nor a written-out one is shown, and they come back with the glyphs", () => {
    let shown = false;
    const keyOf = keyOfFor(
      () => '⌫',
      'mac',
      () => shown,
    );
    expect([keyOf('task.delete'), keyOf('keys:Mod+Enter')]).toEqual([undefined, undefined]);
    shown = true;
    expect([keyOf('task.delete'), keyOf('keys:Mod+Enter')]).toEqual(['⌫', '⌘⏎']);
  });
});

describe('[UI-86] whether key glyphs show after an input (ADR 173 decision 7, D78)', () => {
  const pointer = (pointerType: string): InputPress => ({ kind: 'pointer', pointerType });
  const key = (k: string, o: Partial<Extract<InputPress, { kind: 'key' }>> = {}): InputPress => ({
    kind: 'key',
    key: k,
    withModifier: false,
    composing: false,
    inTextField: false,
    ...o,
  });
  const after = (press: InputPress) => [glyphsAfter(true, press), glyphsAfter(false, press)];

  it("[UI-86] a touch or a pen hides them; a mouse, or a pointer the browser can't name, changes nothing", () => {
    expect(after(pointer('touch'))).toEqual([false, false]);
    expect(after(pointer('pen'))).toEqual([false, false]);
    expect(after(pointer('mouse'))).toEqual([true, false]);
    expect(after(pointer(''))).toEqual([true, false]);
  });

  it("[UI-86] any key outside a text field shows them: an on-screen keyboard can't send one there", () => {
    for (const k of ['j', 'Enter', 'Escape', 'ArrowDown', ' ', 'Backspace'])
      expect(after(key(k)), k).toEqual([true, true]);
  });

  it('[UI-86] in a text field, what an on-screen keyboard sends (a character, Enter, Backspace) changes nothing; Esc, Tab, an arrow or a combination shows them', () => {
    for (const k of ['a', 'É', ' ', '😀', 'Enter', 'Backspace'])
      expect(after(key(k, { inTextField: true })), k).toEqual([true, false]);
    for (const k of ['Escape', 'Tab', 'ArrowUp', 'Delete', 'F5'])
      expect(after(key(k, { inTextField: true })), k).toEqual([true, true]);
    expect(after(key('k', { inTextField: true, withModifier: true }))).toEqual([true, true]); // ⌘K
    expect(after(key('Enter', { inTextField: true, withModifier: true }))).toEqual([true, true]); // ⌘⏎
  });

  it("[UI-86] a modifier alone, a key the browser can't name and a composition say nothing of a keyboard", () => {
    for (const k of ['Shift', 'Meta', 'Control', 'Alt', 'CapsLock', 'Unidentified', 'Process', 'Dead'])
      expect(after(key(k)), k).toEqual([true, false]);
    expect(after(key('a', { composing: true }))).toEqual([true, false]);
  });
});
