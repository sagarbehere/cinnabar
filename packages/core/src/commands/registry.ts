// The command registry: every user action is a command; shortcuts, the palette, menus and
// context menus are all built from it ([CMD-01], [CMD-03], [CMD-04], ADR 013).
import type { DrawnRow } from '../drawn';
import type { DateField, Filter, PropId, TaskKind } from '@cinnabar/filter';
import type { CoreContext } from '../context';
import type { LoadedProperties } from '../property-for-p';
import type { Schema } from '../query';
import type { CodeSentence } from '../properties';
import type { ExportFile, ImportResult } from '../export';
import type { ViewApplyResult } from '../into-view';
import type { View } from '../views';
import type { Arrangement } from '../sidebar-order';
import type { Completion } from '../tx';
import type { RepeatRemoved, RepeatSet, Skipped } from '../operations/repeats';
import type { Reopened } from '../reopened-series';
import type { QuickViewStart } from '../quick-filter';
import type { KeepState } from '../keeping';
import type { UpdateState } from '../updates';
import type { SubtasksQuestion } from './task-words';
import type { RepeatSelected } from './repeat-selected';
import type { UndoEntry, UndoStack } from './undo';
import type { ArgsOf, BareCommandId, CommandId, CompleteAgain } from './args';
import type { ThemePreference } from './theme';
import type { KeyPlatform } from '../device';

export type { ThemePreference } from './theme';

/**
 * Keys in a platform-neutral notation: modifiers joined with "+", then the key. `Mod` is ⌘ on
 * macOS and Ctrl elsewhere ([CMD-07]). Examples: "Mod+K", "Shift+N", "ArrowUp", "#".
 */
interface KeyBinding {
  keys: string;
  /** Extra condition for this binding only (e.g. Tab indents only when not editing, [CMD-12]). */
  when?: (ctx: CommandContext) => boolean;
}

/** [CMD-28] The key that acts on the innermost thing on every screen; a text field lets it through. */
export const ESCAPE = 'Escape';

/** [CMD-07] The key without its modifiers: "Shift+Enter" → "Enter", "Mod++" → "+". */
export const keyName = (keys: string): string => keys.slice(keys.lastIndexOf('+', keys.length - 2) + 1);
/** [CMD-07] A key's modifiers, as written: "Shift+Mod+Z" → ["Shift", "Mod"]. */
export const keyModifiers = (keys: string): string[] => keys.split(/\+(?!$)/).slice(0, -1);

