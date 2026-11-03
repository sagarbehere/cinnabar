// [UI-53] A text field's draft (R-79): the text follows what is stored unless it is being typed in, and
// what was typed is saved to what it was typed for (ADR 055: a task, several tasks, a property), whatever
// the field shows by the time it is saved. Every field that keeps typed text across a refresh binds one.
// [UI-90] ADR 175 decision 2: the drafts being typed in are open, so the page being hidden saves each as a blur would,
// and typing goes on: the field keeps the focus, and what is typed after the app comes back saves in turn.
import { getCurrentScope, onScopeDispose, ref, watch, type Ref } from 'vue';

export interface DraftOptions<K> {
  /** The text as stored: what the field shows while it isn't typed in. */
  source: () => string;
  /** What the text is typed for (an id, the ids). When it changes, the field starts again from its source. None: one thing, always (this device's name). */
  key?: () => K;
  /**
   * Saves the text to the key it was typed for; `false` when it wasn't saved (text that doesn't read), so
   * the same text is offered again. With it, a new key saves what was typed to the old one first; without
   * it, the field's own button saves (a rename form), and a new key drops what was typed.
   */
  save?: (text: string, key: K) => boolean | void;
  /** Whether two keys are the same (default `===`; a list of ids compares by its ids). */
  sameKey?: (a: K, b: K) => boolean;
  /** While typed in, the text takes a new source that says the same (default: never; a name, by its trimmed text). */
  sameText?: (typed: string, stored: string) => boolean;
  /**
   * [UI-53] OQ-21, R-358: whether what the text was typed for is still there (default: always). When it isn't (a task
   * another device deleted), what was typed is dropped, never saved: one rule for every field of a pane.
   */
  live?: (key: K) => boolean;
}

export interface Draft {
  text: Ref<string>;
  /** Focus: typing begins, for the key shown now. */
  start: () => void;
  /** Saves what was typed, if it changed since typing began or was last saved, to the key it was typed for. */
  save: () => void;
  /** Blur: saves, then typing ends, and the text follows its source again. */
  end: () => void;
  /** Puts back the stored text (`Esc`); typing goes on. */
  reset: () => void;
}

/** The drafts being typed in now, in every component (their `save`): typing began and hasn't ended. */
const open = new Set<() => void>();

/** [UI-90] The page is hidden: every draft being typed in is saved, as leaving its field saves it; typing goes on. */
export function saveOpenDrafts(): void {
  for (const save of open) save();
}

export function useDraft<K>(o: DraftOptions<K>): Draft {
  const sameKey = o.sameKey ?? ((a: K, b: K) => a === b);
  const keyOf = o.key ?? (() => undefined as K);
  const text = ref(o.source());
  const typing = ref<{ key: K; was: string } | null>(null) as Ref<{ key: K; was: string } | null>;
  let shown = keyOf();

  function save() {
    const t = typing.value;
    if (!t || !o.save || text.value === t.was || o.live?.(t.key) === false) return;
    if (o.save(text.value, t.key) !== false) t.was = text.value;
  }

  watch(keyOf, (key) => {
    if (sameKey(key, shown)) return;
    shown = key;
    save(); // typed for the old key: saved there, whatever is shown now
    text.value = o.source();
    if (typing.value) typing.value = { key, was: text.value };
  });
  watch(o.source, (stored) => {
    if (!typing.value || o.sameText?.(text.value, stored)) text.value = stored;
  });

  const end = () => {
    save();
    typing.value = null;
    open.delete(save);
  };
  // [UI-53] B-113: its component went while typed in (Back closed its screen, with no blur first): what was typed is saved, as
  // leaving the field saves it, and nothing of it is typed in any more
  if (getCurrentScope()) onScopeDispose(() => (typing.value ? end() : undefined));

  return {
    text,
    start: () => {
      typing.value = { key: keyOf(), was: text.value };
      open.add(save);
    },
    save,
    end,
    reset: () => {
      text.value = o.source();
      if (typing.value) typing.value.was = text.value;
    },
  };
}
