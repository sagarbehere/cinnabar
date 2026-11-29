// [UI-60] [CMD-28] ADR 102 decision 6: the keys of every scope that isn't a command (the entry row, the
// row editor, a picker, a date picker…), declared here with the shortcut sheet's words. A component
// binds a handler to each id (`bindKeys` in ui), so a key it handles that isn't declared here doesn't
// type-check, and the sheet (`shortcut-sheet.ts`) lists every one.
import { ESCAPE, keyModifiers, keyName } from './registry';

/**
 * How a press matches a declared key: `exact` (the default) only as written; `shift` with or without
 * Shift; `any` with any further modifiers (Enter in a text box takes ⌘⏎ too).
 */
export type KeyMatch = 'exact' | 'shift' | 'any';

export interface ScopedKey {
  /** What the shortcut sheet says it does; keys of one keymap with the same words share a row. */
  title: string;
  /** In the registry's notation ([CMD-07]). */
  keys: readonly string[];
  match?: KeyMatch;
  /** Not one of our handlers: text that is typed (`/`, `#`), or the component's library (a calendar's arrows). */
  handledBy?: 'typing' | 'library';
  /**
   * [UI-80] ADR 144: a copy key, on the system's (`COPY_KEY`): it gives way while text is selected on the page, so the
   * selection copies itself, as anywhere (`bindKeys` in ui).
   */
  copies?: true;
}

export type Keymap = Readonly<Record<string, ScopedKey>>;

/** The ids of a keymap that a component binds a handler to. */
export type BoundId<K extends Keymap> = { [I in keyof K]: K[I] extends { handledBy: string } ? never : I }[keyof K] &
  string;

const ENTER = 'Enter';
/** ADR 149: the system's copy key; a key of ours on it is a copy key (`copies`). */
export const COPY_KEY = 'Mod+C';

/** [CMD-27] The entry row. */
export const ENTRY_ROW_KEYS = {
  finish: { title: 'In the entry row: add the task and finish', keys: [ENTER], match: 'any' },
  another: { title: 'In the entry row: add it and start another', keys: ['Shift+Enter'], match: 'any' },
  indent: { title: 'In the entry row: make it a subtask · move it out', keys: ['Tab'], match: 'any' },
  outdent: { title: 'In the entry row: make it a subtask · move it out', keys: ['Shift+Tab'], match: 'any' },
  fields: { title: 'In the entry row: choose a field · a tag', keys: ['/', '#'], handledBy: 'typing' }, // [CMD-43]
  stop: { title: 'In the entry row: stop', keys: [ESCAPE], match: 'any' },
} as const satisfies Keymap;

/** [CMD-43] The list of fields, tags and dates while typing a task (the entry row and the row editor). */
export const COMPLETION_KEYS = {
  next: { title: 'In the list of fields, tags and dates: next · previous', keys: ['ArrowDown'], match: 'any' },
  previous: { title: 'In the list of fields, tags and dates: next · previous', keys: ['ArrowUp'], match: 'any' },
  take: { title: 'In the list: take the highlighted one', keys: [ENTER], match: 'any' },
  takeTab: { title: 'In the list: take the highlighted one', keys: ['Tab'] }, // ⇧Tab goes on to the entry row
  close: { title: 'In the list: close it', keys: [ESCAPE], match: 'any' },
} as const satisfies Keymap;

/** [CMD-41] Backspace right after a part was read keeps it as text (the entry row and the row editor). */
export const KEEP_TEXT_KEYS = {
  keep: {
    title: 'Keep what was just recognized as text (in the entry row or the row editor)',
    keys: ['Backspace'],
    match: 'any',
  },
} as const satisfies Keymap;

/** [CMD-44] The row editor. */
export const ROW_EDITOR_KEYS = {
  save: { title: 'Save the title and fields', keys: [ENTER], match: 'any' },
  cancel: { title: 'Cancel', keys: [ESCAPE], match: 'any' },
} as const satisfies Keymap;

/** [UI-70] At the end of the row editor's text: the task's own fields after it. */
export const TO_FIELDS_KEYS = {
  reach: { title: 'Reach the task’s fields (at the end of the title)', keys: ['ArrowRight'] },
  removeFirst: { title: 'Remove the first field (at the end of the title)', keys: ['Delete'] },
} as const satisfies Keymap;