/** What the UI does for a command: navigation, pickers, panes and questions. Commands await them. The agent has none. */
export interface UiActions {
  openPalette: () => void | Promise<void>;
  moveSelection: (delta: number, extend: boolean) => void | Promise<void>;
  openDetail: () => void | Promise<void>;
  closeDetail: () => void | Promise<void>;
  /** [CMD-50] Close the side pane (task details, several tasks, Filter syntax) and nothing else. */
  closePane: () => void | Promise<void>;
  setExpanded: (expanded: boolean) => void | Promise<void>;
  /** [CMD-55] Collapse or expand every task in the open view (ADR 188). */
  foldAll: (mode: 'collapsed' | 'expanded') => void | Promise<void>;
  /** [CMD-55] ADR 212's amendment (b): fold or unfold a group of the open view: `group`, else the selected task's. */
  foldGroup: (folded: boolean, group?: string) => void | Promise<void>;
  /** [CMD-55] ADR 212's amendment (b): select the first task of the next (1) or previous (-1) group drawn, passing folded ones. */
  toGroup: (direction: 1 | -1) => void | Promise<void>;
  startRename: () => void | Promise<void>;
  openPicker: (
    kind:
      | DateField
      | 'tags'
      | 'property'
      | 'move'
      | 'show-tag'
      | 'theme'
      | 'home-zone'
      | 'repeat'
      | 'group-by'
      | 'view-icon',
    propertyId?: PropId,
  ) => void | Promise<void>;
  /** [CMD-31] [UI-103] Select a task alone and open its details, as the palette's pick does, also when the open view doesn't show it ([UI-48]). */
  openTask: (id: string) => void | Promise<void>;
  /** [UI-66] A tag's tasks: All tasks (or the open view) quick-filtered to it. */
  showTag: (tag: string) => void | Promise<void>;
  jumpToPinnedView: (index: number) => void | Promise<void>;
  showShortcuts: () => void | Promise<void>;
  /** [UI-60] The filter syntax sheet. */
  showFilterSyntax: () => void | Promise<void>;
  /** Ask for a new task's title, then run task.new / task.newBelow / task.newSubtask with it. */
  promptNewTask: (kind: 'task' | 'below' | 'subtask') => void | Promise<void>;
  /** [CMD-24] Select every task the view shows. */
  selectAll: () => void | Promise<void>;
  /** [UI-85] Enter the selection mode, nothing selected; and leave it, emptying the selection. */
  startSelecting: () => void | Promise<void>;
  stopSelecting: () => void | Promise<void>;
  /** [UI-59] Open the quick filter for the open view. */
  openQuickFilter: () => void | Promise<void>;
  /** Open the view editor on a view (or a new one), optionally on one tab. */
  openViewEditor: (viewId: string | null, tab?: 'builder' | 'text') => void | Promise<void>;
  /** [UI-59] Open the view editor on a new view that starts from these (`savedQuickView`). */
  openNewView: (start: QuickViewStart) => void | Promise<void>;
  /** Open Settings, optionally on one section, and with a field focused ([CMD-48]: this device's name). */
  openSettings: (
    section?: 'general' | 'views' | 'properties' | 'tags' | 'data' | 'sync',
    focus?: 'device-name',
  ) => void | Promise<void>;
  /** [UI-23] Open the sync dialog, over Settings → Sync (ADR 139). */
  openSyncSetup: () => void | Promise<void>;
  /** [UI-80] Open Add a device, on its warning. */
  openAddDevice: () => void | Promise<void>;
  /** [UI-79] Ask whether to remove sync from this device. */
  askRemoveSync: () => void | Promise<void>;
  /** [UI-83] The views screen, on the phone (ADR 172): the bottom of the stack. */
  showViews: () => void | Promise<void>;
  /** [UI-87] Back, on the phone (ADR 172 decision 3): the innermost thing open closes, through the browser's history. */
  back: () => void | Promise<void>;
  /** [UI-94] Open the text size panel. */
  openTextSize: () => void | Promise<void>;
  /** [UI-93] Ask before erasing this device's data. */
  askErase: () => void | Promise<void>;
  /** [UI-58] [CMD-62] Settings → Views with a sidebar group's name field focused: that group's, or (null) a new one's. */
  editSidebarGroup: (id: string | null) => void | Promise<void>;
  /** [VIEW-05] [CMD-62] Choose a sidebar group: for "Pin as view" (`pin`), or to move the target's view to (`move`). */
  pickSidebarGroup: (purpose: 'pin' | 'move') => void | Promise<void>;
  /** [UI-63] Open the Trash. */
  openTrash: () => void | Promise<void>;
  /**
   * [TREE-11] Ask whether completing the selection completes its open subtasks too; the answer runs the
   * command that asked again with `subtasks`: `again`, or task.toggleComplete (a drop that completes, ADR 131).
   * Core words the question (`completeSubtasksQuestion`).
   */
  askCompleteSubtasks: (question: SubtasksQuestion & { again?: CompleteAgain }) => void | Promise<void>;
  /** [PROP-24] Ask before renaming a property onto a key views still use (`text` says which); the answer runs property.rename again with `confirmed`. */
  confirmKeyTakeover: (question: { id: PropId; newKey: string; text: CodeSentence }) => void | Promise<void>;
  /** [UI-60] Open the Help screen, on the page last shown. */
  openHelp: () => void | Promise<void>;
  /** [UI-117] Help → About's *Licence*: the page of the licence texts, under About. */
  openLicence: () => void | Promise<void>;
  /** [UI-117] ADR 235 decision 8: *All open-source licences*, the list made when the app was built, under About. */
  openOpenSource: () => void | Promise<void>;
  /** [UI-117] ADR 235 decision 7: one of the project's links (the build's, ADR 235 decision 5) in the browser, or mail. */
  openProjectLink: (link: 'source' | 'support' | 'website') => void | Promise<void>;
}

