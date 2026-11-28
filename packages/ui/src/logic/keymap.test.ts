import { describe, expect, it } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import {
  ADD_DEVICE_KEYS,
  DIAGNOSTICS_KEYS,
  ENTRY_ROW_KEYS,
  SYNC_DIALOG_KEYS,
  SYNC_SETTINGS_KEYS,
  type ScopedKeymap,
} from '@cinnabar/core';
import {
  bindKeys,
  createKeyScopes,
  everyKey,
  holdScope,
  holdWhileShown,
  isTextField,
  keepsKeys,
  keyString,
  textSelected,
  typedCharacter,
  type DeclaredKeys,
  type KeyLayer,
  type KeyPress,
  type KeyScope,
} from './keymap';

const press = (key: string, mods: Partial<KeyPress> = {}): KeyPress => ({
  key,
  code: '',
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

/** A scope that records the keys it ran. */
function scope(layer: KeyLayer, keys: string[], ran: string[], extra: Partial<KeyScope> = {}): KeyScope {
  return { layer, run: (k) => (keys.includes(k) ? () => ran.push(`${layer}:${k}`) : undefined), ...extra };
}

describe('a copy key and the page’s selection (ADR 149)', () => {
  it('[UI-77] [UI-80] [UI-116] text selected on the page keeps Mod+C the browser’s; a caret or nothing selected leaves it to the app’s copy key', () => {
    const page = (isCollapsed: boolean | null) => ({
      getSelection: () => (isCollapsed === null ? null : ({ isCollapsed } as Selection)),
    });
    expect([textSelected(page(false)), textSelected(page(true)), textSelected(page(null))]).toEqual([
      true,
      false,
      false,
    ]);
  });
});

describe('every copy key gives way to a selection (ADR 144)', () => {
  const page = (selected: boolean) => ({ getSelection: () => ({ isCollapsed: !selected }) as Selection });

  it('[UI-80] [UI-77] [UI-116] a selection on the page copies itself: a copy key runs only with nothing selected, wherever it is bound', () => {
    // every key marked `copies` (core's keymaps test holds every key on the copy key to the mark)
    const copying: [string, ScopedKeymap, string][] = [
      ['set-up', SYNC_DIALOG_KEYS, 'copy'],
      ['Diagnostics', DIAGNOSTICS_KEYS, 'copy'],
      ['Settings → Sync', SYNC_SETTINGS_KEYS, 'copyOwnerId'],
      ['Add a device', ADD_DEVICE_KEYS, 'copy'],
    ];
    for (const [where, keymap, id] of copying) {
      const handlers = new Proxy({}, { get: () => () => () => 'copied' }) as Parameters<typeof bindKeys>[1];
      const ran = (selected: boolean) => bindKeys(keymap, handlers, page(selected))(keymap[id as never]['keys'][0])?.();
      expect([ran(true), ran(false)], where).toEqual([undefined, 'copied']);
    }
  });
});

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
    expect(
      ['CapsLock', 'AltGraph', 'NumLock', 'ScrollLock', 'FnLock', 'Super'].map((key) => keyString(press(key), 'mac')),
    ).toEqual([null, null, null, null, null, null]);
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
});

/** A key's failure a test doesn't expect fails it. */
const fail = (error: unknown) => {
  throw error;
};

