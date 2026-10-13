// [CMD-28] ADR 102: one dispatcher over a stack of scopes. A scope is what has the keyboard (a drag, a
// dialog or menu, the question, a picker, the row editor, a field that owns keys, the screen); the
// window's one listener turns a press into the registry's notation (`keyString`) and offers it to the
// scopes, innermost first. The first scope with the key runs it and nothing below sees it; a modal
// scope keeps every key it doesn't run, for the control that has the focus.
import { ESCAPE } from '@cinnabar/core';
import { inject, onScopeDispose, ref, watch, type InjectionKey } from 'vue';

export type Platform = 'mac' | 'other';

/** The parts of a key press the notation is read from. */
export type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>;

/** A press of a modifier or a lock alone: no key of its own. */
const MODIFIER_KEYS = ['Meta', 'Control', 'Shift', 'Alt', 'AltGraph', 'CapsLock', 'NumLock', 'ScrollLock', 'Fn', 'FnLock', 'Super', 'Hyper', 'Symbol', 'SymbolLock'];

/** The modifiers' names, in the notation's order; a printable symbol already includes its Shift ("#", "?"). */
function modifiers(e: KeyPress, platform: Platform, symbol: boolean): string[] {
  const [mod, other] = platform === 'mac' ? [e.metaKey, e.ctrlKey && 'Ctrl'] : [e.ctrlKey, e.metaKey && 'Meta'];
  return [e.shiftKey && !symbol && 'Shift', mod && 'Mod', other, e.altKey && 'Alt'].filter((p): p is string => typeof p === 'string');
}

/**
 * "Mod+K", "Shift+N", "ArrowDown", "#"… Mod is ⌘ on macOS and Ctrl elsewhere ([CMD-07]); the other
 * one (Ctrl on macOS, the Windows or Super key elsewhere) is named too ("Ctrl+K", "Meta+K"), so a press
 * with it is never taken for the plain key.
 */
export function keyString(e: KeyPress, platform: Platform): string | null {
  if (MODIFIER_KEYS.includes(e.key)) return null;
  let key = e.key === ' ' ? 'Space' : e.key;
  const letter = /^[a-z]$/i.test(key);
  if (letter) key = key.toUpperCase();
  const parts = modifiers(e, platform, key.length === 1 && !letter && !/\d/.test(key));
  // Alt changes the character on macOS (⌥↑ is fine, ⌥N isn't); use the physical key for letters.
  if (e.altKey && /^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  return [...parts, key].join('+');
}

const TEXT_FIELD_TAGS = ['INPUT', 'TEXTAREA', 'SELECT'];

/**
 * [CMD-28] Whether an element is a text field, where typing isn't a shortcut (ADR 102 decision 4): an
 * input, a text area, a select (which keeps its arrow keys) or anything contentEditable. The dispatcher
 * asks it of a press's target; the store, of the focused element (`editing`, the countdown's pause).
 */
export const isTextField = (el: { tagName: string; isContentEditable?: boolean } | null): boolean =>
  !!el && (TEXT_FIELD_TAGS.includes(el.tagName) || el.isContentEditable === true);

/** The key without its modifiers: "Shift+Enter" → "Enter", "Mod++" → "+". */
export const keyName = (keys: string): string => keys.slice(keys.lastIndexOf('+', keys.length - 2) + 1);

/**
 * [CMD-28]'s order, innermost first: a scope's layer places it on the stack. `entry-field` is the
 * quick-entry text (its completion list and tints, [CMD-43], [UI-70]), inside the row editor or the
 * entry row; `field` is any other field that owns keys (the quick filter, the view editor's form).
 */
export const KEY_LAYERS = ['drag', 'dialog', 'question', 'picker', 'entry-field', 'row-editor', 'entry', 'field', 'screen'] as const;
export type KeyLayer = (typeof KEY_LAYERS)[number];

export interface KeyScope {
  layer: KeyLayer;
  /**
   * What the key does in this scope now, or nothing when it isn't one of its keys. A handler that
   * returns `false` did its part and passes the key on (no scope used it up, and it isn't prevented).
   */
  run(keys: string): (() => unknown) | undefined;
  /** Keeps every key it doesn't run, so no scope below sees it (a dialog, a picker, the row editor). */
  modal?: boolean;
  /** Takes keys typed in a text field; a scope that doesn't sees only `Esc` from one. */
  inFields?: boolean;
}

/** What became of a press: a scope ran it, a modal scope kept it for its own control, or no scope has it. */
export type KeyOutcome = 'ran' | 'kept' | 'none';

export interface KeyScopes {
  /** Puts a scope on the stack; the function returned takes it off. */
  push(scope: KeyScope): () => void;
  /** Offers a key to the scopes, innermost first. `inField`: a text field has the focus. */
  dispatch(keys: string, press: { inField: boolean }): KeyOutcome;
}

export function createKeyScopes(): KeyScopes {
  const stack: KeyScope[] = []; // in the order pushed; within a layer, the latest is innermost
  const innermostFirst = () => [...stack].reverse().sort((a, b) => KEY_LAYERS.indexOf(a.layer) - KEY_LAYERS.indexOf(b.layer));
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
        if (run && run() !== false) return 'ran';
        if (scope.modal) return 'kept';
      }
      return 'none';
    },
  };
}

/** A scope that keeps every key for the control that has the focus (a menu, a dialog, a picker). */
export const keepsKeys = (layer: KeyLayer): KeyScope => ({ layer, modal: true, run: () => undefined });

/** Keeps `scope` on the stack while `active` holds (from the start), and takes it off when the caller's effect scope ends (a component unmounts). */
export function holdScope(scopes: KeyScopes, scope: KeyScope, active: () => boolean = () => true): void {
  let pop: (() => void) | null = null;
  // `sync`: a press right after the state changes already finds the stack as it now is
  watch(active, (on) => {
    pop?.();
    pop = on ? scopes.push(scope) : null;
  }, { immediate: true, flush: 'sync' });
  onScopeDispose(() => pop?.());
}

/** The app's scopes; a component outside the app (a story) has none, so its keys do nothing there. */
export const KEY_SCOPES: InjectionKey<KeyScopes> = Symbol('key scopes');

/** A component's scope, on the app's stack while it is mounted and `active` holds. */
export function useKeymap(scope: KeyScope, active?: () => boolean): void {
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
export function useFieldKeys(layer: KeyLayer, el: () => Element | null | undefined, run: KeyScope['run'], active?: () => boolean): void {
  useKeymap({ layer, inFields: true, run: (keys) => (el()?.contains(document.activeElement) ? run(keys) : undefined) }, active);
}

/** A text box's own Enter (ADR 102), with any modifier: `enter` runs while it has the focus. */
export function useEnterKey(el: () => Element | null | undefined, enter: () => unknown): void {
  useFieldKeys('field', el, (keys) => (keyName(keys) === 'Enter' ? enter : undefined));
}
