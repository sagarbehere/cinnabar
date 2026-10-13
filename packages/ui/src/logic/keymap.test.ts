import { describe, expect, it } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { createKeyScopes, holdScope, isTextField, keepsKeys, keyName, keyString, type KeyLayer, type KeyPress, type KeyScope } from './keymap';

const press = (key: string, mods: Partial<KeyPress> = {}): KeyPress => ({ key, code: '', metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...mods });

/** A scope that records the keys it ran. */
function scope(layer: KeyLayer, keys: string[], ran: string[], extra: Partial<KeyScope> = {}): KeyScope {
  return { layer, run: (k) => (keys.includes(k) ? () => ran.push(`${layer}:${k}`) : undefined), ...extra };
}

describe('[CMD-07] the registry’s notation of a key press', () => {
  it('Mod is ⌘ on macOS and Ctrl elsewhere', () => {
    expect(keyString(press('k', { metaKey: true }), 'mac')).toBe('Mod+K');
    expect(keyString(press('k', { ctrlKey: true }), 'other')).toBe('Mod+K');
  });

  it('Ctrl on macOS, and the Windows or Super key elsewhere, are named, never dropped (review F1 of c15b57a)', () => {
    expect(keyString(press('k', { ctrlKey: true }), 'mac')).toBe('Ctrl+K');
    expect(keyString(press('Enter', { ctrlKey: true }), 'mac')).toBe('Ctrl+Enter');
    expect(keyString(press('k', { metaKey: true }), 'other')).toBe('Meta+K');
  });

  it('a lock or AltGraph alone is no key (review F2 of c15b57a)', () => {
    expect(['CapsLock', 'AltGraph', 'NumLock', 'ScrollLock', 'FnLock', 'Super'].map((key) => keyString(press(key), 'mac'))).toEqual([null, null, null, null, null, null]);
  });

  it('a symbol carries its Shift; a letter names it; a modifier alone is no key', () => {
    expect(keyString(press('?', { shiftKey: true }), 'mac')).toBe('?');
    expect(keyString(press('N', { shiftKey: true }), 'mac')).toBe('Shift+N');
    expect(keyString(press(' '), 'mac')).toBe('Space');
    expect(keyString(press('Shift', { shiftKey: true }), 'mac')).toBeNull();
  });

  it('⌥ with a letter reads the physical key (macOS changes the character)', () => {
    expect(keyString(press('˜', { altKey: true, code: 'KeyN' }), 'mac')).toBe('Alt+N');
    expect(keyString(press('ArrowUp', { altKey: true, code: 'ArrowUp' }), 'mac')).toBe('Alt+ArrowUp');
  });

  it('keyName drops the modifiers', () => {
    expect(['Shift+Enter', 'Enter', 'Mod++', 'Shift+Mod+Z', '?'].map(keyName)).toEqual(['Enter', 'Enter', '+', 'Z', '?']);
  });
});

