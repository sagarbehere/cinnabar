// [UI-61] Key hints in tooltips: "Delete task (⌫)". The app provides the keys from the command
// registry, so a hint can't disagree with the key that works.
import { inject, type InjectionKey } from 'vue';

/**
 * The formatted key of a command (its first binding), or undefined if it has none. `keys:Mod+Enter`
 * formats a key that isn't a command (the editor's own keys, Esc to close).
 */
export type KeyOf = (commandId: string) => string | undefined;

export const KEY_OF: InjectionKey<KeyOf> = Symbol('key of');

/** `hint('Delete task', 'task.delete')` → "Delete task (⌫)"; just the label when there is no key. */
export function useKeyHint() {
  const keyOf = inject(KEY_OF, () => undefined);
  return (label: string, command: string): string => {
    const key = keyOf(command);
    return key ? `${label} (${key})` : label;
  };
}
