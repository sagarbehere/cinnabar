// [CMD-43] [UI-97] The one completion list under a text box (ADR 198 decision 5): its rows and item ids, and its behaviour
// (`useCompletionList`): the highlight, kept in sight as the keys move it; the list placed under what it completes and
// placed again as what is shown moves; a taken item written into the text, the caret after it. Each box (the entry's
// EntryField, a view editor's ValueBox) keeps what it decides: what is offered, where the list hangs, its keys.
import { valueBoxCompletion, type ValueBox } from '@cinnabar/core';
import type { SchemaContext } from '@cinnabar/filter';
import { nextTick, ref, watch, type Ref } from 'vue';
import { followShown, shownFrom, useShownPadding, type ShownBox } from './keyboard-inset';
import { listPlacement, type ListPlacementInput } from './list-placement';
import { tokenPx } from './row-height';

/** An item of a completion list. `insert` replaces the word being completed. */
export interface CompletionRow {
  id: string;
  label: string;
  /** Shown on the right: the field's kind. */
  hint?: string;
  insert: string;
  /** Starts the "Your properties" group. */
  group?: string;
}
export interface CompletionList {
  /** The word being completed: [start, end) in the text. */
  start: number;
  end: number;
  items: CompletionRow[];
}

/** How many items a list shows. */
export const COMPLETION_LIMIT = 12;

/** [CMD-43] [UI-97] A completion list item's id, for the text box's aria-activedescendant: CompletionList draws it so. */
export const completionItemId = (listId: string, index: number) => `${listId}-item-${index}`;

/** [UI-97] ADR 198: what a view editor's value box offers for the item being typed, as list rows (the first 12). */
export function valueBoxCompletionAt(
  box: ValueBox,
  text: string,
  caret: number,
  lists: { schema: SchemaContext; tags: readonly string[] },
): CompletionList | null {
  const c = valueBoxCompletion(box, text, caret, lists);
  return (
    c && {
      start: c.start,
      end: c.end,
      items: c.items.slice(0, COMPLETION_LIMIT).map((i) => ({ id: i.id, label: i.label, insert: i.insert })),
    }
  );
}

/** What a box tells its completion list. */
export interface CompletionBox {
  /** The list's id (each item's is `completionItemId(listId, i)`). */
  listId: string;
  completion: () => CompletionList | null;
  input: () => HTMLInputElement | HTMLTextAreaElement | null;
  text: () => string;
  /** Where the list hangs: the left of what it completes, and the line it must not cover. Null: not placed yet. */
  anchor: () => { left: number; row: { top: number; bottom: number } } | null;
  /** Whatever else moves the anchor (the entry's own scroll). */
  moves?: () => unknown;
  /** The highlight when the items change: the first (the entry's Enter takes it) or none (a value box's, ADR 198 decision 3). */
  startAt: 0 | -1;
  /** The text after the taken item, as the box keeps it (the entry drops the space its insert already ends with). */
  rest?: (after: string) => string;
  /** Writes the text with the item taken. */
  write: (text: string) => void;
  /** After the text is written, before the caret is put back (a value box's list closes until the text changes). */
  taken?: () => void;
  /** Reads the caret again, once it is back in the box. */
  syncCaret: () => void;
}

/** Where a box's list is drawn; `maxHeight` null before it is first placed. */
export interface ListPosition {
  left: number;
  top: number;
  maxHeight: number | null;
}

/** What a completion list reads of the page, and does to it. */
export interface CompletionHost {
  /** Brings the drawn item with this id into sight, at its nearest edge. */
  reveal: (id: string) => void;
  /** Calls `moved` whenever what is shown moves, but for a scroll `ignore` says is its own; returns how to stop. */
  follow: (moved: () => void, ignore: (target: EventTarget | null) => boolean) => () => void;
  /** What is shown: below the top inset, above the on-screen keyboard (reactive: placing again as it moves). */
  shown: () => ShownBox;
  /** The drawn list's height for its content, its width, and its tokens' sizes. */
  measure: (el: HTMLElement) => Pick<ListPlacementInput, 'contentHeight' | 'width' | 'edge' | 'tallest' | 'gap'>;
}

