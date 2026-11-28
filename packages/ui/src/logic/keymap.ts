// [CMD-28] ADR 102: one dispatcher over a stack of scopes. A scope is what has the keyboard (a drag, a
// dialog or menu, the question, a picker, the row editor, a field that owns keys, the screen); the
// window's one listener turns a press into the registry's notation (`keyString`) and offers it to the
// scopes, innermost first. The first scope with the key runs it and nothing below sees it; a modal
// scope keeps every key it doesn't run, for the control that has the focus.
import {
  ESCAPE,
  matchKey,
  TEXT_BOX_KEYS,
  type BoundId,
  type KeyPlatform,
  type ScopedKey,
  type ScopedKeymap,
} from '@cinnabar/core';
import { inject, onScopeDispose, ref, watch, type InjectionKey } from 'vue';

/** The parts of a key press the notation is read from. */
export type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>;

/** A press of a modifier or a lock alone: no key of its own. */
const MODIFIER_KEYS = [
  'Meta',
  'Control',
  'Shift',
  'Alt',
  'AltGraph',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'Fn',
  'FnLock',
  'Super',
  'Hyper',
  'Symbol',
  'SymbolLock',
];

/** The modifiers' names, in the notation's order; a printable symbol already includes its Shift ("#", "?"). */
function modifiers(e: KeyPress, platform: KeyPlatform, symbol: boolean): string[] {
  const [mod, other] = platform === 'mac' ? [e.metaKey, e.ctrlKey && 'Ctrl'] : [e.ctrlKey, e.metaKey && 'Meta'];
  return [e.shiftKey && !symbol && 'Shift', mod && 'Mod', other, e.altKey && 'Alt'].filter(
    (p): p is string => typeof p === 'string',
  );
}

/**
 * "Mod+K", "Shift+N", "ArrowDown", "#"… Mod is ⌘ on macOS and Ctrl elsewhere ([CMD-07]); the other
 * one (Ctrl on macOS, the Windows or Super key elsewhere) is named too ("Ctrl+K", "Meta+K"), so a press
 * with it is never taken for the plain key.
 */