/** What only this device's app does for a command (R-143): sync, keeping the data, updates, the theme and text size, its label. The agent has none; the phone's app has both. */
export interface DeviceActions {
  /** [UI-23] [SYNC-19] Keep this relay on this device and sync through it. */
  startSync: (relay: string) => void | Promise<void>;
  /** [UI-78] Pause sync on this device (`true`), or resume it. */
  pauseSync: (paused: boolean) => void | Promise<void>;
  /** [UI-79] Remove sync from this device: the connection closed, the relay and the pause forgotten. */
  removeSync: () => void | Promise<void>;
  /** [UI-23] ADR 140: join the account this phrase opens, through this relay, replacing this device's. */
  joinAccount: (phrase: string, relay: string) => void | Promise<void>;
  /** [CMD-53] ADR 176: erase this device's data, starting it over with a new, empty account. */
  eraseData: () => void | Promise<void>;
  /** [UI-40] Ask the browser to keep this device's data for good (ADR 148). */
  protectData: () => void | Promise<void>;
  /** [UI-81] Hand over to the waiting version and reload onto it. */
  reloadToUpdate: () => void | Promise<void>;
  /** [UI-81] ADR 219 amendment 2: open the page the Mac app's newer release is downloaded from. */
  downloadUpdate: () => void | Promise<void>;
  /** [UI-81] Hide the update banner until the app next launches. */
  hideUpdate: () => void | Promise<void>;
  /** [UI-81] ADR 254 decision 5: the Mac app's *Check for updates* on this device, or off: off hides a banner shown, on asks at once. */
  setMacUpdates: (on: boolean) => void | Promise<void>;
  /** [UI-106] Notifications on this device, or off: on asks the OS first, and stays off when it refuses. */
  setNotify: (on: boolean) => void | Promise<void>;
  /** [UI-106] ADR 225: this device's *Morning summary* switch. */
  setMorningSummary: (on: boolean) => void | Promise<void>;
  /** [UI-113] ADR 232 decision 5: this device's *Detailed timing* switch, on or off at once. */
  setDetailedTiming: (on: boolean) => void | Promise<void>;
  /** [UI-116] *Clear*: this device's diagnostic log emptied. */
  clearDiagnostics: () => void | Promise<void>;
  /** [UI-106] Open the OS's notification settings, where a refusal is changed (System Settings on the Mac; the app's notifications page in iOS's Settings). */
  openNotifySettings: () => void | Promise<void>;
  /** [CMD-49] Set this device's theme. */
  setTheme: (theme: ThemePreference) => void | Promise<void>;
  /** [UI-94] This device's text size now, in pixels (the default when none is chosen). */
  textSize: () => number;
  /** [UI-94] [CMD-54] Keep this text size on this device; `null` forgets the choice, back to the default (ADR 184). */
  setTextSize: (size: number | null) => void | Promise<void>;
  /** [CMD-48] Name this device (`renameDevice`, which refuses a name the rule doesn't allow). */
  renameDevice: (label: string) => void | Promise<void>;
}

/**
 * [UI-104] How a step moved its series, for its toast: completed (moved on, ended or inert: the completions of the tasks
 * asked for, and the others it completed with them; [CMD-61] the step's undo `handle`, which the hold follows and
 * *Undo completion* takes back); skipped; a repeat set from the phrase `typed` ([CMD-58]); removed.
 */
export type SeriesStep =
  /** `kind`: what its words name the tasks asked for ([UI-122]: reminders are dismissed). */
  | { step: 'completed'; asked: readonly Completion[]; others: readonly string[]; kind: TaskKind; handle: UndoEntry }
  | { step: 'skipped'; skipped: readonly Skipped[] }
  | { step: 'set'; typed: string; set: readonly RepeatSet[] }
  | { step: 'removed'; removed: readonly RepeatRemoved[] }
  /** [UI-104] Reopened tasks (`label`, the step's), some of them done occurrences of a series that still repeats, its date. */
  | { step: 'reopened'; label: string; reopened: readonly Reopened[] }
  /** [UI-104] Deleted tasks (`label`, the step's), `repeating` of them series, which no longer repeat while in the Trash. */
  | { step: 'deleted'; label: string; deleted: number; repeating: number };