/** [UI-70] While one of the task's fields is highlighted. */
export const FIELD_TINT_KEYS = {
  next: { title: 'Next · previous field', keys: ['ArrowRight'], match: 'any' },
  previous: { title: 'Next · previous field', keys: ['ArrowLeft'], match: 'any' },
  remove: { title: 'Remove the field', keys: ['Backspace', 'Delete'], match: 'any' },
} as const satisfies Keymap;

/** [UI-67] ADR 102 decision 7: the view editor. */
export const VIEW_EDITOR_KEYS = {
  save: { title: 'Save the view', keys: ['Mod+Enter'] },
  cancel: { title: 'Cancel', keys: [ESCAPE], match: 'any' },
} as const satisfies Keymap;

/** [UI-47] A date picker's calendar, with a day focused. */
export const CALENDAR_KEYS = {
  previousMonth: { title: 'Previous · next month', keys: ['PageUp'], match: 'any' },
  nextMonth: { title: 'Previous · next month', keys: ['PageDown'], match: 'any' },
  weekStart: { title: 'Start · end of the week', keys: ['Home'], match: 'any' },
  weekEnd: { title: 'Start · end of the week', keys: ['End'], match: 'any' },
  day: {
    title: 'Previous · next day, week',
    keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'],
    handledBy: 'library',
  },
  pick: { title: 'Pick the day', keys: [ENTER, 'Space'], handledBy: 'library' },
} as const satisfies Keymap;

/** [CMD-57] A date's picker (a built-in date's or a date property's): its time box and *No time* (Enter there clears the time, never a click: CMD-06's keyboard). */
export const TIME_BOX_KEYS = {
  set: {
    title: 'In the time box: set the time (with the date typed above, if any); on No time, clear it',
    keys: [ENTER],
    match: 'any',
  },
} as const satisfies Keymap;

/** [PROP-13] ADR 100: the view editor's chosen chips, with one focused. */
export const CHIP_KEYS = {
  earlier: { title: 'Move the chip earlier · later', keys: ['Alt+ArrowLeft'], match: 'any' },
  later: { title: 'Move the chip earlier · later', keys: ['Alt+ArrowRight'], match: 'any' },
  remove: { title: 'Remove the chip', keys: ['Backspace', 'Delete'], match: 'any' },
} as const satisfies Keymap;

/** [CMD-13] A list to pick from: the pickers and the palette (the shared combobox). */
export const PICKER_KEYS = {
  move: { title: 'Next · previous', keys: ['ArrowDown', 'ArrowUp'], handledBy: 'library' },
  pick: { title: 'Pick the highlighted one, or the top one', keys: [ENTER], match: 'any' },
  close: { title: 'Close it', keys: [ESCAPE], match: 'any' },
} as const satisfies Keymap;

/** [TREE-11] A question; a new answer's letter is declared here, so the sheet names it. */
export const QUESTION_KEYS = {
  choose: { title: 'The highlighted answer', keys: [ENTER], match: 'shift' },
  letter: { title: 'An answer by its letter', keys: ['O', 'R'], match: 'shift' }, // R: [UI-79]'s Remove sync
  cancel: { title: 'Cancel', keys: [ESCAPE], match: 'shift' },
  exportFirst: { title: 'Export first (when erasing)', keys: ['Mod+E'] }, // [UI-93]
} as const satisfies Keymap;
/** A letter an answer of a question can have. */
export type AnswerLetter = (typeof QUESTION_KEYS.letter.keys)[number];

/** [UI-59] The quick filter's field. */
export const QUICK_FILTER_KEYS = {
  close: { title: 'In the quick filter: close it', keys: [ESCAPE], match: 'any' },
  down: { title: 'In the quick filter: go down to the list', keys: ['ArrowDown'], match: 'any' },
} as const satisfies Keymap;

/** A one-line text box that keeps what was typed on Enter: a task's title in its pane, a property's field, Settings' names. */
export const TEXT_BOX_KEYS = {
  keep: { title: 'Keep what was typed', keys: [ENTER], match: 'any' },
} as const satisfies Keymap;

