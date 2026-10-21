// [UI-61] Key hints in tooltips: "Delete task (⌫)". The app provides the keys from the command
// registry, so a hint can't disagree with the key that works. A control that runs a command is a
// `CommandButton`, which reads its tooltip's key and runs its click from the one id (ADR 101).
import type { CommandArgs, CommandId, KeyPlatform, ScopedKey } from '@cinnabar/core';
import { formatKeys } from '@cinnabar/core';
import { inject, type InjectionKey } from 'vue';

/**
 * The formatted key of a command (its first binding), or undefined if it has none. `keys:Mod+Enter`
 * formats a key that isn't a command (the editor's own keys, Esc to close).
 */
export type KeyOf = (commandId: string) => string | undefined;

export const KEY_OF: InjectionKey<KeyOf> = Symbol('key of');

/** [UI-61] The `KEY_OF` the app and the stories provide: a written-out `keys:…` as this platform shows it, else the command's key. */
export const keyOfFor = (commandKey: KeyOf, platform: KeyPlatform): KeyOf => (id) => (id.startsWith('keys:') ? formatKeys(id.slice(5), platform) : commandKey(id));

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
  /** ADR 164: the tasks it acts on, by id or by their rows' keys, instead of the selection (a pane's field saves to the tasks it was typed for, ADR 055). */
  tasks?: readonly string[];
  /** [CMD-33] Where the click was, for the list checkbox's guard against a row that slid under the pointer. */
  guardAt?: { x: number; y: number };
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
    keyOf: inject(KEY_OF, () => undefined), run: inject(RUN_COMMAND, () => undefined), dangerOf: inject(DANGER_OF, () => false),
  };
}

/** "Label (key)", or just the label when there is no key. */
export const withKey = (label: string, key: string | undefined): string => (key ? `${label} (${key})` : label);

/**
 * [CMD-07] A key written in the registry's notation, as this platform shows it (`Enter` → "⏎" on
 * macOS, "Enter" elsewhere; ADR 102 decision 5): for a key shown in text, never a glyph written out.
 */
export function useKeyText() {
  const notation = useKeyNotation();
  // ADR 165: a key a keymap declares (`keymaps.ts`), shown by its first key; never a key written out again.
  return (key: ScopedKey): string => notation(key.keys[0] as string);
}

/**
 * ADR 165: a key in the registry's notation, for the keys data declares and binds itself: help content's `{keys:…}`
 * (`HelpText.vue`) and a question's choice keys (`ConfirmDialog.vue`). Signature `key-notation` holds it to those.
 */
export function useKeyNotation() {
  const keyOf = inject(KEY_OF, () => undefined);
  // Both providers (the app, the stories' setup) format every `keys:` id; a page without one shows the notation.
  return (keys: string): string => keyOf(`keys:${keys}`) ?? keys;
}

/**
 * `hint('Cancel', VIEW_EDITOR_KEYS.cancel)` → "Cancel (Esc)": a declared key, for a control that isn't a command (the
 * editor's own keys). A command's key comes with the command, from `CommandButton`, so a command id isn't accepted here.
 */
export function useKeyHint() {
  const keyText = useKeyText();
  return (label: string, key: ScopedKey): string => withKey(label, keyText(key));
}