/** What a command tells the app after it ran (for toasts and selection). */
export type CommandEvent =
  | { type: 'undoable'; label: string }
  /** [CMD-46] An undo or redo that kept rows changed since. */
  | { type: 'kept'; step: 'undo' | 'redo'; label: string; applied: boolean; tasks: number; other: boolean }
  | { type: 'drop'; viewName: string; results: ViewApplyResult[] }
  /** ADR 229 decision 4: a step that changed nothing, and what it says so (no Undo). */
  | { type: 'unchanged'; message: string }
  /** [UI-104] ADR 204 decision 20: a step that moved a series, and how (`SeriesStep`). */
  | ({ type: 'series' } & SeriesStep)
  /** R-140: what was made says what it is: a task (shown and selected; its note says where it went) or a view (opened). */
  | { type: 'created'; kind: 'task'; id: string; note?: string }
  | { type: 'created'; kind: 'view'; id: string }
  | { type: 'created'; kind: 'group'; id: string }
  /** A property definition made (ADR 127): Settings → Properties selects it. */
  | { type: 'property-created'; id: PropId }
  | { type: 'export'; file: ExportFile }
  | ({ type: 'imported' } & ImportResult);

export interface CommandContext {
  core: CoreContext;
  undo: UndoStack;
  /** Selected task ids, in list order. */
  selection: readonly string[];
  /** The view being shown, if any. */
  view?: View;
  /**
   * [CMD-62] ADR 218 decision 9: the sidebar group acted on, as loaded (`commandGroup`): the one its heading's menu or Settings →
   * Views' selection names, else the open view's; none for a built-in view or one in Saved views.
   */
  group?: { id: string; name: string };
  /** [CMD-62] The list the person arranges in, where *Move … up* and *down* count neighbours; absent without one (the agent). */
  arrangement?: Arrangement;
  /** [CMD-08] [CMD-11] [TREE-06] The list's rows as drawn when the job was queued (ADR 166); none without a list (the agent). */
  drawn?: readonly DrawnRow[];
  /** Whether a text field is being edited. */
  editing: boolean;
  /** [VIEW-17] The task the open view follows, and where it stands. */
  branch?: { id: string; state: 'open' | 'done' | 'trash' | 'gone'; title: string };
  /** [CMD-50] Whether the side pane shows something. */
  pane?: boolean;
  /** [UI-59] The quick filter while its bar is open: what is typed, and the filter it reads as (none until one does). */
  quick?: { text: string; applied: Filter | null };
  /** [CMD-32] Present while the Trash is open: the task of its selected row, if any. */
  trash?: { selected: string | null };
  /** [UI-74] [CMD-51] `false` when the screen shows no list for ↑ ↓ to move in (Help, the view editor, Settings → General, Data and Sync). */
  list?: boolean;
  /** [UI-83] ADR 172: the window is in the phone's arrangement, its screens stacked. */
  phone?: boolean;
  /** R-316, D96: the main pointer is a finger (a phone, an iPad held in the hand). */
  finger?: boolean;
  /**
   * [CMD-18] ADR 195: whether a selected task's effective `inbox` is yes (`selectionInInbox`); absent when it isn't known
   * (a selected task not loaded, or no list: the agent).
   */
  inboxSelected?: boolean;
  /**
   * [CMD-55] ADR 212's amendment (b): whether the open list draws group headings, its view's grouping as core reads it with
   * the schema (`listGroupingOf`, R-505: a grouping by a key it can't read is none); absent without a list.
   */
  grouped?: boolean;
  /** [CMD-58] What the selected tasks hold that the repeat commands ask (`repeatSelected`); absent without a list (the agent). */
  repeatSelected?: RepeatSelected;
  /** [CMD-61] The step a held row came from, when the one task acted on is held (its undo handle); absent otherwise and without a list (the agent). */
  heldStep?: UndoEntry;
  /** [UI-85] On the phone or under a finger, the selection mode is on: a tap selects. */
  selecting?: boolean;
  /** [UI-85] The view's task list is the screen shown, with nothing over it (Settings, the Trash, a task's screen, a pane). */
  listShown?: boolean;
  /** [UI-23] This device syncs: it has a relay ([SYNC-19]). */
  syncing?: boolean;
  /** [UI-78] Sync is paused on this device. */
  syncPaused?: boolean;
  /** [UI-40] In a browser that can store data: whether it keeps it for good. Absent in a native app. */
  keepData?: KeepState;
  /** [UI-81] A new version of the web app waits: the banner shows, or × hid it. Absent otherwise, and in a native app. */
  update?: UpdateState;
  ui?: UiActions;
  device?: DeviceActions;
  /** The live properties and `P`'s binding as the screen last loaded them: what `needs` and a title ask ([CMD-07], [PROP-23]). */
  loaded: LoadedProperties;
  /** Loads the current schema (properties, titles); commands call it when they need it. */
  schema: () => Promise<Schema>;
}