describe('[CMD-28] one dispatcher over a stack of scopes (ADR 102)', () => {
  it('[CMD-28] offers a key innermost first, in [CMD-28]’s order whatever the order of pushing', () => {
    const ran: string[] = [];
    const scopes = createKeyScopes(fail);
    scopes.push(scope('picker', ['Escape'], ran));
    scopes.push(scope('screen', ['Escape'], ran));
    scopes.push(scope('question', ['Escape'], ran));
    expect(scopes.dispatch('Escape', { inField: false })).toBe('ran');
    expect(ran).toEqual(['question:Escape']);
  });

  it('[CMD-28] a key whose work goes on after the press and fails is reported, not dropped (R-121)', async () => {
    const reported: unknown[] = [];
    const scopes = createKeyScopes((e) => reported.push(e));
    scopes.push(
      scope('field', ['Enter'], [], {
        run: (k) => (k === 'Enter' ? () => Promise.reject(new Error('no room')) : undefined),
      }),
    );
    expect(scopes.dispatch('Enter', { inField: false })).toBe('ran');
    await Promise.resolve();
    expect(reported).toEqual([new Error('no room')]);
    // Any thenable, not only a Promise.
    scopes.push(
      scope('field', ['Tab'], [], {
        run: (k) =>
          k === 'Tab'
            ? () => ({ then: (_: unknown, fail: (e: unknown) => void) => fail(new Error('later')) })
            : undefined,
      }),
    );
    scopes.dispatch('Tab', { inField: false });
    await Promise.resolve();
    await Promise.resolve();
    expect(reported).toEqual([new Error('no room'), new Error('later')]);
  });

  it('[CMD-28] in one layer, the scope pushed last is the innermost', () => {
    const ran: string[] = [];
    const scopes = createKeyScopes(fail);
    scopes.push(
      scope('field', ['ArrowDown'], ran, { run: (k) => (k === 'ArrowDown' ? () => ran.push('first') : undefined) }),
    );
    scopes.push(
      scope('field', ['ArrowDown'], ran, { run: (k) => (k === 'ArrowDown' ? () => ran.push('second') : undefined) }),
    );
    scopes.dispatch('ArrowDown', { inField: false });
    expect(ran).toEqual(['second']);
  });

  it('[CMD-28] a key a scope doesn’t have goes on to the next; one no scope has is nobody’s', () => {
    const ran: string[] = [];
    const scopes = createKeyScopes(fail);
    scopes.push(scope('screen', ['N'], ran));
    scopes.push(scope('entry', ['Enter'], ran));
    expect(scopes.dispatch('N', { inField: false })).toBe('ran');
    expect(scopes.dispatch('Q', { inField: false })).toBe('none');
    expect(ran).toEqual(['screen:N']);
  });

  it('[CMD-28] a modal scope keeps a key it doesn’t run: nothing below sees it', () => {
    const ran: string[] = [];
    const scopes = createKeyScopes(fail);
    scopes.push(scope('screen', ['N', 'Escape'], ran));
    scopes.push(keepsKeys('row-editor'));
    expect(scopes.dispatch('N', { inField: false })).toBe('kept');
    expect(scopes.dispatch('Escape', { inField: false })).toBe('kept');
    expect(ran).toEqual([]);
  });

  it('[CMD-28] a text field takes every key but Esc from a scope that doesn’t take keys in fields', () => {
    const ran: string[] = [];
    const scopes = createKeyScopes(fail);
    scopes.push(scope('screen', ['N', 'Escape'], ran));
    expect(scopes.dispatch('N', { inField: true })).toBe('none');
    expect(scopes.dispatch('Escape', { inField: true })).toBe('ran');
    scopes.push(scope('entry', ['N'], ran, { inFields: true }));
    expect(scopes.dispatch('N', { inField: true })).toBe('ran');
    expect(ran).toEqual(['screen:Escape', 'entry:N']);
  });

  it('[UI-70] a handler that returns false does its part and passes the key on', () => {
    const ran: string[] = [];
    const scopes = createKeyScopes(fail);
    scopes.push(scope('entry', ['Enter'], ran));
    scopes.push({
      layer: 'entry-field',
      inFields: true,
      run: (k) => (k === 'Enter' ? () => (ran.push('tint closed'), false) : undefined),
    });
    expect(scopes.dispatch('Enter', { inField: true })).toBe('none'); // nobody used it up
    expect(ran).toEqual(['tint closed']); // the entry scope doesn't take keys typed in a field
    scopes.push(scope('row-editor', ['Enter'], ran, { inFields: true }));
    scopes.dispatch('Enter', { inField: true });
    expect(ran).toEqual(['tint closed', 'tint closed', 'row-editor:Enter']);
  });

  it('a scope taken off the stack sees nothing more', () => {
    const ran: string[] = [];
    const scopes = createKeyScopes(fail);
    scopes.push(scope('screen', ['N'], ran));
    const pop = scopes.push(keepsKeys('dialog'));
    expect(scopes.dispatch('N', { inField: false })).toBe('kept');
    pop();
    expect(scopes.dispatch('N', { inField: false })).toBe('ran');
  });

  it('holdScope keeps a scope on the stack exactly while it is active, and until its owner ends', async () => {
    const scopes = createKeyScopes(fail);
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
    for (const tagName of ['BUTTON', 'DIV', 'UL', 'BODY', 'A'])
      expect(isTextField({ tagName, isContentEditable: false }), tagName).toBe(false);
    expect(isTextField(null)).toBe(false);
  });
});

