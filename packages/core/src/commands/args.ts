// ADR 138: each command's arguments, by its id: the one list `add`, the registry's `run` and the app's `run`
// are typed from. `undefined` among them: the command can run without (a key, the palette, a menu; [CMD-31]).
import type { ChipField, FlagField, InheritableField, PropId, TaskKind } from '@cinnabar/filter';
import type { Changed } from '../changed';
import type { TimeFormat } from '../clock';
import type { NewProperty, PropertyEdit } from '../operations/properties';
import type { PropertyDef } from '../query';
import type { QuickValues } from '../quick-entry';
import type { Weekday } from '../repeat-rule';
import type { RowEdit } from '../row-edit';
import type { SidebarSpot } from '../sidebar-drop';
import type { DropPlacement, SubtaskChoice } from '../tasks';
import type { ViewInput, ViewPatch } from '../views';
import type { ThemePreference } from './theme';
import type { GroupBy } from '../grouping';

/**
 * [CMD-44] The row editor's save, a diff (`rowEditOf`, ADR 138 decision 2); or the title alone (the detail pane's, decision 6),
 * which can carry nothing else.
 */
export type RowSave = Changed<RowEdit> | { title: string; values?: never; clear?: never };
/**
 * Setting a date field: the date (null clears it), or none to open its picker. [CMD-21] Its time only when the person typed or
 * picked one (Q-N): a date alone keeps the task's own time and zone. A time alone keeps each task's own date; one without a date of its own
 * gets today's ([DATA-47]). [CMD-57] No time alone (`{ time: null }`, the time box's *No time*) clears each task's time and keeps its date.
 */
type DateArgs = { date: string | null; time?: string | null } | { time: string | null } | undefined;
/**
 * Setting a property picked in a pane or a picker, by its id (ADR 125 decision 5, ADR 138): a value or a toggled option;
 * the id alone opens its values' picker, none the properties'.
 */
type PropertyArgs = { id: PropId; value: unknown } | { id: PropId; toggle: string } | { id: PropId } | undefined;

