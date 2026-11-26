// [CMD-27] [UI-52] The task list's entry: the new task's text, typed in a row of the list or, on the phone, in the
// quick-add sheet ([UI-25]); its keys, Enter creating the task, and its ending (Esc, Enter on empty, a press elsewhere).
// The list draws it; this keeps its text, its focus and what each key does.
import { ENTRY_ROW_KEYS, type QuickEntry, type QuickValues } from '@cinnabar/core';
import { nextTick, onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue';
import { bindKeys, enterRunsDefault, keepsKeys, useFieldKeys, useKeymap } from './keymap';
import { useEntryPressOutside } from './press-outside';
import { entryTaskOf } from './quick-entry';
import { shareTyped } from './typed';

/** [CMD-27] [UI-52] The entry row: after which row key (null: first), at what indent. */
export interface ListEntry {
  anchorKey: string | null;
  depth: number;
  placeholder: string;
  /** [UI-90] The text it opens with, kept while the app was hidden. */
  text?: string;
}

/** What the entry's field offers the list: the focus, and whether Enter is refused ([CMD-60]). */
type EntryFieldHandle = { focus: () => void; refused: boolean };
/** A task the entry creates. */
type Made = { title: string; values: QuickValues };

/** What the entry reads of the list, and tells it. */
export interface ListEntryHost {
  entry: () => ListEntry | null | undefined;
  rowCount: () => number;
  phone: () => boolean;
  tree: () => HTMLElement | undefined;
  scroller: () => HTMLElement | undefined;
  /** The phone's sheet, which holds the entry there. */
  sheet: () => { el: () => Element | null | undefined } | undefined;
  /** The entry row's key among the rows drawn, if it is drawn there. */
  rowKey: () => string | undefined;
  reveal: (key: string, row: () => Element | null) => void;
  submit: (title: string, values?: QuickValues) => void;
  indent: () => void;
  outdent: () => void;
  end: (title: string, values?: QuickValues) => void;
}

/** What the entry reads of the page (the list's elements), and does to it. */
export interface EntryPage {
  /** The entry's row as drawn in the list's scroller, for `reveal` to bring into view. */
  row: () => Element | null;
  /** In the sheet, a key on one of its buttons is the button's own (D75): Enter presses it, Tab moves on. */
  keyInText: () => boolean;
  /** Gives the list the focus. */
  focusList: () => void;
}

/** What the entry reads of the list but its elements. */
type EntryList = Omit<ListEntryHost, 'tree' | 'scroller' | 'sheet'>;

/**
 * The entry's field, in its row or the sheet (one at a time): asked for the focus, not found by its markup. Its ref is a
 * function ref, as the row is drawn in the virtual list's loop.
 */
function entryFocus() {
  const field = shallowRef<EntryFieldHandle | null>(null);
  /**
   * Whether the entry's text is still to take the focus: the row scrolled to may not be drawn yet (in a long list the
   * virtualizer draws it a frame after the scroll), so the field takes it as it is drawn.
   */
  let owed = false;
  /** Gives the entry's text the focus, wherever it is drawn; owed until it is drawn. */
  function focus() {
    owed = !field.value;
    field.value?.focus();
  }
  const keep = (el: unknown) => {
    field.value = el as EntryFieldHandle | null;
    if (owed && el) queueMicrotask(focus); // its ref is set before its row is in the page: after the whole patch
  };
  return { field, keep, focus, forget: () => void (owed = false) };
}

/** Keep the entry row focused and in view as it moves (after each new task, Tab, Shift+Tab); its text emptied as it closes. */
function followPlace(
  host: EntryList,
  page: EntryPage,
  text: Ref<string>,
  f: { focus: () => void; forget: () => void },
) {
  watch(
    () => {
      const e = host.entry();
      return e ? `${e.anchorKey}|${e.depth}|${host.rowCount()}` : null;
    },
    async (placed, was) => {
      if (placed === null) {
        text.value = '';
        f.forget();
        return;
      }
      if (was === null || was === undefined) text.value = host.entry()?.text ?? ''; // [UI-90] opened: with the text kept, if any
      await nextTick();
      const key = host.rowKey();
      if (key) host.reveal(key, page.row);
      await nextTick();
      f.focus();
    },
    { immediate: true, flush: 'post' },
  );
}

/** [CMD-27] The entry: its text, what Enter creates, its keys (`keys`, for its field) and its ending. */
export function listEntry(host: EntryList, page: EntryPage) {
  const text = ref('');
  /** [CMD-36] The entry row's text as quick entry reads it. */
  const parsed = shallowRef<QuickEntry | null>(null);
  const onParsed = (q: QuickEntry) => (parsed.value = q);
  const { field, keep: keepField, focus, forget } = entryFocus();
  /** What Enter creates: the title and fields, or null when there is nothing it may create: no title left, or [CMD-60] a repeat the write would refuse (R-435). */
  const task = () => (field.value?.refused ? null : entryTaskOf(parsed.value, text.value));
  followPlace(host, page, text, { focus, forget });
  const inText =
    <T>(run: () => T) =>
    () =>
      page.keyInText() ? run : undefined;
  /**
   * [CMD-27] The entry row's keys (ADR 102: the scope uses them up, so the same Enter never reaches the
   * list after the row has gone, where it would rename the selected task).
   */
  const keys = bindKeys(ENTRY_ROW_KEYS, {
    finish: inText(() => submit(false)),
    another: inText(() => submit(true)),
    indent: inText(host.indent),
    outdent: inText(host.outdent),
    stop: () => () => finish(null),
  });
  function submit(another: boolean) {
    const made = task();
    // [CMD-36] [CMD-60] Text with nothing left for a title, or a refused repeat, creates nothing; the summary line says why.
    if (text.value.trim() && !made) return;
    // ADR 026: Enter creates the task and finishes (`finish` empties the row); Shift+Enter creates it and opens the next row.
    if (!made || !another) return finish(made);
    text.value = '';
    host.submit(made.title, made.values);
    focus(); // [UI-25] the next title, from the sheet's button too, where no row is added to refocus it
  }
  /**
   * Ends the entry (keeping a typed title as a task). The list takes the focus back at once, so a key
   * pressed right after lands on the list, not in the row that is about to go.
   */
  function finish(made: Made | null) {
    text.value = '';
    page.focusList();
    host.end(made?.title ?? '', made?.values);
  }
  /** A click outside the entry row ends the entry, keeping a typed title. */
  function endOutside() {
    const made = task();
    text.value = '';
    host.end(made?.title ?? '', made?.values);
  }
  return { text, onParsed, task, keepField, submit, keys, endOutside };
}

export function useListEntry(host: ListEntryHost) {
  /** Where the entry is drawn: the sheet on the phone, else its row in the list. */
  const box = () => host.sheet()?.el() ?? host.tree()?.querySelector('.entry');
  const entry = listEntry(host, {
    row: () => host.scroller()?.querySelector('.entry') ?? null,
    keyInText: () => enterRunsDefault(box(), null),
    focusList: () => host.tree()?.focus(),
  });
  onBeforeUnmount(shareTyped('entry', () => entry.text.value)); // [UI-90] kept if the app is hidden mid-entry (empty while no entry is open)
  useFieldKeys('entry', box, entry.keys);
  // [UI-25] While the sheet is up, a key its field and buttons leave (Enter or Tab on a button) is theirs, never the list's
  // behind it, which would rename or indent the selected task: kept below the entry's own scope.
  useKeymap(keepsKeys('field'), () => host.phone() && !!host.entry());
  useEntryPressOutside(() => host.entry() !== null && host.entry() !== undefined, host.phone, entry.endOutside);
  const { text, onParsed, task, keepField, submit } = entry;
  return { text, onParsed, task, keepField, submit };
}