/** What a command runs with: the caller's context, and `notify` for its events, which `registry.run` returns (ADR 061). */
export interface RunContext extends CommandContext {
  notify: (event: CommandEvent) => void;
}

/** [EXP-10] ADR 182: what a long command's dialog says: what it is doing, and how long it may take. */
export interface WorkingText {
  text: string;
  note: string;
}

export interface Command<Args = undefined> {
  id: CommandId;
  /** Its name; worked out from the loaded properties when it names one (`P`'s, ADR 108): read it with `commandTitle`. */
  title: string | ((loaded: LoadedProperties) => string);
  keys?: readonly KeyBinding[];
  /** Whether the command is offered and runnable right now. Defaults to always. */
  when?: (ctx: CommandContext) => boolean;
  /**
   * The data it acts on exists (ADR 108): without it the command is offered nowhere, not by its key,
   * the palette, a menu or the shortcut sheet (`P` with no property for it). Defaults to always.
   */
  needs?: (loaded: LoadedProperties) => boolean;
  /** [CMD-31] `false` keeps it out of the palette (it needs input, or it's a plain navigation key). */
  palette?: false;
  /**
   * Where it acts (ADR 064): `'stays'` on the screen it is run from (the Trash, Help); `'goes'`
   * somewhere else, and its key works on every screen ([CMD-32]); absent, on the list, which a
   * command from the Trash or Help first goes back to.
   */
  screen?: 'stays' | 'goes';
  /**
   * [UI-46] Whether a task it edits lingers when it stops matching the view (ADR 064); every `task.*` command declares
   * it. `'completion'`: it stays briefly, as it is, without a countdown ([CMD-33], ADR 192).
   */
  lingers?: boolean | 'completion' | ((args: Args) => boolean);
  /** [EXP-10] ADR 182: what a dialog says while it runs, from its arguments: a command slow enough that a person must see it started (an import). */
  working?: (args: Args) => WorkingText;
  /** It deletes something (ADR 104): a control that runs it looks destructive (`CommandButton`, `ConfirmButton`). */
  danger?: true;
  /**
   * [CMD-64] ADR 144 Amendment 1: a command that copies: the text it copies, read from the context as it is when its key, its
   * pick in the palette or its menu item is handled, never in a job (a browser refuses a later copy); null when there is
   * none. The app's dispatch copies it there and then runs the command in its turn, whose run says what happened.
   */
  copies?: (ctx: CommandContext) => string | null;
  /** Property syntax, not a method's: a method's parameters are checked both ways, so `add` couldn't hold `args` to `CommandArgs` (ADR 138, review F3). */
  run: (ctx: RunContext, args: Args) => Promise<void>;
}

// Commands with different argument types live in one registry.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- `registry.run(id, …)` checks the args by `CommandArgs`; a stored command's `run` must take them: `unknown` rejects a typed `run`, `never` can't be called
export type AnyCommand = Command<any>;