export interface CommandArgs {
  'palette.open': undefined;
  'task.new':
    | {
        title: string;
        position?: 'first' | 'last';
        values?: QuickValues;
        /** [VIEW-18] ADR 212: the group the entry row is drawn in. */ group?: string;
      }
    | undefined;
  'task.newBelow':
    | {
        title: string;
        values?: QuickValues;
        /** [VIEW-18] ADR 212: the group the entry row is drawn in. */ group?: string;
      }
    | undefined;
  'task.newSubtask':
    | {
        title: string;
        position?: 'first' | 'last';
        values?: QuickValues;
        /** [VIEW-18] ADR 212: the group the entry row is drawn in. */ group?: string;
      }
    | undefined;
  'selection.down': undefined;
  'selection.up': undefined;
  'selection.extendDown': undefined;
  'selection.extendUp': undefined;
  'task.rename': RowSave | undefined;
  'detail.open': undefined;
  'detail.close': undefined;
  'pane.close': undefined;
  'task.indent': undefined;
  'task.outdent': undefined;
  'task.moveUp': undefined;
  'task.moveDown': undefined;
  'tree.expand': undefined;
  'tree.collapse': undefined;
  'view.collapseAll': undefined;
  'view.expandAll': undefined;
  /** [CMD-55] ADR 212's amendment (b): a heading's own group (its click), else the selected task's. */
  'view.foldGroup': { group: string } | undefined;
  'view.unfoldGroup': { group: string } | undefined;
  'selection.nextGroup': undefined;
  'selection.previousGroup': undefined;
  'task.toggleComplete': { subtasks?: SubtaskChoice } | undefined;
  'task.moveTo': { task: string | null } | { view: string; subtasks?: SubtaskChoice } | undefined;
  'task.setDoDate': DateArgs;
  'task.setDueDate': DateArgs;
  'task.setDeadline': DateArgs;
  'task.setTags': { toggle: string } | { add: readonly string[] } | undefined; // never a whole list (R-174)
  'task.setRepeat': { phrase: string } | undefined; // [CMD-58] a phrase read for each task ([DATA-53]); none opens the picker
  'task.skipOccurrence': undefined;
  'task.removeRepeat': undefined;
  'task.openSeries': undefined;
  'task.undoCompletion': undefined; // [CMD-61] the held row's step, from the context
  'task.setPriority': undefined; // [CMD-07] opens its property's values; the pick sets them by id (`task.setProperty`)
  'task.setProperty': PropertyArgs;
  'task.setNotes': { notes: string };
  'task.delete': undefined;
  'selection.all': undefined;
  'selection.start': undefined;
  'selection.done': undefined;
  'view.editFilter': undefined;
  'view.quickFilter': undefined;
  'view.showViews': undefined;
  'app.back': undefined;
  'task.markProcessed': undefined;
  'task.inboxYes': undefined;
  'task.inboxNo': undefined;
  'task.inboxFollow': undefined;
  'task.somedayYes': undefined;
  'task.somedayNo': undefined;
  'task.somedayFollow': undefined;
  'task.setFlag': { field: FlagField; value: boolean | null };
  'task.toggleKind': undefined;
  'task.setKind': { kind: TaskKind };
  'task.copyLink': undefined;
  'view.jump.1': undefined;
  'view.jump.2': undefined;
  'view.jump.3': undefined;
  'view.jump.4': undefined;
  'view.jump.5': undefined;
  'view.jump.6': undefined;
  'view.jump.7': undefined;
  'view.jump.8': undefined;
  'view.jump.9': undefined;
  'view.edit': undefined;
  'view.new': undefined;
  'view.saveQuickFilter': undefined;
  'view.save': { id: string; view: Changed<ViewPatch> } | { id?: undefined; view: ViewInput };
  'view.delete': undefined;
  'view.reset': undefined;
  /** [UI-04] ADR 212's amendment, point 11: none opens *Group this view by*; a grouping sets the open view's at once. */
  'view.groupBy': { group_by: GroupBy } | undefined;
  /** [VIEW-01] ADR 228: the icon's name, from the picker the command opens without one. */
  'view.setIcon': { icon: string } | undefined;
  'view.restoreBuiltins': undefined;
  'view.unpin': undefined;
  'view.pin': undefined;
  'task.pinAsView': { groupId: string | null } | undefined;
  /** [CMD-62] None opens Settings → Views' new group field ([UI-58]); a name makes the group. */
  'group.create': { name: string } | undefined;
  /** [CMD-62] None opens the group's panel, its name field focused ([UI-58]); a name renames it. */
  'group.rename': { name: string } | undefined;
  /** [CMD-62] ADR 218: arranging the sidebar, on the group or view the target names. */
  'group.moveUp': undefined;
  'group.moveDown': undefined;
  'group.delete': undefined;
  'view.moveUp': undefined;
  'view.moveDown': undefined;
  /** [CMD-62] None opens the sidebar-group picker; a group (null: "Saved views") moves the view there, last. */
  'view.moveToGroup': { group: string | null } | undefined;
  /** [UI-115] A view, or a sidebar group, dropped on a spot of the sidebar: the place `sidebarDrop` decides. */
  'view.dropInSidebar': { spot: SidebarSpot };
  'group.dropInSidebar': { spot: SidebarSpot };
  /** [TREE-06] ADR 212: dropped on a choice property's group heading: the value only. */
  'task.dropOnGroup': { taskIds: string[]; group: string };
  'task.dropOnTask': {
    taskIds: string[];
    targetId: string;
    placement: DropPlacement;
    /** [VIEW-18] ADR 212: the group the drop line is in, a choice property's option ('' none). */ group?: string;
  };
  'tag.show': { tag: string } | undefined;
  'tag.rename': { from: string; to: string; merge?: boolean };
  'tag.delete': { tag: string };
  'settings.open': undefined;
  'settings.setInherited': { field: InheritableField; inherited: boolean };
  'settings.setBuiltinChip': { field: ChipField; chip: boolean };
  'property.setP': { id: PropId; on: boolean };
  'settings.setWeekStart': { day: number };
  'settings.setWorkday': { day: Weekday; workday: boolean };
  'settings.setTimeFormat': { format: TimeFormat };
  'settings.setMorningTime': { time: string };
  'settings.setHomeTimeZone': { zone: string } | undefined;
  'settings.notifyOn': undefined;
  'settings.notifyOff': undefined;
  'settings.morningSummaryOn': undefined;
  'settings.morningSummaryOff': undefined;
  'settings.macUpdatesOn': undefined;
  'settings.macUpdatesOff': undefined;
  'settings.detailedTimingOn': undefined;
  'settings.detailedTimingOff': undefined;
  'help.clearDiagnostics': undefined;
  'settings.notifySettings': undefined;
  'settings.setTheme': { theme: ThemePreference } | undefined;
  'settings.textSize': { size: number | null } | undefined;
  'settings.largerText': undefined;
  'settings.smallerText': undefined;
  'settings.renameDevice': { label: string } | undefined;
  'data.export': undefined;
  'data.protect': undefined;
  'data.erase': { confirmed: true } | undefined;
  'app.update': undefined;
  'app.downloadUpdate': undefined;
  'app.hideUpdate': undefined;
  'sync.setUp': undefined;
  'sync.status': undefined;
  'sync.pause': undefined;
  'sync.addDevice': undefined;
  'sync.resume': undefined;
  'sync.remove': { confirmed: true } | undefined;
  'sync.start': { relay: string };
  'sync.join': { phrase: string; relay: string };
  'data.import': { text: string; mode: 'empty' | 'merge' };
  'edit.undo': { version: number } | undefined;
  'edit.redo': undefined;
  'trash.open': undefined;
  'trash.restore': undefined;
  'view.restoreTask': undefined;
  'trash.purge': undefined;
  'trash.empty': undefined;
  'help.open': undefined;
  'help.shortcuts': undefined;
  'help.filterSyntax': undefined;
  'help.licence': undefined;
  'help.openSource': undefined;
  'help.source': undefined;
  'help.support': undefined;
  'help.website': undefined;
  'property.create': Omit<NewProperty, 'key' | 'name'> & Partial<Pick<NewProperty, 'key' | 'name'>>;
  'property.update': { id: PropId; edit: PropertyEdit };
  'property.rename': { id: PropId; newKey: string; confirmed?: boolean };
  'property.changeType': { id: PropId; type: PropertyDef['type']; convert?: boolean };
  'property.delete': { id: PropId };
}