/** [CMD-48] This device's name in Settings → General. */
export const DEVICE_NAME_KEYS = {
  keep: { title: 'Keep what was typed', keys: [ENTER], match: 'any' },
  putBack: { title: 'This device’s name: put back the saved one', keys: [ESCAPE], match: 'any' },
} as const satisfies Keymap;

/** [UI-23] The sync dialog (ADR 139): a page's main action, back a page (closing it from the first), the two ways by number, and a page's other actions. */
export const SYNC_DIALOG_KEYS = {
  next: { title: 'Continue · the page’s main action', keys: [ENTER], match: 'any' },
  back: { title: 'Back a page · close it from the first', keys: [ESCAPE], match: 'any' },
  down: { title: 'The next · previous way', keys: ['ArrowDown'] },
  up: { title: 'The next · previous way', keys: ['ArrowUp'] },
  first: { title: 'A way by its number', keys: ['1'] },
  second: { title: 'A way by its number', keys: ['2'] },
  copy: { title: 'Copy the recovery phrase', keys: [COPY_KEY], copies: true },
  exportFirst: { title: 'Export first (when joining)', keys: ['Mod+E'] },
} as const satisfies Keymap;

/** [UI-116] Help → Diagnostics, while it has lines: *Copy* at the key (iOS's clipboard: in the key's own handler) and *Clear*. */
export const DIAGNOSTICS_KEYS = {
  copy: { title: 'Copy the diagnostics', keys: [COPY_KEY], copies: true }, // a selection copies itself instead
  clear: { title: 'Clear the diagnostics', keys: ['Mod+Backspace'] },
} as const satisfies Keymap;

/** [UI-80] Add a device (ADR 146): on, then done; close; the code or the words. */
export const ADD_DEVICE_KEYS = {
  next: { title: 'Show the code · done', keys: [ENTER], match: 'any' },
  close: { title: 'Close it', keys: [ESCAPE], match: 'any' },
  words: { title: 'Show the words · the code', keys: ['W'] },
  copy: { title: 'Copy the code’s text, for Join on another device', keys: [COPY_KEY], copies: true }, // ADR 149; a selection copies itself instead
} as const satisfies Keymap;

/** [UI-94] The text size panel: its slider takes the arrows, Home and End as a slider does. */
export const TEXT_SIZE_KEYS = {
  size: {
    title: 'Text size: smaller · larger, by either pair of arrows; the smallest · the largest',
    keys: ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Home', 'End'],
    handledBy: 'library',
  },
  done: { title: 'Done', keys: [ENTER], match: 'any' },
  close: { title: 'Close it', keys: [ESCAPE], match: 'any' },
} as const satisfies Keymap;

/** [UI-102] The repeat builder: a row of choices or days is one Tab stop, its arrows moving within it; Repeat; Back. */
export const REPEAT_BUILDER_KEYS = {
  choose: {
    title: 'Within a row of choices or days: previous · next',
    keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'],
    handledBy: 'library',
  },
  toggle: { title: 'Choose it, or turn a day on or off', keys: ['Space'], handledBy: 'library' },
  repeat: { title: 'Repeat: set it', keys: [ENTER], match: 'any' },
  back: { title: 'Back to the repeat picker', keys: [ESCAPE], match: 'any' },
} as const satisfies Keymap;

/** [UI-77] Settings → Sync while this device syncs; ⌘C copies its text instead while some is selected. */
export const SYNC_SETTINGS_KEYS = {
  copyOwnerId: { title: 'Settings → Sync: copy the owner id', keys: [COPY_KEY], copies: true },
} as const satisfies Keymap;

/** [UI-58] [CMD-62] ADR 218 decision 4: Settings → Views moves the selected view or sidebar group, as ⌥↑ ⌥↓ move a task ([CMD-09]). */
export const VIEW_SETTINGS_KEYS = {
  moveUp: { title: 'Settings → Views: move the selected view or sidebar group up · down', keys: ['Alt+ArrowUp'] },
  moveDown: { title: 'Settings → Views: move the selected view or sidebar group up · down', keys: ['Alt+ArrowDown'] },
} as const satisfies Keymap;