/** The page's: the item found by its id, the visual viewport and the window followed, the list's tokens read from it. */
function pageHost(): CompletionHost {
  const shown = useShownPadding(); // [UI-88] R-303: the placed popovers' reading of what is shown, below the top inset
  return {
    reveal: (id) => document.getElementById(id)?.scrollIntoView({ block: 'nearest' }),
    follow: (moved, ignore) => followShown(window.visualViewport, moved, { win: window, ignore }),
    shown: () => shownFrom(shown(), document.documentElement), // B-71: above the on-screen keyboard, below the top inset
    measure: (el) => ({
      contentHeight: el.scrollHeight,
      width: el.offsetWidth, // as drawn, its widest its token's
      edge: tokenPx('--overlay-edge', el),
      tallest: tokenPx('--completion-max-height', el),
      gap: tokenPx('--completion-row-gap', el),
    }),
  };
}

/** Where a box's list goes: under what it completes, placed again as what is shown moves. */
function listPosition(box: CompletionBox, list: Ref<{ el: HTMLElement | null } | null>, host: CompletionHost) {
  const position = ref<ListPosition>({ left: 0, top: 0, maxHeight: null }); // its tallest the token's until placed
  /**
   * R-275: while the list is open, the visual viewport moving (the keyboard opening or closing, iOS scrolling to the box)
   * places it again, and so does anything around the box scrolling (the phone's sheet, taller than its room), but the list's own.
   */
  const moved = ref(0);
  watch(
    () => box.completion() !== null,
    (open, _, onCleanup) => {
      if (!open) return;
      const ignore = (target: EventTarget | null) => !!list.value?.el?.contains(target as Node); // the list's own scroll
      onCleanup(host.follow(() => moved.value++, ignore));
    },
    { immediate: true },
  );
  /** Under what it completes; above that line when there's more room there (`listPlacement`). */
  watch(
    [box.completion, moved, host.shown, box.moves ?? (() => 0)],
    async () => {
      if (!box.completion()) return;
      await nextTick();
      const at = box.anchor();
      if (!at) return;
      const el = list.value?.el;
      if (!el) return; // drawn with its completion, so measured here; nothing to place before
      position.value = listPlacement({ anchorLeft: at.left, row: at.row, viewport: host.shown(), ...host.measure(el) });
    },
    { flush: 'post' },
  );
  return position;
}

/** [CMD-43] [UI-97] A box's completion list: the highlight (`active`), where the list goes (`position`), moving and taking. */
export function completionList(box: CompletionBox, host: CompletionHost) {
  const active = ref<number>(box.startAt);
  /**
   * The highlighted item kept in sight as a key moves it or the list changes; never as the pointer moves it, under the
   * pointer already (B-89's class). Revealed on the key path, not by `chosenByPointer` as the task list and the Trash do:
   * every change of the highlight is the box's own, so the paths that reveal are known here (R-346).
   */
  const reveals = ref(0);
  watch(reveals, async () => {
    await nextTick();
    host.reveal(completionItemId(box.listId, active.value));
  });
  watch(
    () =>
      box
        .completion()
        ?.items.map((i) => i.id)
        .join('|'),
    () => {
      active.value = box.startAt;
      reveals.value++;
    },
  );

  const list = ref<{ el: HTMLElement | null } | null>(null);
  const position = listPosition(box, list, host);

  /** ↓ or ↑: the next or previous item, round the ends; from none, the first or the last. */
  const move = (by: number) => {
    const n = box.completion()?.items.length ?? 0;
    if (n === 0) return;
    active.value = active.value < 0 ? (by > 0 ? 0 : n - 1) : (active.value + by + n) % n;
    reveals.value++;
  };
  const highlighted = (): CompletionRow | undefined =>
    active.value >= 0 ? box.completion()?.items[active.value] : undefined;

  /** The item replaces what is completed; the caret goes after it, in the box (a click or a tap may have taken the focus). */
  async function take(item: CompletionRow) {
    const c = box.completion();
    if (!c) return;
    const text = box.text();
    const at = c.start + item.insert.length;
    box.write(text.slice(0, c.start) + item.insert + (box.rest ?? ((s: string) => s))(text.slice(c.end)));
    box.taken?.();
    await nextTick();
    const el = box.input();
    el?.focus();
    el?.setSelectionRange(at, at);
    box.syncCaret();
  }

  return { active, list, position, move, highlighted, take };
}

/** [CMD-43] [UI-97] A box's completion list on the page. */
export const useCompletionList = (box: CompletionBox) => completionList(box, pageHost());