export type CommandId = keyof CommandArgs;
/**
 * The commands that can run without arguments: what a key, the palette, a menu item or a control with no arguments
 * may name (decision 4). `Add` keeps keys and the palette to these.
 */
export type BareCommandId = { [K in CommandId]: undefined extends CommandArgs[K] ? K : never }[CommandId];
/** [TREE-11] ADR 131: a drop into a view that completes asks about open subtasks; the answer runs it again with them. */
export type CompleteAgain = { command: 'task.moveTo'; args: { view: string } };
/**
 * What a call passes after the id: the arguments, which may be left out only when every command `K` names runs
 * without (`[K]`: a union of ids isn't split, so one command that needs its arguments makes them needed).
 */
export type ArgsOf<K extends CommandId> = [K] extends [BareCommandId]
  ? SameArgs<K> extends true
    ? [args?: CommandArgs[K]]
    : [args?: undefined] // ids alike, or run with none
  : SameArgs<K> extends true
    ? [args: CommandArgs[K]]
    : never;
/**
 * Whether every command `K` names takes the same arguments (a union of ids: the three date commands do). One whose
 * arguments differ can't be passed together with another's: a call names one command, or several alike (review F1).
 */
type SameArgs<K extends CommandId> = false extends {
  [M in K]: [CommandArgs[K]] extends [CommandArgs[M]] ? true : false;
}[K]
  ? false
  : true;
/** The arguments a call naming `K` may pass: `K`'s, when every command it names takes the same; else none (a bare union) or nothing. */
export type ArgsFor<K extends CommandId> =
  SameArgs<K> extends true ? CommandArgs[K] : [K] extends [BareCommandId] ? undefined : never;
/** `ArgsOf`, then one more optional parameter of a caller's own (the app's target, a test's context). */
export type ArgsThen<K extends CommandId, T> = [K] extends [BareCommandId]
  ? SameArgs<K> extends true
    ? [args?: CommandArgs[K], then?: T]
    : [args?: undefined, then?: T]
  : SameArgs<K> extends true
    ? [args: CommandArgs[K], then?: T]
    : never;