class CommandError extends Error {
  override name = 'CommandError';
}

/** Whether the data a command acts on exists among these properties (`needs`, ADR 108): the shortcut sheet asks it too. */
export const hasWhatItNeeds = (c: AnyCommand, loaded: LoadedProperties): boolean => c.needs?.(loaded) ?? true;

/** A command's name as shown (the palette, menus, the shortcut sheet, errors): `P`'s is its property's ([CMD-07]). */
export const commandTitle = (c: AnyCommand, loaded: LoadedProperties): string =>
  typeof c.title === 'string' ? c.title : c.title(loaded);

/**
 * B-36: the commands of `order` that `available` offers (the registry's availability for a target: `commandsOn`,
 * `viewCommands`), in `order`'s order: a surface's list of commands to show. Signature `command-id-list` lets a list
 * through as this call's `order`; a list that decides behaviour by id is still caught.
 */
export const offeredOf = <Id extends CommandId>(available: readonly CommandId[], order: readonly Id[]): Id[] =>
  order.filter((id) => available.includes(id));

/**
 * [UI-57] [UI-114] ADR 218: the commands of `order` a surface always shows, in that order, each with whether `available`
 * (the registry's answer) offers it now: a menu disables one it doesn't (*Move … up* at the top), where `offeredOf` leaves it out.
 */
export const shownOf = <Id extends CommandId>(
  available: readonly CommandId[],
  order: readonly Id[],
): { id: Id; offered: boolean }[] => order.map((id) => ({ id, offered: available.includes(id) }));

/** Whether a command is offered right now: its data exists and its `when` holds. */
const offered = (c: AnyCommand, ctx: CommandContext): boolean =>
  hasWhatItNeeds(c, ctx.loaded) && (c.when?.(ctx) ?? true);

/** [CMD-31] Whether the palette lists a command (when available): not one marked `palette: false`, nor the palette itself. */
const inPalette = (c: AnyCommand): boolean => c.palette !== false && c.id !== 'palette.open';

export class CommandRegistry {
  private readonly commands = new Map<string, AnyCommand>();

  /** [CMD-04] ids are unique. */
  register(command: AnyCommand): void {
    if (this.commands.has(command.id))
      throw new CommandError(`A command with id "${command.id}" is already registered.`);
    this.commands.set(command.id, command);
  }

  get(id: string): AnyCommand | undefined {
    return this.commands.get(id);
  }

  all(): AnyCommand[] {
    return [...this.commands.values()];
  }

  /** A command's name as shown, by its id (the id itself for none): `commandTitle`. */
  titleOf(id: string, loaded: LoadedProperties): string {
    const c = this.commands.get(id);
    return c ? commandTitle(c, loaded) : id;
  }

  /** [UI-61] A command's key as shown on this platform (its first binding), for tooltips, menus, the palette and hints. */
  keyOf(id: string, platform: KeyPlatform): string | undefined {
    const k = this.commands.get(id)?.keys?.[0];
    return k ? formatKeys(k.keys, platform) : undefined;
  }

  /** [ADR 104] Whether a command destroys something, so its control looks so (`danger`). */
  dangerOf(id: string): boolean {
    return this.commands.get(id)?.danger === true;
  }

  /** [EXP-10] ADR 182: what a dialog says while this command runs with these arguments; none for a command that declares nothing. */
  workingText<K extends CommandId>(id: K, ...[args]: ArgsOf<K>): WorkingText | undefined {
    return this.commands.get(id)?.working?.(args);
  }

  /** [CMD-03] What the palette offers right now. */
  available(ctx: CommandContext): AnyCommand[] {
    return this.all().filter((c) => offered(c, ctx));
  }

  /** [CMD-31] Every command the palette lists when it is available: what `forPalette` chooses from (ADR 186's sweep checks it ran each). */
  paletteCommands(): (AnyCommand & { id: BareCommandId })[] {
    return this.all().filter(inPalette) as (AnyCommand & { id: BareCommandId })[]; // `Add` gives `palette: false` to every command that needs arguments
  }

