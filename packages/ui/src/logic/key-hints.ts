// [UI-61] Key hints in tooltips: "Delete task (⌫)". The app provides the keys from the command
// registry, so a hint can't disagree with the key that works. A control that runs a command is a
// `CommandButton`, which reads its tooltip's key and runs its click from the one id (ADR 101).
import { type CommandArgs, type CommandId, type KeyPlatform, type ScopedKey, formatKeys } from '@cinnabar/core';
import { inject, type InjectionKey } from 'vue';

/**
 * The formatted key of a command (its first binding), or undefined if it has none. `keys:Mod+Enter`
 * formats a key that isn't a command (the editor's own keys, Esc to close).
 */
export type KeyOf = (commandId: string) => string | undefined;

export const KEY_OF: InjectionKey<KeyOf> = Symbol('key of');

/**
 * [UI-61] The one formatter of a key shown (R-281): a written-out `keys:…` as this platform shows it, else the command's key;
 * nothing while the glyphs are hidden ([UI-86], `shown` read each time, so a caller in a computed or a template follows it).
 * The store's `keyOf` is it, which the app provides as `KEY_OF`; the stories build their own.
 */
export const keyOfFor =
  (commandKey: KeyOf, platform: KeyPlatform, shown: () => boolean): KeyOf =>
  (id) => {
    if (!shown()) return undefined;
    return id.startsWith('keys:') ? formatKeys(id.slice(5), platform) : commandKey(id);
  };

/** [UI-86] A key in the registry's notation as this platform shows it, whatever the input: Help's pages, a reference to the keys. */
export const KEY_NOTATION: InjectionKey<(keys: string) => string> = Symbol('key notation');

/** [UI-86] The `KEY_NOTATION` the app and the stories provide: never gated (`keyOfFor` is, for every other hint). */
export const helpKeysFor =
  (platform: KeyPlatform) =>
  (keys: string): string =>
    formatKeys(keys, platform);

/** [UI-86] Whether key glyphs show now (`input-mode.ts`): for a hint made only of keys, which goes with them (R-281). */
export const KEY_GLYPHS: InjectionKey<() => boolean> = Symbol('key glyphs');

/** [UI-86] Whether key glyphs show, asked by name: a hint of keys alone goes while they don't. A page with no provider shows them. */
export const useKeyGlyphs = (): (() => boolean) => inject(KEY_GLYPHS, () => () => true, true);

/** [UI-86] An input, as far as the key glyphs care: a pointer pressed (its `pointerType`), or a key. */
export type InputPress =
  | { kind: 'pointer'; pointerType: string }
  | { kind: 'key'; key: string; withModifier: boolean; composing: boolean; inTextField: boolean };

/** Keys the browser can't name, or a modifier alone: no sign of a keyboard either way. */
const NO_SIGN = new Set([
  'Unidentified',
  'Process',
  'Dead',
  'Shift',
  'Control',
  'Alt',
  'AltGraph',
  'Meta',
  'CapsLock',
  'Fn',
]);
/** Besides a character, the keys an on-screen keyboard sends while typing. */
const ON_SCREEN = new Set(['Enter', 'Backspace']);

/**
 * [UI-86] ADR 173 decision 7, D78: whether key glyphs show after `press`, given whether they showed before. A touch or pen hides
 * them; a mouse changes nothing; a key shows them, unless an on-screen keyboard could have sent it into a text field (a
 * character without ⌘, Ctrl or Alt, Enter, Backspace), or it says nothing of a keyboard (a modifier alone, a composition).
 */
export function glyphsAfter(shown: boolean, press: InputPress): boolean {
  if (press.kind === 'pointer') return press.pointerType === 'touch' || press.pointerType === 'pen' ? false : shown;
  if (press.composing || NO_SIGN.has(press.key)) return shown;
  const typed = !press.withModifier && ([...press.key].length === 1 || ON_SCREEN.has(press.key));
  return typed && press.inTextField ? shown : true;
}

/** A command's name as shown (the registry's `titleOf`): a control that runs it is labelled by it unless it says otherwise (Q77). */
export type TitleOf = (commandId: string) => string;

export const TITLE_OF: InjectionKey<TitleOf> = Symbol('title of');

