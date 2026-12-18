// The app's shared state (ADR 112): one reactive object, made once by the store and passed to each state
// module. Outside the store it is read-only (R-19): components change it through store actions and commands.
import type {
  BusyState,
  DecodedTask,
  NotifyPermission,
  WakeEntry,
  HeldRows,
  UndoEntry,
  RepeatControls,
  RepeatSubject,
  CompleteAgain,
  SelectionSummary,
  EntryPlace,
  NewTaskPlace,
  Folds,
  ViewFold,
  KeepState,
  UpdateState,
  KeptPlace,
  OutlineItem,
  WorkingText,
  SubtasksQuestion,
  TagUsage,
  TrashItem,
  View,
  Arranged,
  SidebarMove,
  SidebarSpot,
  CodeSentence,
  ViewCount,
  QuickFilterNote,
} from '@cinnabar/core';
import type { DateField, Filter, PropId, SettingsField, Status } from '@cinnabar/filter';
import type {
  HelpPageKey,
  ListDrop,
  PreviewRow,
  PropertyUsageInfo,
  RowOwn,
  RuleCheck,
  HelpPhoneScreen,
  HelpSubpage,
  SettingsPhoneScreen,
  SettingsSection,
  SyncPage,
  AddDevicePage,
  ToastState,
  TypePreview,
  ViewEditorSession,
} from '@cinnabar/ui/logic';
import type { SyncStatus } from '@cinnabar/storage/adapter';
import { reactive, type Raw } from 'vue';
import type { OpenSourceList } from '@cinnabar/core/app-info';
import type { LeaveTo, Screen } from '../screen-keys';
import type { Target } from '../target';

/** [CMD-57] R-387: a built-in date's time box as the picker opened, read once then, so a synced change can't move what "changed" compares with. */
export interface PickerTimeBox {
  opened: string;
  /** D110: the zone the task's own time was set in, when not this device's. */
  zone?: string;
}

/** Where the pointer is during a drag: over a sidebar view (its link's box), over the list (gap and row), or elsewhere. */
export type DragPoint =
  { viewId: string; x: number; y: number } | { gap: number; hovered: number; indent: number } | null;

/** [UI-115] A view's or a group's drag in the sidebar: what it drags, where the pointer is, and the move a drop there makes. */
export interface SidebarDragState {
  item: Arranged;
  name: string;
  x: number;
  y: number;
  /** What the pointer is over; null off the views. */
  over: SidebarSpot | null;
  /** The move a drop now makes (`sidebarDrop`); null: none. */
  move: SidebarMove | null;
}

export interface DragState {
  ids: string[];
  rows: Set<string>;
  originDepth: number;
  startX: number;
  x: number;
  y: number;
  over: null | { kind: 'list'; drop: ListDrop } | { kind: 'view'; viewId: string; x: number; y: number };
  targets: Record<string, { ok: boolean; text: string }>;
  /** The last place the pointer was over: the decision recomputes `over` from it (R-153 review). */
  point?: DragPoint;
  /** Which tasks it drags is decided, in its turn (ADR 055): until then a view can't say yet whether it takes them. */
  decided?: boolean;
  /** Cancelled (Esc, the pointer lost) before its tasks were decided: the decision then does nothing. */
  cancelled?: boolean;
}

/**
 * The open picker: a built-in date's carries its time box as it opened (R-387, taken once), so one without it doesn't
 * compile (R-392); a property's values go by its id (ADR 125 decision 5), a date property's with its time box ([PROP-27]).
 */
type OpenPickerState =
  | { kind: DateField; target: Target; property?: undefined; timeBox: PickerTimeBox }
  // [CMD-57] [PROP-27] a date property's values carry its time box too, read as the picker opens
  | { kind: 'property-value'; target: Target; property?: PropId; timeBox?: PickerTimeBox | undefined }
  | { kind: Exclude<PickerKind, DateField | 'property-value'>; target: Target; property?: PropId; timeBox?: undefined };

export type PickerKind =
  | 'palette'
  | DateField
  | 'tags'
  | 'move'
  | 'property'
  | 'property-value'
  | 'pin-group'
  | 'move-group'
  | 'show-tag'
  | 'theme'
  | 'home-zone'
  | 'repeat'
  | 'group-by'
  | 'view-icon';

