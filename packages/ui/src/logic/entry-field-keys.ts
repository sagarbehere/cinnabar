// [CMD-41] [CMD-43] [UI-70] The entry field's own keys (ADR 102): the task's own fields (tints) while one is highlighted,
// the completion list while it is open, and Backspace right after a part was read. The field keeps the state; these
// only read and change it.
import { COMPLETION_KEYS, ESCAPE, FIELD_TINT_KEYS, KEEP_TEXT_KEYS, keyName, TO_FIELDS_KEYS } from '@cinnabar/core';
import type { Ref } from 'vue';
import type { CompletionRow } from './completion-list';
import { bindKeys, chooseKeys, everyKey, firstOf, useFieldKeys, type DeclaredKeys } from './keymap';

/** A part of the text: [start, end). */
type Span = { start: number; end: number };

/** What the keys read and change of the field. */
export interface EntryFieldKeyed {
  input: () => HTMLInputElement | HTMLTextAreaElement | null;
  text: () => string;
  /** The highlighted tint, or -1: the caret is in the text. */
  ownAt: Ref<number>;
  /** How many of the task's own fields are left. */
  ownCount: () => number;
  removeOwn: (i: number) => void;
  caretToEnd: () => void;
  /** The completion list closed until the text changes. */
  dismissed: Ref<boolean>;
  completionOpen: () => boolean;
  list: {
    move: (by: number) => void;
    highlighted: () => CompletionRow | undefined;
    take: (item: CompletionRow) => Promise<void>;
  };
  /** [CMD-41] A part recognised by the last edit, while the caret is still at its end. */
  fresh: () => Span | null;
  keepAsText: (span: Span) => void;
}

/** What each of the field's keys does now: the tints', the completion list's or the text's, by the field's state. */
export function entryFieldKeys(f: EntryFieldKeyed): DeclaredKeys {
  const { ownAt } = f;
  /** [UI-70] While a tint is highlighted (`FIELD_TINT_KEYS`): Right and Left move, Backspace or Delete remove it. */
  const tintKeys = bindKeys(FIELD_TINT_KEYS, {
    next: () => () => (ownAt.value = Math.min(ownAt.value + 1, f.ownCount() - 1)),
    previous: () => () => {
      ownAt.value -= 1;
      if (ownAt.value < 0) f.caretToEnd();
    },
    remove: () => () => f.removeOwn(ownAt.value),
  });
  /**
   * [UI-70] Any other key with a tint highlighted closes it: Enter, Esc and Tab go on to save, cancel or leave as usual (not
   * to a completion list at the end of the text); the rest go back to the end of the text and on to it.
   */
  const closeTint = everyKey((keys) => {
    const name = keyName(keys);
    ownAt.value = -1;
    if (name === 'Enter' || name === ESCAPE || name === 'Tab') f.dismissed.value = true;
    else f.caretToEnd();
    const then = fieldKeys(keys); // the same press, now in the text: a completion list there takes it
    return then ? then() : false;
  });
  /** The caret at the end of the text, with the task's own fields after it. */
  const beforeTints = () => {
    const el = f.input();
    const end = f.text().length;
    return f.ownCount() > 0 && el?.selectionStart === end && el.selectionEnd === end;
  };
  /** [UI-70] Past the end of the text: the tints (even with a completion list open). */
  const toFieldKeys = bindKeys(TO_FIELDS_KEYS, {
    reach: () => (beforeTints() ? () => (ownAt.value = 0) : undefined),
    removeFirst: () => (beforeTints() ? () => f.removeOwn(0) : undefined),
  });
  /** [CMD-43] The completion list's keys, while it is open. */
  const take = () => () => {
    const item = f.list.highlighted();
    return item ? f.list.take(item) : undefined; // the dispatcher reports a failure after the press (R-121)
  };
  const completionKeys = bindKeys(COMPLETION_KEYS, {
    next: () => () => f.list.move(1),
    previous: () => () => f.list.move(-1),
    take,
    takeTab: take,
    close: () => () => (f.dismissed.value = true),
  });
  /** [CMD-41] Backspace right after a part was read keeps it as text. */
  const keepTextKeys = bindKeys(KEEP_TEXT_KEYS, {
    keep: () => {
      const s = f.fresh();
      const el = f.input();
      return s && el?.selectionStart === s.end && el.selectionEnd === s.end ? () => f.keepAsText(s) : undefined;
    },
  });
  const onTint = firstOf(tintKeys, closeTint);
  const inListText = firstOf(toFieldKeys, completionKeys);
  const inText = firstOf(toFieldKeys, keepTextKeys);
  const fieldKeys = chooseKeys(() => (ownAt.value >= 0 ? onTint : f.completionOpen() ? inListText : inText));
  return fieldKeys;
}

/** Binds the field's keys to its input. */
export function useEntryFieldKeys(f: EntryFieldKeyed) {
  useFieldKeys('entry-field', f.input, entryFieldKeys(f));
}