  /** [CMD-31] The commands the palette lists right now. */
  forPalette(ctx: CommandContext): (AnyCommand & { id: BareCommandId })[] {
    const listed = this.available(ctx).filter(inPalette);
    return listed as (AnyCommand & { id: BareCommandId })[]; // `Add` gives `palette: false` to every command that needs arguments
  }

  /** [CMD-03] Runs a command, refusing when its `when` is false; resolves to the events it emitted, in order (ADR 061). */
  async run<K extends CommandId>(id: K, ctx: CommandContext, ...[args]: ArgsOf<K>): Promise<CommandEvent[]> {
    const command = this.commands.get(id);
    if (!command) throw new CommandError(`Unknown command "${id}".`); // a key of CommandArgs that no module registered
    if (!offered(command, ctx))
      throw new CommandError(`“${commandTitle(command, ctx.loaded)}” isn’t available right now.`);
    const events: CommandEvent[] = [];
    await command.run({ ...ctx, notify: (e) => void events.push(e) }, args);
    return events;
  }

  /** Whether any command binds these keys (whatever its conditions); `takes`: only among these ([CMD-51]). */
  isBound(keys: string, takes: (c: AnyCommand) => boolean = () => true): boolean {
    return this.all().some((c) => takes(c) && c.keys?.some((k) => k.keys === keys));
  }

  /** The command a key press triggers, honouring each binding's own condition; `takes`: the commands the screen's keys reach ([CMD-51]). */
  commandForKeys(
    keys: string,
    ctx: CommandContext,
    takes: (c: AnyCommand) => boolean = () => true,
  ): (AnyCommand & { id: BareCommandId }) | undefined {
    const command = this.available(ctx).find(
      (c) => takes(c) && c.keys?.some((k) => k.keys === keys && (k.when?.(ctx) ?? true)),
    );
    return command as (AnyCommand & { id: BareCommandId }) | undefined; // a key passes no arguments, and `Add` gives keys only to commands that run without
  }
}

const MAC_SYMBOLS: Record<string, string> = {
  Mod: '⌘',
  Shift: '⇧',
  Alt: '⌥',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Enter: '⏎',
  Escape: 'Esc',
  Space: 'Space',
  Tab: 'Tab',
  Backspace: '⌫',
};
const OTHER_NAMES: Record<string, string> = {
  ...MAC_SYMBOLS,
  Mod: 'Ctrl',
  Shift: 'Shift',
  Alt: 'Alt',
  Enter: 'Enter',
  Backspace: 'Backspace',
};

/**
 * [CMD-07] Shows a binding for a platform: "Shift+Mod+Z" → "⇧⌘Z" on macOS, "Shift+Ctrl+Z" elsewhere;
 * "Enter" → "⏎" on macOS (ADR 102, P3). Every key the app shows is written here (ADR 102 decision 5).
 */
export function formatKeys(keys: string, platform: KeyPlatform): string {
  const parts = keys.split(/\+(?!$)/).map((p) => (platform === 'mac' ? MAC_SYMBOLS : OTHER_NAMES)[p] ?? p);
  return platform === 'mac' ? parts.join('') : parts.join('+');
}

/**
 * [CMD-64] What a command that copies says when its key, pressed behind keys typed ahead for a field, reaches its turn: a
 * copy starts only while its key is handled, so none was made. `shown`: its key as the person's glyphs show it ([UI-61]).
 */
export const notCopiedText = (shown: string | undefined): string =>
  shown === undefined ? 'Not copied: try again' : `Not copied: press ${shown} again`;

/**
 * R-316, D96: whether a press means what it means under a finger: in the phone's arrangement (where a tap opens a task,
 * so the selection mode is the way to several) or wherever the main pointer is a finger (no keys, no drag). The
 * selection mode and the row menu's moves follow it; the layout follows `phone` alone.
 */
export const touchFirst = (ctx: { phone?: boolean | undefined; finger?: boolean | undefined }): boolean =>
  ctx.phone === true || ctx.finger === true;