/**
 * [UI-17] A task that stopped matching the view, kept in place until its countdown ends: `countdown`, created or edited
 * out of it, marked with where it went and a ring; `completion`, completed or reopened out of it, drawn as it is now,
 * for a shorter time, and passed over by the selection ([CMD-33], ADR 192).
 */
export type Linger = CountdownLinger | (LingerTimes & { kind: 'completion' }) | SeriesLinger;

/**
 * [CMD-61] A repeating task completed, moved forward: drawn as it was, checked, where it was (`withHeld`), while its step
 * is in this device's history. Raw (B-87): the undo history knows its step by identity (`UndoStack.has`).
 */
interface SeriesLinger extends LingerTimes {
  kind: 'series';
  hold: Raw<SeriesHold>;
}

/** [CMD-61] What a held row draws and what ends it. */
export interface SeriesHold {
  /** The step it came from (`UndoStack.push`'s handle, on the `series` event). */
  handle: UndoEntry;
  /** The rows drawn of it, and where. */
  held: HeldRows;
  /** Their task rows as drawn, those the step completed checked: what the list draws for them (`rowData`). */
  rows: ReadonlyMap<string, DecodedTask>;
  /** Each held row's `updated_at` as the step left it; a change since (another device's, or a later command here, D161) ends the hold. */
  stamps: ReadonlyMap<string, string>;
}

/** [UI-17] [UI-42] [UI-46] A task created or edited out of the view. */
interface CountdownLinger extends LingerTimes {
  kind: 'countdown';
  /** [UI-42] Where it went, e.g. "Upcoming · Tue 29 Sep". */
  destination: string;
  /** Whether a toast already explained it (then none when the countdown ends). */
  announced?: boolean;
}

/** What every kind of linger holds. */
interface LingerTimes {
  /** When the running countdown started; null while paused (being edited). */
  startedAt: number | null;
  /** [UI-17] Where it was drawn when it started to leave (its group, its time, its sort's values), so it stays in place; none for a task not drawn then (made here, held). */
  place?: KeptPlace;
  /** [CMD-33] Its status when it started to leave. */
  status: Status;
}

/** What the state starts from: read by the store before it is made. */
interface AppStateStart {
  /** [DATA-13] ADR 188: what is collapsed, per view, on this device: read once as the app starts. */
  folds: Folds;
  today: string;
  /** [UI-22] This device's name. */
  device: string;
  /** [SYNC-19] This device's relay, as the account opened; null: local-only. */
  relay: string | null;
  /** [UI-78] Whether sync was paused here when the account opened. */
  paused: boolean;
  /** [UI-83] ADR 172: whether the window opened in the phone's arrangement. */
  phone: boolean;
  /** R-316, D96: whether the main pointer was a finger as the app opened. */
  finger: boolean;
  /** [UI-121] Whether the on-screen keyboard was up as the app opened. */
  keyboardUp: boolean;
}

/** [UI-83] [UI-87] [UI-85] The phone's part of the state: its arrangement, the bottom of its stack, the menu open, the selection mode. */
function phoneState(phone: boolean, finger: boolean, keyboardUp: boolean) {
  return {
    /** [UI-121] ADR 261: the on-screen keyboard is up (`keyboard.ts`'s measure): a phone's date picker sets its calendar aside. */
    keyboardUp,
    /** R-316, D96: the main pointer is a finger (`windowPointer`): with `phone`, what a press means (`touchFirst`). */
    finger,
    /** [UI-83] ADR 172: the phone's arrangement (the window's size, `arrangement.ts`), and the bottom of its stack: the views screen, or a view's list over it (the app opens on the list). */
    phone,
    phoneBase: 'list' as 'views' | 'list',
    /**
     * [UI-87] D67, B-67: the menu open, so Back closes it first: a task's screen's "⋯" (`task`), a row's (`row`), the
     * sidebar's or the views screen's (`view`), a Trash row's (`trash`), a view's screen's "⋯" (`list`, D79); null: none.
     */
    menu: null as 'task' | 'row' | 'view' | 'trash' | 'list' | null,
    /** [UI-83] D77: on the views screen, the view a long-press opened the menu for, without opening it; null: the open view's. */
    menuView: null as string | null,
    /** [UI-114] The sidebar group whose heading's menu is open (a right-click or a long-press on it); null: the menu is a view's. */
    menuGroup: null as string | null,
    /** [UI-85] D80, D96: on the phone or under a finger, the selection mode: a tap on a row selects it, the bar acts on the selection. */
    selecting: false,
  };
}

