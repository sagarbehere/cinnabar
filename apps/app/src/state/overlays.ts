// [CMD-28] What can be open over the list, innermost first: the one list Esc's order, the keys a queued key
// was typed for, and the keys App.vue holds are read from (R-146, Q73). A new dialog or pane is one entry here.
import type { KeyLayer } from '@cinnabar/ui/logic';
import { closeRowEditor } from './row-editor';
import { selectNothing } from './selection';

/** The part of the store's state the overlays are open in. */
export interface OverlayState {
  screen: string;
  editor: { leaving?: unknown } | null;
  sync: { dialog: unknown; addDevice: unknown; removeAsk: boolean; relay: string | null };
  eraseAsk: boolean;
  textSizePanel: boolean;
  ask: unknown;
  picker: unknown;
  /** [UI-102] The repeat builder, in its picker's place: the tasks it was opened for, as read. */
  repeatBuilder: { target: unknown; subjects: unknown } | null;
  pickerRepeat?: unknown;
  editingId: string | null;
  /** [UI-90] The text the row editor opened with, while it is open. */
  editText?: string | undefined;
  entry: unknown;
  detailOpen: boolean;
  helpPane: unknown;
  selecting: boolean;
  selection: readonly string[];
  anchor: string | null;
}

export interface Overlay {
  name: string;
  isOpen: (s: OverlayState) => boolean;
  /** What a queued Esc does to it: Cancel for a question, closing for the rest. */
  close: (s: OverlayState, closeScreen: () => void) => void;
  /** [CMD-28] A key queued before it opened was typed for it: no shortcut at its turn. */
  takesTyped: boolean;
  /** [CMD-28] B-58 (D63): a text field, which takes a character typed for it before it had the focus; a question drops it. */
  field?: true;
  /**
   * The layer App.vue holds the keys on while the state says it is open, before its component has drawn: below
   * the component's own (`dialog`), so its keymap answers first, whatever order the two were pushed in. A picker and
   * the row editor hold theirs while drawn (App.vue).
   */
  holds?: KeyLayer;
}

/**
 * [UI-102] [CMD-28] The builder's *Back* (and Esc, queued or not): the repeat picker again in its place, for the same tasks
 * as the builder read them, so nothing is read and nothing waits for the queue (review F3, F9 of 11bf749).
 */
export function builderBack(s: OverlayState): void {
  const b = s.repeatBuilder;
  if (!b) return;
  s.pickerRepeat = b.subjects;
  s.picker = { kind: 'repeat', target: b.target };
  s.repeatBuilder = null;
}

/** A screen in the list's place: Back over the view editor asks first (`phone-history.ts`, [UI-67]). */
export const SCREEN_OVERLAY: Overlay = {
  name: 'screen',
  isOpen: (s) => s.screen !== 'list',
  close: (_, closeScreen) => closeScreen(),
  takesTyped: false,
};

/** Innermost first: a question over everything, a picker over a screen, a screen over the list's own. */
export const OVERLAYS: readonly Overlay[] = [
  // [UI-67] over the view editor; Esc keeps editing
  {
    name: 'discard question',
    isOpen: (s) => s.editor?.leaving != null,
    close: (s) => void (s.editor && (s.editor.leaving = null)),
    takesTyped: true,
    holds: 'question',
  },
  {
    name: 'erase question',
    isOpen: (s) => s.eraseAsk,
    close: (s) => void (s.eraseAsk = false),
    takesTyped: true,
    holds: 'question',
  }, // [UI-93]
  {
    name: 'remove-sync question',
    isOpen: (s) => s.sync.removeAsk,
    close: (s) => void (s.sync.removeAsk = false),
    takesTyped: true,
    holds: 'question',
  }, // [UI-79]
  {
    name: 'add a device',
    isOpen: (s) => s.sync.addDevice !== null && s.sync.relay !== null,
    close: (s) => void (s.sync.addDevice = null),
    takesTyped: true,
    holds: 'question',
  }, // [UI-80]
  {
    name: 'sync dialog',
    isOpen: (s) => s.sync.dialog !== null,
    close: (s) => void (s.sync.dialog = null),
    takesTyped: true,
    holds: 'question',
  }, // [UI-23]
  {
    name: 'text size panel',
    isOpen: (s) => s.textSizePanel,
    close: (s) => void (s.textSizePanel = false),
    takesTyped: true,
    holds: 'question',
  }, // [UI-94]
  { name: 'question', isOpen: (s) => !!s.ask, close: (s) => void (s.ask = null), takesTyped: true, holds: 'question' }, // [TREE-11] its Cancel
  { name: 'repeat builder', isOpen: (s) => !!s.repeatBuilder, close: builderBack, takesTyped: true, holds: 'question' }, // [UI-102] Esc goes back to its picker
  { name: 'picker', isOpen: (s) => !!s.picker, close: (s) => void (s.picker = null), takesTyped: true, field: true },
  // [CMD-32] the Trash; Help, Settings or the editor a queued key opened
  SCREEN_OVERLAY,
  { name: 'row editor', isOpen: (s) => s.editingId !== null, close: closeRowEditor, takesTyped: true, field: true },
  { name: 'entry row', isOpen: (s) => !!s.entry, close: (s) => void (s.entry = null), takesTyped: true, field: true },
  { name: 'detail pane', isOpen: (s) => s.detailOpen, close: (s) => void (s.detailOpen = false), takesTyped: false },
  { name: "Help's pane", isOpen: (s) => !!s.helpPane, close: (s) => void (s.helpPane = null), takesTyped: false },
  // [UI-85] D80: the selection mode, after *More*'s screen (the detail pane's): leaving it empties the selection
  { name: 'selection mode', isOpen: (s) => s.selecting, close: selectNothing, takesTyped: false },
];

/**
 * [UI-110] [CMD-51] What goes before a view or task opens from outside the list (`openFromOutside`; R-441, review F2 of
 * c18cad5): every question, dialog and picker over a screen or the list, closed as a queued Esc closes it, innermost
 * first. The view editor's discard question is `leaveEditor`'s; what belongs to the list (the entry, the row editor, the
 * panes, the selection mode) stays for the view that opens (B-144).
 */
export const ABOVE_THE_SCREEN: readonly Overlay[] = OVERLAYS.slice(0, OVERLAYS.indexOf(SCREEN_OVERLAY)).filter(
  (o) => o.name !== 'discard question',
);

export function closeAboveScreen(s: OverlayState, closeScreen: () => void): void {
  for (const o of ABOVE_THE_SCREEN) if (o.isOpen(s)) o.close(s, closeScreen);
}

/** The innermost overlay open, if any. */
export const innermost = (s: OverlayState): Overlay | undefined => OVERLAYS.find((o) => o.isOpen(s));

/** [CMD-28] The innermost open overlay that takes typed keys (a question, a picker, the row editor, the entry row), if any. */
export const typingOverlay = (s: OverlayState): Overlay | undefined =>
  OVERLAYS.find((o) => o.takesTyped && o.isOpen(s));

/**
 * [CMD-28] Whether something that takes typed keys is open: a key or a Save queued before it opened was meant for it.
 * [CMD-32] R-266: it has the keys, so the focus too (a question or dialog keeps the focus it took as it opened; a picker;
 * the row editor; the entry row); the list takes the focus back when this lets go, as it does when it is shown again
 * (App.vue's one watch). Not the quick filter: it stays open while the list has the keys (↓ from its field, a tag shown),
 * and its field, while it has the focus, keeps it as any field does (review F1 of 55f5359). One fact, one name (R-278).
 */
export const typingOverlayOpen = (s: OverlayState): boolean => typingOverlay(s) !== undefined;