export function keyString(e: KeyPress, platform: KeyPlatform): string | null {
  if (MODIFIER_KEYS.includes(e.key)) return null;
  let key = e.key === ' ' ? 'Space' : e.key;
  const letter = /^[a-z]$/i.test(key);
  if (letter) key = key.toUpperCase();
  const parts = modifiers(e, platform, key.length === 1 && !letter && !/\d/.test(key));
  // Alt changes the character on macOS (⌥↑ is fine, ⌥N isn't); use the physical key for letters.
  if (e.altKey && /^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  return [...parts, key].join('+');
}

/**
 * [CMD-28] B-58 (D63): the character a press types, when it types one into a field: one character, with no Mod, Ctrl
 * or Alt (Shift makes it a capital or a sign); else null (Enter, an arrow, a shortcut with a modifier, a composition).
 */
export const typedCharacter = (
  e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'isComposing'>,
): string | null => ([...e.key].length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey && !e.isComposing ? e.key : null);

const TEXT_FIELD_TAGS = ['INPUT', 'TEXTAREA', 'SELECT'];

/**
 * [CMD-28] Whether an element is a text field, where typing isn't a shortcut (ADR 102 decision 4): an
 * input, a text area, a select (which keeps its arrow keys) or anything contentEditable. The dispatcher
 * asks it of a press's target; the store, of the focused element (`editing`, the countdown's pause).
 */
export const isTextField = (el: { tagName: string; isContentEditable?: boolean } | null): boolean =>
  !!el && (TEXT_FIELD_TAGS.includes(el.tagName) || el.isContentEditable === true);

/** ADR 149: whether text is selected on the page: then Mod+C copies that, as anywhere, and a copy key of the app's gives way. */
export const textSelected = (doc: Pick<Document, 'getSelection'> = document): boolean =>
  doc.getSelection()?.isCollapsed === false;

/**
 * [CMD-28]'s order, innermost first: a scope's layer places it on the stack. `entry-field` is a text box
 * with its own completion list: the quick-entry text (its list and tints, [CMD-43], [UI-70]), inside the
 * row editor or the entry row, or a view editor's value box ([UI-97]), inside the editor's form; `field` is any other field that owns keys (the quick filter, the view editor's form), and the
 * quick-add sheet's hold below the entry's own keys, so a key on its buttons never reaches the list ([UI-25]).
 */
const KEY_LAYERS = [
  'drag',
  'dialog',
  'question',
  'picker',
  'entry-field',
  'row-editor',
  'entry',
  'field',
  'screen',
] as const;
export type KeyLayer = (typeof KEY_LAYERS)[number];

export interface KeyScope {
  layer: KeyLayer;
  /**
   * What the key does in this scope now, or nothing when it isn't one of its keys. A handler that
   * returns `false` did its part and passes the key on (no scope used it up, and it isn't prevented).
   */
  run: (keys: string) => (() => unknown) | undefined;
  /** Keeps every key it doesn't run, so no scope below sees it (a dialog, a picker, the row editor). */
  modal?: boolean;
  /** Takes keys typed in a text field; a scope that doesn't sees only `Esc` from one. */
  inFields?: boolean;
}

/** What a declared key does now, given the press: something to run, or nothing to let the key go on. */
export type KeyHandler = (keys: string) => (() => unknown) | undefined;

declare const declared: unique symbol;
/** A component scope's `run`, made only by `bindKeys` (or `everyKey`): a component can't hand-match a key. */
export type DeclaredKeys = KeyScope['run'] & { readonly [declared]: true };
const declaredRun = (run: KeyScope['run']) => run as DeclaredKeys;

/**
 * ADR 102 decision 6: a scope's `run` from its keymap declared in core (`commands/keymaps.ts`), with a
 * handler for each id it binds; a handler for an undeclared id, or a declared id without one, doesn't
 * type-check. A press that matches no declared key runs nothing ([CMD-28]). [UI-80] ADR 144: a key declared on the
 * copy key gives way while text is selected on the page, so the selection copies itself; every copy key alike.
 */
export function bindKeys<K extends ScopedKeymap>(
  keymap: K,
  handlers: { [I in BoundId<K>]: KeyHandler },
  /** The page whose selection a copy key asks about (a test's own; the window's by default, read at the press). */
  doc?: Pick<Document, 'getSelection'>,
): DeclaredKeys {
  return declaredRun((keys) => {
    const id = matchKey(keymap, keys);
    if (id === undefined) return undefined;
    if ((keymap[id] as ScopedKey).copies && textSelected(doc)) return undefined;
    return (handlers[id] as KeyHandler)(keys);
  });
}

/** A scope with no key of its own that hears every key: `heard` runs, and returning `false` passes the key on (a pending second click ends on any key). */
export const everyKey = (heard: (keys: string) => unknown): DeclaredKeys => declaredRun((keys) => () => heard(keys));
/** [CMD-51] The screen's scope: its keys are the registry's commands, declared there (the app's `takesKey`). */
export const registryKeys = (run: KeyScope['run']): DeclaredKeys => declaredRun(run);
/** The first of several declared runs that takes the key. */
export const firstOf = (...runs: DeclaredKeys[]): DeclaredKeys =>
  declaredRun((keys) => runs.reduce<(() => unknown) | undefined>((taken, run) => taken ?? run(keys), undefined));
/** The declared run that a field's state picks at each press (a list open or not, a tint highlighted or not). */
export const chooseKeys = (pick: () => DeclaredKeys): DeclaredKeys => declaredRun((keys) => pick()(keys));

/** What became of a press: a scope ran it, a modal scope kept it for its own control, or no scope has it. */
type KeyOutcome = 'ran' | 'kept' | 'none';

export interface KeyScopes {
  /** Puts a scope on the stack; the function returned takes it off. */
  push: (scope: KeyScope) => () => void;
  /** Offers a key to the scopes, innermost first. `inField`: a text field has the focus. */
  dispatch: (keys: string, press: { inField: boolean }) => KeyOutcome;
}

/** Anything awaitable a handler returns (a promise, or another thenable: review F2 of `86824eb`). */
const isThenable = (x: unknown): x is PromiseLike<unknown> =>
  typeof (x as { then?: unknown } | null | undefined)?.then === 'function';

/** `report`: told of a key's work that failed after the press (a handler that returns a promise which rejects; R-121). */
export function createKeyScopes(report: (error: unknown) => void): KeyScopes {
  const stack: KeyScope[] = []; // in the order pushed; within a layer, the latest is innermost
  const innermostFirst = () =>
    [...stack].reverse().sort((a, b) => KEY_LAYERS.indexOf(a.layer) - KEY_LAYERS.indexOf(b.layer));
  return {
    push(scope) {
      stack.push(scope);
      return () => {
        const i = stack.indexOf(scope);
        if (i >= 0) stack.splice(i, 1);
      };
    },
    dispatch(keys, press) {
      for (const scope of innermostFirst()) {
        const run = press.inField && !scope.inFields && keys !== ESCAPE ? undefined : scope.run(keys);
        const done = run?.();
        if (isThenable(done)) Promise.resolve(done).catch(report); // a key's work that goes on after the press is never dropped
        if (run && done !== false) return 'ran';
        if (scope.modal) return 'kept';
      }
      return 'none';
    },
  };
}

/** A scope that keeps every key for the control that has the focus (a menu, a dialog, a picker). */
export const keepsKeys = (layer: KeyLayer): ComponentScope => ({
  layer,
  modal: true,
  run: declaredRun(() => undefined),
});

/** Keeps `scope` on the stack while `active` holds (from the start), and takes it off when the caller's effect scope ends (a component unmounts). */
export function holdScope(scopes: KeyScopes, scope: ComponentScope, active: () => boolean = () => true): void {
  let pop: (() => void) | null = null;
  // `sync`: a press right after the state changes already finds the stack as it now is
  watch(
    active,
    (on) => {
      pop?.();
      pop = on ? scopes.push(scope) : null;
    },
    { immediate: true, flush: 'sync' },
  );
  onScopeDispose(() => pop?.());
}

/**
 * A modal `scope` held only while what it answers for is drawn (`shown`); one that is `open` but not
 * drawn (nothing to show, or its row left) is closed, so no key is ever held by something unseen
 * (ADR 108: a picker with no property for `P`, a row deleted elsewhere while edited).
 */
export function holdWhileShown(
  scopes: KeyScopes,
  scope: ComponentScope,
  o: { open: () => boolean; shown: () => boolean; close: () => void },
): void {
  holdScope(scopes, scope, o.shown);
  watch(
    () => o.open() && !o.shown(),
    (stale) => {
      if (stale) o.close();
    },
    { immediate: true },
  );
}

/** The app's scopes; a component outside the app (a story) has none, so its keys do nothing there. */
export const KEY_SCOPES: InjectionKey<KeyScopes> = Symbol('key scopes');

/** A component's scope: its keys declared in core's `keymaps.ts` (ADR 102 decision 6). */
export type ComponentScope = Omit<KeyScope, 'run'> & { run: DeclaredKeys };

/** A component's scope, on the app's stack while it is mounted and `active` holds. */
export function useKeymap(scope: ComponentScope, active?: () => boolean): void {
  const scopes = inject(KEY_SCOPES, null);
  if (scopes) holdScope(scopes, scope, active);
}

/** [UI-50] A right-click menu holds the keys while open: bind the setter returned to its root's `@update:open`. */
export function useMenuKeys(): (open: boolean) => void {
  const open = ref(false);
  useKeymap(keepsKeys('dialog'), () => open.value);
  return (o) => void (open.value = o);
}

/** A field's keys, offered while the focus is inside `el` (typing there included). */
export function useFieldKeys(
  layer: KeyLayer,
  el: () => Element | null | undefined,
  run: DeclaredKeys,
  active?: () => boolean,
): void {
  useKeymap(
    {
      layer,
      inFields: true,
      run: declaredRun((keys) => (el()?.contains(document.activeElement) ? run(keys) : undefined)),
    },
    active,
  );
}

/** A text box's own Enter (ADR 102, `TEXT_BOX_KEYS`), with any modifier: `enter` runs while it has the focus. */
export function useEnterKey(el: () => Element | null | undefined, enter: () => unknown): void {
  useFieldKeys('field', el, bindKeys(TEXT_BOX_KEYS, { keep: () => enter }));
}

/**
 * Enter in a dialog with a main action (the question, the sync dialog; ADR 102): another of its buttons, moved to
 * with Tab, presses itself (a button's own Enter); otherwise Enter runs the main action. Asked by the element with
 * the focus, never by a look's class (review F1 of d1fe46b).
 */
export function enterRunsDefault(dialog: Element | null | undefined, main: Element | null | undefined): boolean {
  const at = document.activeElement;
  return !(at instanceof HTMLButtonElement && !!dialog?.contains(at) && at !== main);
}