// eslint-disable-next-line max-lines-per-function -- the app's state as one literal, a field a line (70 lines, as eslint.arch.config.js counts, 2026-11-19; the plain lint pass, without the rule, calls this unused): split, its fields would be built in two places
export function createAppState(o: AppStateStart) {
  return reactive({
    views: [] as View[],
    groups: [] as { id: string; name: string; order_key: string }[],
    counts: {} as Record<string, ViewCount>,
    viewId: '',
    /**
     * B-87: this and the other lists of a view's or every task (`pickerTasks`, `pickerViews`, `trash.items`) are raw
     * (`markRaw`) and read-only: each is replaced whole, never changed in place, so the field's change is what is
     * tracked, and 10,000 tasks made deeply reactive cost a proxy each and the collection after them (*Move to…* on the
     * phone 614–669 ms at 4 times slower, under 130 raw).
     */
    outline: [] as Raw<readonly Readonly<OutlineItem>[]>,
    /** [UI-95] The view `outline` was read for: the list draws it only while that view is open. */
    outlineView: '',
    /** [UI-10] For each task, the open tasks below it that the view matches. */
    shownBelow: {} as Record<string, number>,
    /** [UI-43] Each group's count in a grouped view, as core counts it (`Outline.groupCounts`, R-504). */
    groupCounts: {} as Record<string, number>,
    count: 0,
    /** [UI-60] A help page in the right-hand pane (the detail pane's place), or null. */
    helpPane: null as null | 'syntax',
    /**
     * [UI-59] The quick filter while it's open: the typed text, the filter it applies (the last one
     * that parsed), and a note on how the text was read. Never stored or synced.
     */
    quick: null as null | {
      text: string;
      applied: Filter | null;
      /** What the bar says under it, and whether it offers *Syntax*: core's `quickFilterNote`. */
      note: QuickFilterNote | null;
      focus: number;
    },
    rows: new Map<string, DecodedTask>(),
    selection: [] as string[],
    /** R-319: the selection summed up from storage (`selection.ts`'s `summarize`), for the selection it was read for (`of`). */
    summary: null as null | Raw<SelectionSummary & { of: readonly string[] }>,
    anchor: null as string | null,
    /** [UI-54] ADR 212's amendment of 2026-11-23, decision 16: the row each selected task was chosen on, by task (ui's `tintedKeys`). */
    chosen: new Map<string, string>() as ReadonlyMap<string, string>,
    activeId: null as string | null,
    editingId: null as string | null,
    /** [UI-90] The text the row editor opens with in place of the title, kept while the app was hidden (ADR 175); set each time it opens (`startRename`). */
    editText: undefined as string | undefined,
    /** [UI-70] The edited task's own fields, read when the row editor opens (a refresh doesn't change them). */
    editOwn: undefined as RowOwn | undefined,
    /** [UI-31] Outline the keyboard cursor's row: after a key, not after a mouse click in the list. */
    showCursor: true,
    detailOpen: false,
    /**
     * An open picker and the target it was opened for (what is picked acts on that, ADR 055); its kind names the
     * command a pick runs (ADR 064, ADR 138); the palette runs the command picked.
     */
    picker: null as OpenPickerState | null,
    pickerTasks: [] as Raw<readonly Readonly<{ id: string; title: string }>[]>,
    /** [CMD-25] [CMD-34] R-319: the tags and options every task the picker was opened for has (`selectionSummary`'s `every`), shown checked. */
    pickerEvery: null as null | Raw<SelectionSummary['every']>,
    /** [UI-102] The tasks the repeat picker was opened for, as `tasks_v` reads them: what it suggests and previews from. */
    pickerRepeat: [] as Raw<readonly RepeatSubject[]>,
    /** [UI-102] The repeat builder, open in the picker's place: the tasks it acts on (read as `tasks_v` reads them), its controls and phrase line. */
    repeatBuilder: null as null | {
      target: Target;
      subjects: Raw<readonly RepeatSubject[]>;
      controls: RepeatControls;
      text: string;
    },
    /** [UI-88] D87: the open picker's lists are still loading; a return pressed meanwhile waits for them (review F1 of 9ec6b09). */
    pickerLoading: false,
    pickerViews: [] as Raw<readonly Readonly<View>[]>,
    /** R-11 The one tag list (`tag-list.ts`). */
    tags: [] as TagUsage[],
    toast: null as ToastState | null,
    /** [UI-92] ADR 177: whether the queue's job in its turn is slow (the runner's `busy`). */
    busy: 'idle' as BusyState,
    /** [EXP-10] ADR 182: what the job in its turn says it is doing (an import's "Importing 42 tasks…"), while it runs. */
    working: null as WorkingText | null,
    /** [DATA-13] [CMD-55] Every view's fold (ADR 188): a view's changes replace its entry; the old list for a view with none. */
    folds: { views: new Map<string, ViewFold>(o.folds.views), before: o.folds.before },
    lingering: new Map<string, Linger>(),
    /** [UI-25] ADR 187 point 4: the task the phone's sheet made last, ringed for `MADE_MARK_MS` once the sheet closed. */
    made: null as string | null,
    /**
     * [UI-55] [UI-110] ADR 239: the list's place asked from outside it: a jump to the row `to` (the active row, placed a
     * quarter down), or its top (`to` null); `n` counts the asks, so asking the same again is a new ask.
     */
    listJump: { to: null as string | null, n: 0 },
    /**
     * [CMD-27] [CMD-29] The entry row while creating tasks: the parent the new task goes under
     * (null: top level) and where among its siblings (first, last, or right after one).
     * `fallback` keeps it where it was drawn until the task it follows is in the list; if that task leaves, the row moves to its level (`entry.ts`).
     */
    entry: null as null | {
      parent: string | null;
      place: EntryPlace;
      fallback: { key: string | null; depth: number } | null;
      /** The task entered just before on this level, else the one `N` opened the row below: what Tab nests under ([CMD-27], B-170). */
      previous?: string;
      /** [UI-90] The text it opens with, kept while the app was hidden (ADR 175). */
      text?: string;
      /** [VIEW-18] ADR 212: the group it was opened in (a new top-level task's landing group, or the selected row's), whose value its task takes. */
      group?: string;
    },
    /** [CMD-29] Where a new top-level task lands in the open view (core's `newTaskPlace`), read as the entry row opens: its level's parent and date group. */
    landing: { parent: null } as NewTaskPlace,
    today: o.today,
    screen: 'list' as Screen,
    /** [UI-60] The Help screen's page. */
    helpPage: 'creating' as HelpPageKey, // [UI-60] Help opens on the page last shown, Creating tasks at first
    /** [UI-87] On the phone, which of Help's screens is on top: its list of pages, a page, or a page under it ([UI-117]); the desktop shows the page. */
    helpPhoneScreen: 'pages' as HelpPhoneScreen,
    /** [UI-117] A page under Help's page (About's *Licence*), over it; none at first and whenever Help opens a page. */
    helpSubpage: null as HelpSubpage | null,
    /** [UI-117] The licence texts *Licence* shows, loaded the first time it opens. */
    licenceTexts: null as Raw<readonly { title: string; text: string }[]> | null,
    /** [UI-117] *All open-source licences*, loaded the first time it opens. */
    openSource: null as Raw<OpenSourceList> | null,
    /** [UI-63] What the Trash holds (also the sidebar's badge, [UI-62]) and its selected row. */
    trash: { items: [] as Raw<readonly Readonly<TrashItem>[]>, selected: null as string | null },
    editor: null as null | {
      /** The draft and its state, made per opening (ADR 099); the store reads it, never copies it. */
      viewId: string | null;
      session: Raw<ViewEditorSession>;
      preview: { count: ViewCount; rows: PreviewRow[] } | null;
      check: RuleCheck | null;
      error: string | null;
      key: number;
      returnTo?: 'settings';
      /** [UI-67] What waits for "Discard": a sidebar view, a key's screen or view, a footer icon's screen (ADR 102). */
      leaving?: LeaveTo | null;
    },
    settings: {
      section: 'general' as SettingsSection,
      selectedViewsItem: null as string | null,
      selectedProperty: null as PropId | null,
      selectedBuiltin: null as SettingsField | null,
      usage: null as PropertyUsageInfo | null,
      preview: null as TypePreview | null,
      keyError: null as string | null,
      keyConfirm: null as { id: PropId; newKey: string; text: CodeSentence } | null,
      /** [UI-65] Settings → Tags (its list is `state.tags`): the selected tag, the views that mention it, a rename error. */
      selectedTag: null as string | null,
      tagViews: [] as string[],
      tagError: null as string | null,
      /** [UI-58] Why the last group name typed in Settings → Views was refused ([DATA-44]). */
      groupError: null as string | null,
      /** [UI-58] [CMD-62] A request to focus a group's name field (null: the new group's): `n` counts requests. */
      groupFocus: { id: null as string | null, n: 0 },
      /** [UI-22] [CMD-48] This device's name, why a typed one wasn't kept, and a request to focus its field (rises with each; 0 for none). */
      device: o.device,
      deviceError: null as string | null,
      deviceFocus: 0,
      /** [UI-87] D74: on the phone, which of Settings' screens is on top (the desktop shows `section` alone). */
      phoneScreen: 'sections' as SettingsPhoneScreen,
    },
    /** [TREE-11] The question "Complete … and its N open subtasks?", while it's open; `again`: the command that asked, when not task.toggleComplete (a drop, ADR 131). */
    ask: null as null | (SubtasksQuestion & { again?: CompleteAgain; target: Target }),
    /** [UI-81] A new version of the web app waits: the banner shows, or × hid it until the next launch; null otherwise. */
    update: null as UpdateState | null,
    /** [UI-81] ADR 254 decision 5: the Mac's *Check for updates* on this device; null where the app checks for none, or not read yet. */
    macUpdates: null as boolean | null,
    /** [UI-106] [UI-108] Notifications on this device (where the host offers a notifier): the switch, what the OS says, whether the plan is full, and the *Morning summary* switch (ADR 225). */
    notify: { on: false, permission: null as NotifyPermission | null, full: false, morning: true },
    /** [UI-113] The wake log as last read (Help → Diagnostics, [UI-116]); null until then. */
    wakeLog: null as WakeEntry[] | null,
    /** [UI-113] ADR 232 decision 5: this device's *Detailed timing*, as kept (read at the start). */
    detailedTiming: false,
    /** [UI-40] In a browser that can store data: whether it keeps it for good (ADR 148); null in a native app. */
    keep: null as KeepState | null,
    ...phoneState(o.phone, o.finger, o.keyboardUp),
    /** [UI-93] The question before erasing this device's data, while it's open. */
    eraseAsk: false,
    /** [UI-94] The text size panel, while it's open. */
    textSizePanel: false,
    /**
     * [UI-23] Sync on this device: its relay ([SYNC-19]; null, local-only), whether the account holds any task (the
     * empty list's hint), and the sync dialog while it's open (ADR 139): its page, the tasks joining would replace, an error.
     * [UI-76] The account's sync status as storage last reported it. [UI-78] Whether sync is paused here; [UI-79] the
     * question before removing sync, while it's open. [UI-80] Add a device's page, while it's open.
     */
    sync: {
      relay: o.relay,
      paused: o.paused,
      holdsTasks: true,
      dialog: null as null | { page: SyncPage; tasks: number; error: string | null },
      status: { state: 'none' } as SyncStatus,
      removeAsk: false,
      addDevice: null as AddDevicePage | null,
    },
    drag: null as null | DragState,
    /** [UI-115] A view or a sidebar group being dragged in the sidebar (`sidebar-drag.ts`). */
    sidebarDrag: null as null | SidebarDragState,
  });
}

export type AppState = ReturnType<typeof createAppState>;