describe('[CMD-28] the character a press types, carried into a field that opens after it (B-58)', () => {
  const typed = (key: string, mods: Partial<KeyboardEvent> = {}) =>
    typedCharacter({ key, metaKey: false, ctrlKey: false, altKey: false, isComposing: false, ...mods });

  it('[CMD-28] a letter, a capital, a digit, a space, a sign or an emoji is a character; a key with Mod, Ctrl or Alt, a named key or a composition is not', () => {
    expect(['b', 'B', '7', ' ', '#', 'é', '🍎'].map((k) => typed(k))).toEqual(['b', 'B', '7', ' ', '#', 'é', '🍎']);
    expect([typed('n', { metaKey: true }), typed('n', { ctrlKey: true }), typed('n', { altKey: true })]).toEqual([
      null,
      null,
      null,
    ]);
    expect(['Enter', 'Tab', 'ArrowDown', 'Backspace', 'Escape'].map((k) => typed(k))).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(typed('a', { isComposing: true })).toBeNull();
  });
});

describe('[CMD-28] a component’s keys come from a keymap declared in core (ADR 102 decision 6)', () => {
  it('runs the handler of the declared key a press matches, with the press', () => {
    const ran: string[] = [];
    const run = bindKeys(ENTRY_ROW_KEYS, {
      finish: (k) => () => ran.push(`finish ${k}`),
      another: (k) => () => ran.push(`another ${k}`),
      indent: (k) => () => ran.push(`indent ${k}`),
      outdent: (k) => () => ran.push(`outdent ${k}`),
      stop: () => undefined, // a handler may decline: the key goes on
    });
    for (const k of ['Enter', 'Mod+Enter', 'Shift+Enter', 'Shift+Tab']) run(k)?.();
    expect(ran).toEqual(['finish Enter', 'finish Mod+Enter', 'another Shift+Enter', 'outdent Shift+Tab']);
    expect(run('Escape')).toBeUndefined();
    expect(run('X')).toBeUndefined();
  });

  it('everyKey hears every key and passes it on', () => {
    const heard: string[] = [];
    expect(everyKey((k) => (heard.push(k), false))('N')?.()).toBe(false);
    expect(heard).toEqual(['N']);
  });

  it('a raw handler, an undeclared id or a declared id without a handler doesn’t type-check', () => {
    const raw = (keys: string) => (keys === 'Enter' ? () => 1 : undefined);
    // @ts-expect-error a component's scope binds a declared keymap; it doesn't match keys itself
    const scope: DeclaredKeys = raw;
    expect(scope).toBe(raw);
    const none = () => undefined;
    expect(
      // @ts-expect-error `save` isn't one of the entry row's keys
      bindKeys(ENTRY_ROW_KEYS, { finish: none, another: none, indent: none, outdent: none, stop: none, save: none }),
    ).toBeTypeOf('function');
    const unregistered = { a: { title: 'A', keys: ['A'] } } as const;
    // @ts-expect-error a keymap that isn't in SCOPED_KEYMAPS can't be bound (the sheet wouldn't show it)
    expect(bindKeys(unregistered, { a: none })).toBeTypeOf('function');
    // @ts-expect-error a scope held directly takes declared keys too (review F1 of acd645f)
    expect(() => holdScope(createKeyScopes(fail), { layer: 'field', run: raw }, () => false)).not.toThrow();
    // @ts-expect-error `stop` has no handler
    expect(bindKeys(ENTRY_ROW_KEYS, { finish: none, another: none, indent: none, outdent: none })).toBeTypeOf(
      'function',
    );
  });

  it('[CMD-28] holdWhileShown holds a modal scope only while it is drawn, and closes one open but not drawn (ADR 108)', async () => {
    const scopes = createKeyScopes(fail);
    const ran: string[] = [];
    scopes.push(scope('screen', ['N'], ran));
    const open = ref(false);
    const shown = ref(false);
    let closed = 0;
    effectScope().run(() =>
      holdWhileShown(scopes, keepsKeys('picker'), {
        open: () => open.value,
        shown: () => shown.value,
        close: () => {
          closed++;
          open.value = false;
        },
      }),
    );
    open.value = true;
    shown.value = true;
    expect(scopes.dispatch('N', { inField: false })).toBe('kept'); // drawn: it has the keys
    shown.value = false; // what it showed is gone
    expect(scopes.dispatch('N', { inField: false })).toBe('ran'); // the keys go on at once
    await nextTick();
    expect(closed).toBe(1);
    expect(open.value).toBe(false);
  });
});