/**
 * [UI-97] ADR 198: a view editor value box's list of tags or options. Nothing is highlighted until ↓ or ↑ moves into it;
 * Enter and Tab take the highlighted one, without modifiers, so ⌘⏎ still saves the view ([CMD-51]).
 */
export const VALUE_BOX_KEYS = {
  next: { title: 'In a value box’s list of tags or options: next · previous', keys: ['ArrowDown'] },
  previous: { title: 'In a value box’s list of tags or options: next · previous', keys: ['ArrowUp'] },
  take: {
    title: 'In a value box’s list: take the highlighted one (with none, Enter keeps what you typed, Tab moves on)',
    keys: [ENTER],
  },
  takeTab: {
    title: 'In a value box’s list: take the highlighted one (with none, Enter keeps what you typed, Tab moves on)',
    keys: ['Tab'],
  },
  close: { title: 'In a value box’s list: close it', keys: [ESCAPE] },
} as const satisfies Keymap;

/** [UI-19] [UI-115] While a task is dragged, or a view or a sidebar group in the sidebar. */
export const DRAG_KEYS = {
  cancel: { title: 'While dragging: cancel', keys: [ESCAPE] },
} as const satisfies Keymap;

/** Every declared keymap, by name: the shortcut sheet places each once, and only these can be bound (`ScopedKeymap`; tests check both). */
export const SCOPED_KEYMAPS = {
  ENTRY_ROW_KEYS,
  COMPLETION_KEYS,
  KEEP_TEXT_KEYS,
  ROW_EDITOR_KEYS,
  TO_FIELDS_KEYS,
  FIELD_TINT_KEYS,
  VIEW_EDITOR_KEYS,
  VALUE_BOX_KEYS,
  CALENDAR_KEYS,
  TIME_BOX_KEYS,
  CHIP_KEYS,
  PICKER_KEYS,
  QUESTION_KEYS,
  QUICK_FILTER_KEYS,
  TEXT_BOX_KEYS,
  DEVICE_NAME_KEYS,
  SYNC_DIALOG_KEYS,
  DIAGNOSTICS_KEYS,
  SYNC_SETTINGS_KEYS,
  VIEW_SETTINGS_KEYS,
  ADD_DEVICE_KEYS,
  TEXT_SIZE_KEYS,
  REPEAT_BUILDER_KEYS,
  DRAG_KEYS,
} as const;
/** A keymap a component may bind: one listed in `SCOPED_KEYMAPS`, so the sheet shows it. */
export type ScopedKeymap = (typeof SCOPED_KEYMAPS)[keyof typeof SCOPED_KEYMAPS];

/**
 * The id a press runs in a keymap, or none: a key written exactly as pressed first; otherwise, of the
 * keys whose `match` lets the press through, the one with the most modifiers of its own (so ⇧⌘⏎ in the
 * entry row is "another", ⌘⏎ is "finish"). Keys handled by typing or a library run nothing of ours.
 */
export function matchKey<K extends Keymap>(keymap: K, pressed: string): BoundId<K> | undefined {
  let best: { id: string; score: number } | undefined;
  for (const [id, k] of Object.entries(keymap)) {
    if (k.handledBy) continue;
    for (const declared of k.keys) {
      const score = declared === pressed ? Infinity : looseScore(declared, pressed, k.match ?? 'exact');
      if (score >= 0 && (!best || score > best.score)) best = { id, score };
    }
  }
  return best?.id as BoundId<K> | undefined;
}

/** How well a press matches a declared key it isn't written as: its own modifiers' count, or -1. */
function looseScore(declared: string, pressed: string, match: KeyMatch): number {
  if (match === 'exact' || keyName(declared) !== keyName(pressed)) return -1;
  const own = keyModifiers(declared);
  const all = keyModifiers(pressed);
  if (!own.every((m) => all.includes(m))) return -1;
  const extra = all.filter((m) => !own.includes(m));
  if (match === 'shift') return extra.every((m) => m === 'Shift') ? own.length : -1;
  return own.length;
}
