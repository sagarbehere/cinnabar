// [UI-53] A text field's draft (R-79): the text follows what is stored unless it is being typed in, and
// what was typed is saved to what it was typed for (ADR 055: a task, several tasks, a property), whatever
// the field shows by the time it is saved. Every field that keeps typed text across a refresh binds one.
import { ref, watch, type Ref } from 'vue';

export interface DraftOptions<K> {
  /** The text as stored: what the field shows while it isn't typed in. */
  source: () => string;
  /** What the text is typed for (an id, the ids). When it changes, the field starts again from its source. */
  key: () => K;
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
}

export interface Draft<K> {
  text: Ref<string>;
  /** Typing has begun (the field has the focus), and for which key. */
  typing: Readonly<Ref<{ readonly key: K } | null>>;
  /** Focus: typing begins, for the key shown now. */
  start: () => void;
  /** Saves what was typed, if it changed since typing began or was last saved, to the key it was typed for. */
  save: () => void;
  /** Blur: saves, then typing ends, and the text follows its source again. */
  end: () => void;
  /** Puts back the stored text (`Esc`); typing goes on. */
  reset: () => void;
}

export function useDraft<K>(o: DraftOptions<K>): Draft<K> {
  const sameKey = o.sameKey ?? ((a: K, b: K) => a === b);
  const text = ref(o.source());
  const typing = ref<{ key: K; was: string } | null>(null) as Ref<{ key: K; was: string } | null>;
  let shown = o.key();

  function save() {
    const t = typing.value;
    if (!t || !o.save || text.value === t.was) return;
    if (o.save(text.value, t.key) !== false) t.was = text.value;
  }

  watch(o.key, (key) => {
    if (sameKey(key, shown)) return;
    shown = key;
    save(); // typed for the old key: saved there, whatever is shown now
    text.value = o.source();
    if (typing.value) typing.value = { key, was: text.value };
  });
  watch(o.source, (stored) => {
    if (!typing.value || o.sameText?.(text.value, stored)) text.value = stored;
  });

  return {
    text,
    typing,
    start: () => void (typing.value = { key: o.key(), was: text.value }),
    save,
    end: () => {
      save();
      typing.value = null;
    },
    reset: () => {
      text.value = o.source();
      if (typing.value) typing.value.was = text.value;
    },
  };
}