/** How a control runs its command (ADR 101). */
export interface ControlRun<K extends CommandId = CommandId> {
  /** ADR 138: the command's arguments, typed by it. A control may leave out ones its command needs (a prop can't be optional by command): the command then fails, and the queue reports it like any failed command. */
  args?: CommandArgs[K];
  /** The row the control belongs to (a list row, a Trash row): selected, and the command runs on it. */
  row?: string;
  /** The view it acts on, as if that view were open (Settings → Views, ADR 104). */
  view?: string;
  /** [CMD-62] The sidebar group it acts on (Settings → Views' group panel). */
  group?: string;
  /** ADR 164: the tasks it acts on, by id or by their rows' keys, instead of the selection (a pane's field saves to the tasks it was typed for, ADR 055). */
  tasks?: readonly string[];
  /**
   * [CMD-33] ADR 242: a guarded input: which (the list's checkbox, the phone's swipe), when it happened (its event's
   * `timeStamp`), and, decision 3 of its amendment, when its target was picked if before it was handled (a swipe's
   * touch-down; else when handled). One aimed at rows that moved meanwhile is ignored.
   */
  guarded?: { input: 'checkbox' | 'swipe'; at: number; pickedAt?: number };
}

/** Runs a command by id for a control; the app provides it (its queue reports a failure, ADR 053). */
export type RunCommand = <K extends CommandId>(command: K, how: ControlRun<K>) => unknown;

export const RUN_COMMAND: InjectionKey<RunCommand> = Symbol('run command');

/** Whether a command deletes something (its `danger`, ADR 104): a control running it looks destructive. */
export type DangerOf = (commandId: string) => boolean;

export const DANGER_OF: InjectionKey<DangerOf> = Symbol('danger of');

/** A command's name, key, look and a way to run it, by one id: for `CommandButton`, `ConfirmButton` and a menu built from command ids. */
export function useCommand() {
  return {
    // A page that provides no titles (a test mounting one component) shows the id, never a word of its own.
    titleOf: inject(TITLE_OF, (): TitleOf => (id) => id, true),
    keyOf: inject(KEY_OF, () => undefined),
    run: inject(RUN_COMMAND, () => undefined),
    dangerOf: inject(DANGER_OF, () => false),
  };
}

/** "Label (key)", or just the label when there is no key. */
export const withKey = (label: string, key: string | undefined): string => (key ? `${label} (${key})` : label);

/**
 * [CMD-07] A key written in the registry's notation, as this platform shows it (`Enter` → "⏎" on
 * macOS, "Enter" elsewhere; ADR 102 decision 5): for a key shown in text, never a glyph written out.
 * Nothing while the glyphs are hidden ([UI-86]): call it in a template or a computed, so it follows them.
 */
export function useKeyText() {
  const notation = useKeyNotation();
  // ADR 165: a key a keymap declares (`keymaps.ts`), shown by its first key; never a key written out again.
  return (key: ScopedKey): string | undefined => notation(key.keys[0] as string);
}

/**
 * ADR 165: a key in the registry's notation, for the keys data declares and binds itself: a question's choice keys
 * (`ConfirmDialog.vue`). Nothing while the glyphs are hidden ([UI-86]). Signature `key-notation` holds it to its owners.
 */
export function useKeyNotation() {
  const keyOf = inject(KEY_OF, () => undefined);
  return (keys: string): string | undefined => keyOf(`keys:${keys}`);
}

/**
 * [UI-86] ADR 165: help content's `{keys:…}` (`HelpText.vue`), shown whatever the input, since Help's pages are a reference to
 * the keys. A page with no provider shows the notation. Signature `key-notation` holds it to its owners.
 */
export function useHelpKeys() {
  return inject(
    KEY_NOTATION,
    () =>
      (keys: string): string =>
        keys,
    true,
  );
}

/**
 * `hint('Cancel', VIEW_EDITOR_KEYS.cancel)` → "Cancel (Esc)": a declared key, for a control that isn't a command (the
 * editor's own keys). A command's key comes with the command, from `CommandButton`, so a command id isn't accepted here.
 */
export function useKeyHint() {
  const keyText = useKeyText();
  return (label: string, key: ScopedKey): string => withKey(label, keyText(key));
}