describe('[CMD-28] one dispatcher over a stack of scopes (ADR 102)', () => {
  it('[CMD-28] offers a key innermost first, in [CMD-28]’s order whatever the order of pushing', () => {
    const ran: string[] = [];
    const scopes = createKeyScopes();
    scopes.push(scope('picker', ['Escape'], ran));
    scopes.push(scope('screen', ['Escape'], ran));
    scopes.push(scope('question', ['Escape'], ran));
    expect(scopes.dispatch('Escape', { inField: false })).toBe('ran');
    expect(ran).toEqual(['question:Escape']);
  });

  it('[CMD-28] in one layer, the scope pushed last is the innermost', () => {
    const ran: string[] = [];
    const scopes = createKeyScopes();
    scopes.push(scope('field', ['ArrowDown'], ran, { run: (k) => (k === 'ArrowDown' ? () => ran.push('first') : undefined) }));
    scopes.push(scope('field', ['ArrowDown'], ran, { run: (k) => (k === 'ArrowDown' ? () => ran.push('second') : undefined) }));
    scopes.dispatch('ArrowDown', { inField: false });
    expect(ran).toEqual(['second']);
  });

  it('[CMD-28] a key a scope doesn’t have goes on to the next; one no scope has is nobody’s', () => {
    const ran: string[] = [];
    const scopes = createKeyScopes();
    scopes.push(scope('screen', ['N'], ran));
    scopes.push(scope('entry', ['Enter'], ran));
    expect(scopes.dispatch('N', { inField: false })).toBe('ran');
    expect(scopes.dispatch('Q', { inField: false })).toBe('none');
    expect(ran).toEqual(['screen:N']);
  });

  it('[CMD-28] a modal scope keeps a key it doesn’t run: nothing below sees it', () => {
    const ran: string[] = [];
    const scopes = createKeyScopes();
    scopes.push(scope('screen', ['N', 'Escape'], ran));
    scopes.push(keepsKeys('row-editor'));
    expect(scopes.dispatch('N', { inField: false })).toBe('kept');
    expect(scopes.dispatch('Escape', { inField: false })).toBe('kept');
    expect(ran).toEqual([]);
  });

  it('[CMD-28] a text field takes every key but Esc from a scope that doesn’t take keys in fields', () => {
    const ran: string[] = [];
    const scopes = createKeyScopes();
    scopes.push(scope('screen', ['N', 'Escape'], ran));
    expect(scopes.dispatch('N', { inField: true })).toBe('none');
    expect(scopes.dispatch('Escape', { inField: true })).toBe('ran');
    scopes.push(scope('entry', ['N'], ran, { inFields: true }));
    expect(scopes.dispatch('N', { inField: true })).toBe('ran');
    expect(ran).toEqual(['screen:Escape', 'entry:N']);
  });

  it('[UI-70] a handler that returns false does its part and passes the key on', () => {
    const ran: string[] = [];
    const scopes = createKeyScopes();
    scopes.push(scope('entry', ['Enter'], ran));
    scopes.push({ layer: 'entry-field', inFields: true, run: (k) => (k === 'Enter' ? () => (ran.push('tint closed'), false) : undefined) });
    expect(scopes.dispatch('Enter', { inField: true })).toBe('none'); // nobody used it up
    expect(ran).toEqual(['tint closed']); // the entry scope doesn't take keys typed in a field
    scopes.push(scope('row-editor', ['Enter'], ran, { inFields: true }));
    scopes.dispatch('Enter', { inField: true });
    expect(ran).toEqual(['tint closed', 'tint closed', 'row-editor:Enter']);
  });

  it('a scope taken off the stack sees nothing more', () => {
    const ran: string[] = [];
    const scopes = createKeyScopes();
    scopes.push(scope('screen', ['N'], ran));
    const pop = scopes.push(keepsKeys('dialog'));
    expect(scopes.dispatch('N', { inField: false })).toBe('kept');
    pop();
    expect(scopes.dispatch('N', { inField: false })).toBe('ran');
  });

  it('holdScope keeps a scope on the stack exactly while it is active, and until its owner ends', async () => {
    const scopes = createKeyScopes();
    const ran: string[] = [];
    scopes.push(scope('screen', ['N'], ran));
    const open = ref(false);
    const owner = effectScope();
    owner.run(() => holdScope(scopes, keepsKeys('picker'), () => open.value));
    expect(scopes.dispatch('N', { inField: false })).toBe('ran');
    open.value = true; // a press right after the change already finds the picker (no tick needed)
    expect(scopes.dispatch('N', { inField: false })).toBe('kept');
    open.value = false;
    expect(scopes.dispatch('N', { inField: false })).toBe('ran');
    open.value = true;
    owner.stop();
    await nextTick();
    expect(scopes.dispatch('N', { inField: false })).toBe('ran');
  });
});

describe('[CMD-28] a text field, where typing isn’t a shortcut (ADR 102 decision 4)', () => {
  it('is an input, a text area, a select or anything contentEditable', () => {
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) expect(isTextField({ tagName }), tagName).toBe(true);
    expect(isTextField({ tagName: 'DIV', isContentEditable: true })).toBe(true);
  });

  it('is not a button, a list, any other element, or nothing', () => {
    for (const tagName of ['BUTTON', 'DIV', 'UL', 'BODY', 'A']) expect(isTextField({ tagName, isContentEditable: false }), tagName).toBe(false);
    expect(isTextField(null)).toBe(false);
  });
});
