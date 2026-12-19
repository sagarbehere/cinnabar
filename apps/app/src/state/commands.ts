// The command runner (ADR 112): what a command acts on (ADR 055) and the context it gets, running one
// inside a job, and the entry points that queue one: a click's or a control's, a key's ([CMD-28],
// [CMD-51]), a form's (ADR 053).
import type { ProblemOf } from '../errors';
import type { PropId } from '@cinnabar/filter';
import {
  EXPORT_DONE,
  EXPORT_NOT_SAVED,
  exportFileName,
  isLiveTask,
  listGroupingOf,
  loadSchema,
  NOTHING_LOADED,
  notCopiedText,
  repeatSelected,
  commandGroup,
  selectionInInbox,
  toastFor,
  toastWordsFor,
  viewBranch,
  type ArgsFor,
  type ArgsOf,
  type CommandId,
  type CommandContext,
  type CommandEvent,
  type CommandRegistry,
  type CoreContext,
  type DeviceActions,
  type DrawnRow,
  type Schema,
  type UiActions,
  type UndoStack,
  type View,
} from '@cinnabar/core';
import { taskOfKey, type createToasts } from '@cinnabar/ui/logic';
import { StorageWriteError } from '@cinnabar/storage/adapter';
import type { ComputedRef, ShallowRef } from 'vue';
import type { ChangeTracker } from '../changes';
import { BURST_START, keyTurn, type FieldKeyAhead } from '../escape';
import { createCommandCopies } from './copy-now';
import { heldStepOf } from './held';
import { typingOverlay } from './overlays';
import { shownScreen } from './phone-stack';
import {
  commandJob,
  type CommandJob,
  type Created,
  type JobRun,
  type RunHow,
  type RunRest,
  type Runner,
} from '../runner';
import { listFirst, screenTakes } from '../screen-keys';
import type { Saved } from '../download';
import { onRows, pinTarget, type Target } from '../target';
import type { AppState } from './app-state';
import type { EntryRow } from './entry-place';
import type { Watched } from './linger';

/**
 * R-112: the schema a command reads, as core's contract promises: the current one. The last refresh's
 * copy is reused only while no change has come since that refresh (a counter, §4 rule 5); otherwise,
 * as when a property was renamed on another device and its refresh waits behind this job, it is loaded.
 */
export const currentSchema = (
  changes: Pick<ChangeTracker, 'upToDate'>,
  cached: Schema | null,
  load: () => Promise<Schema>,
): Promise<Schema> => (changes.upToDate() && cached ? Promise.resolve(cached) : load());

export interface CommandDeps {
  state: AppState;
  core: CoreContext;
  registry: CommandRegistry;
  undo: UndoStack;
  schema: ShallowRef<Schema | null>;
  view: ComputedRef<View | undefined>;
  /** [CMD-08] The list's rows as drawn (ADR 166). */
  listRows: ComputedRef<readonly DrawnRow[]>;
  enqueue: Runner['enqueue'];
  settled: Runner['settled'];
  within: Runner['within'];
  changes: Pick<ChangeTracker, 'catchUp' | 'upToDate'>;
  toasts: Pick<ReturnType<typeof createToasts>, 'show' | 'historyMoved'>;
  /** [UI-73] What a failed command says. */
  problemOf: ProblemOf;
  /** [EXP-01] [UI-91] Saves the export's file (`saveFile`): whether it was saved, the dialog or sheet closed, or nothing could be saved (`unsaved`). */
  download: ((name: string, text: string) => Promise<Saved>) | undefined;
  /** [CMD-28] Whether a text field has the focus. */
  textFocused: () => boolean;
  /**
   * [CMD-28] B-58: types a character, or acts by a key (B-95), in the field a key before it opened, once it has the focus
   * (`type-ahead.ts`); a key's dispatch goes through `within`, the runner's, so what it queues runs in its turn (B-160).
   */
  typeAhead: (
    what: { text: string } | { press: FieldKeyAhead },
    within: (dispatch: () => void) => Promise<void>,
  ) => Promise<void>;
  /** [CMD-50] Whether the side pane shows something. */
  paneShown: () => boolean;
  /** [CMD-51] Closes the screen in the list's place. */
  closeScreen: () => void;
  /** [UI-46] [UI-42] Lingering: which tasks a command may edit out of the view, and what follows. */
  lingering: {
    /** Before a command runs on `tasks`: the tasks it may take out of the view, and how they linger. */
    watch: (id: string, args: unknown, tasks: readonly string[]) => Watched | null;
    lingerIfLeft: (watched: Watched, events: readonly CommandEvent[]) => Promise<void>;
    lingerIfElsewhere: (id: string, note?: string) => Promise<void>;
  };
  openView: (id: string) => Promise<void>;
  selectNow: (idOrKey: string, mode: 'replace' | 'extend' | 'toggle') => void;
  /** [UI-85] Leaves the selection mode, emptying the selection. */
  stopSelecting: () => void;
  loadRows: (ids: readonly string[]) => Promise<void>;
  /** [CMD-19] Opens a collapsed parent to show a new subtask: every copy of it drawn (`folding.ts`). */
  openParent: (id: string) => Promise<void> | undefined;
  /** [CMD-64] Writes text to the clipboard: a command that copies starts it while its key or click is handled (ADR 144). */
  copy: (text: string) => Promise<void>;
  /** [UI-61] A command's key as shown, in the person's glyphs. */
  keyOf: (id: string) => string | undefined;
}

/**
 * ADR 159 decision 2: what commands reach in the modules built after them, which run commands themselves: the UI
 * a command calls, and what follows a command elsewhere. Given once, by `connect`, when the store is built.
 */
export interface CommandsAbove {
  /** The UI actions a command calls, for its pinned target (ADR 055). */
  ui: (t: Target) => UiActions;
  /** R-143: what only this device's app does for a command (sync, keeping, updates, theme, label). */
  device: DeviceActions;
  /** [PROP-03] A property was made (`property.create`): Settings → Properties selects it (ADR 127). */
  propertyCreated: (id: PropId) => Promise<void>;
  /** [UI-58] A sidebar group was made (`group.create`): Settings → Views selects it while it shows. */
  groupCreated: (id: string) => Promise<void>;
  /** [UI-74] Whether the open Settings section is a list with a cursor. */
  settingsList: () => boolean;
  /** [CMD-28] How many times `F` opened or refocused the quick filter. */
  quickFocus: () => number;
  /** [CMD-29] The entry row's step after its task is created. */
  followCreated: (id: string, entry: EntryRow) => void;
}

type Above = () => CommandsAbove;

/** [UI-85] The view's list is the screen shown with nothing over it: the phone's pane is a screen over the list, the desktop's is beside it (review F3 of da621b1). */
const listShown = (state: Pick<AppState, 'phone'>, shown: string, paneShown: () => boolean): boolean =>
  shown === 'list' && !(state.phone && paneShown());

/**
 * The target's view, and ([CMD-62] ADR 218 decision 9) the sidebar group a command acts on (the target's, else its view's, as
 * loaded: none once gone) and the list it arranges in, the sidebar's or Settings → Views', over the views and groups loaded.
 */
function arrangingOn(
  t: Target,
  state: Pick<AppState, 'views' | 'groups'>,
): Pick<CommandContext, 'view' | 'group' | 'arrangement'> {
  const group = commandGroup(t, state.groups);
  return {
    ...(t.view ? { view: t.view } : {}),
    ...(group ? { group: { id: group.id, name: group.name } } : {}),
    arrangement: { in: t.arranging, views: state.views, groups: state.groups },
  };
}

/** What a command acts on (ADR 055), and the context it gets from that target only. */
function targets(d: CommandDeps, above: Above) {
  const { state } = d;
  /**
   * What a command would act on now: called when a job is queued, or by a key at its turn (ADR 055). [UI-83] On the
   * phone's views screen, as under a screen, no selection or row: the list isn't shown (`shownScreen`, R-253).
   */
  const now = (): Target =>
    pinTarget(
      {
        screen: shownScreen(state, d.paneShown),
        selection: state.selection,
        activeId: state.activeId,
        trash: state.trash,
      },
      d.view.value,
      d.listRows.value,
    );
  /** The target of something that belongs to these rows (row keys or task ids). */
  const on = (keys: readonly string[]): Target => onRows(now(), keys, taskOfKey);
  const isEditing = () => state.editingId !== null || d.textFocused();

  /** [CMD-61] The step the one task acted on came from, when its row is held. */
  const heldStepIn = (selection: readonly string[]) => {
    const [only] = selection;
    const heldStep = selection.length === 1 && only !== undefined ? heldStepOf(state.lingering, only) : undefined;
    return heldStep ? { heldStep } : {};
  };
  /** A command's context, from its pinned target only (ADR 055). */
  const context = (t: Target): CommandContext => {
    const branch = t.view && d.schema.value ? viewBranch(d.schema.value, t.view) : null; // [VIEW-17]
    const shown = shownScreen(state, d.paneShown);
    const inbox = selectionInInbox(t.selection, (id) => state.rows.get(id)); // [CMD-18] ADR 195: from the rows loaded
    return {
      core: d.core,
      undo: d.undo,
      selection: t.selection, // [CMD-32] none while the Trash is open: the list's selection isn't what it acts on
      ...(t.drawn ? { drawn: t.drawn } : {}), // [CMD-08] ADR 166: none without the list, so core takes the stored order
      ...arrangingOn(t, state), // its view, group and list
      ...(branch ? { branch } : {}),
      editing: isEditing(),
      pane: d.paneShown(), // [CMD-50]
      ...(state.quick ? { quick: { text: state.quick.text, applied: state.quick.applied } } : {}), // [UI-59]
      phone: state.phone, // [UI-83] ADR 172
      finger: state.finger, // R-316, D96
      selecting: state.selecting, // [UI-85]
      ...(inbox === undefined ? {} : { inboxSelected: inbox }),
      ...groupedIn(t.view, d.schema.value), // [CMD-55] R-505
      ...heldStepIn(t.selection), // [CMD-61] the held row's step: *Undo completion* takes it back
      repeatSelected: repeatSelected(
        t.selection,
        (id) => state.rows.get(id),
        (id) => d.schema.value !== null && isLiveTask(d.schema.value, id),
      ), // [UI-103] the series, while live // [CMD-58] from the rows loaded, as the Inbox's
      listShown: listShown(state, shown, d.paneShown), // [UI-85]
      syncing: state.sync.relay !== null, // [UI-23]
      syncPaused: state.sync.paused, // [UI-78]
      ...(state.keep ? { keepData: state.keep } : {}), // [UI-40]
      ...(state.update ? { update: state.update } : {}), // [UI-81]
      // [UI-74] [CMD-51] [UI-83] none on the phone's views screen, where the list isn't shown (R-253)
      list: shown === 'list' || shown === 'trash' || (shown === 'settings' && above().settingsList()),
      ...(t.trash ? { trash: t.trash } : {}), // [CMD-32]
      ui: above().ui(t),
      device: above().device,
      loaded: d.schema.value ?? NOTHING_LOADED, // [CMD-07] `P` is offered only for a loaded property
      schema: () => currentSchema(d.changes, d.schema.value, () => loadSchema(d.core)),
    };
  };
  return { now, on, context };
}

/**
 * [UI-91] The export's file saved, not awaited (a Save dialog stays open as long as the person likes, and the queue goes
 * on): said only once saved; closed unsaved, nothing; a share sheet that didn't open with no download behind it, that
 * nothing was saved; a write that failed, as the command's error ([UI-73]).
 */
function saveExport(d: Pick<CommandDeps, 'download' | 'toasts' | 'problemOf'>, name: string, text: string) {
  d.download?.(name, text).then(
    (saved) => {
      if (saved !== 'closed') d.toasts.show(saved === 'saved' ? EXPORT_DONE : EXPORT_NOT_SAVED);
    },
    (error: unknown) => d.toasts.show(d.problemOf(error, 'data.export')),
  );
}

/** After a command's refresh, what it made shown: a view opened, a task shown and selected, a property selected. */
function madeShown(d: CommandDeps, above: Above) {
  const { state } = d;

  /** After a task or view was created: open the view, or show and select the task (not one typed in the entry row, [CMD-27]). */
  async function showCreated(created: Created, fromEntry: boolean) {
    switch (
      created.kind // R-140: by what the event says was made, not by whether the loaded views hold it yet
    ) {
      case 'view':
        return d.openView(created.id); // a new or pinned view
      case 'task':
        return showTask(created, fromEntry);
      case 'group':
        return above().groupCreated(created.id); // [UI-58] selected in Settings → Views; [VIEW-05] B-39: else the pin that follows opens its view
      default:
        return created satisfies never; // a new kind of thing made doesn't compile until it has its case
    }
  }
  async function showTask(created: Extract<CommandEvent, { type: 'created'; kind: 'task' }>, fromEntry: boolean) {
    await d.lingering.lingerIfElsewhere(created.id, created.note);
    await d.loadRows([created.id]);
    // [CMD-19] A collapsed parent opens to show its new subtask.
    const parent = state.rows.get(created.id)?.parent_id;
    const opened = parent ? d.openParent(parent) : undefined;
    if (!fromEntry) d.selectNow(created.id, 'replace');
    await opened;
  }

  /** After the refresh: a task made is shown ([UI-42]), a property made is selected in Settings (ADR 127). */
  async function showMade(events: readonly CommandEvent[], fromEntry: boolean) {
    const created = createdOf(events);
    if (created) await showCreated(created, fromEntry);
    const property = events.find((e) => e.type === 'property-created');
    if (property?.type === 'property-created') await above().propertyCreated(property.id);
  }
  return showMade;
}

/** Running one command inside a job: its toast or file, its lingering tasks, the task or view it created. */
function running(d: CommandDeps, context: (t: Target) => CommandContext, above: Above) {
  const { state } = d;

  /** What a command's events show: its toast, and the file for an export ([EXP-01]). */
  function showEvents(events: readonly CommandEvent[]) {
    const t = toastFor(events, toastWordsFor(d.core.clock, d.schema.value));
    if (t) d.toasts.show(t.message, t.undo ? 'Undo' : undefined);
    const exported = events.find((e) => e.type === 'export');
    if (exported?.type === 'export') saveExport(d, exportFileName(state.today), JSON.stringify(exported.file, null, 2)); // [EXP-01] indented, for people to read (the owner, 2026-11-08)
  }

  const showMade = madeShown(d, above);

  /**
   * Runs a command inside a job, on its pinned target (ADR 055); with `rethrow`, a form gets the error
   * instead of a toast. `entry`: the entry row as it was when the title was submitted ([CMD-27]). What it made, when
   * it made something, for a job that acts on it next (B-39).
   */
  async function runNowCreated<K extends CommandId>(id: K, how: RunHow<K>): Promise<Created | undefined> {
    const { args, target } = how;
    if (listFirst(state.screen, d.registry.get(id), how.by ?? 'control')) d.closeScreen(); // [CMD-51] a command for the list shows it first
    const watched = d.lingering.watch(id, args, target.selection);
    const viewBefore = state.viewId;
    state.working = d.registry.workingText(id, ...([args] as ArgsOf<K>)) ?? null; // [EXP-10] ADR 182: from its turn until it ends
    try {
      const before = d.undo.version; // not nextUndo: two commands in a row can share a label
      const events = await d.registry.run(id, context(target), ...([args] as ArgsOf<K>)); // `how.args` is typed by `RunHow<K>`, which TypeScript can't relate to `ArgsOf<K>`
      showEvents(events);
      if (watched?.ids.length && state.viewId === viewBefore && d.undo.version !== before)
        await d.lingering.lingerIfLeft(watched, events); // [UI-46] [CMD-33] [CMD-61]
      const created = createdOf(events);
      if (created?.kind === 'task' && how.entry) above().followCreated(created.id, how.entry); // [CMD-29] before the refresh draws the new row
      await d.changes.catchUp(); // ADR 057: the command's own write was signalled before it resolved
      await showMade(events, !!how.entry);
      endModeIfActed(d, target, before);
      return created;
    } catch (e) {
      if (how.rethrow || e instanceof StorageWriteError) throw e; // [UI-73] storage's failure is the queue's banner, not a toast (Q72)
      d.toasts.show(d.problemOf(e, id)); // [UI-73]
      return undefined; // its toast says why
    } finally {
      d.toasts.historyMoved(); // [UI-72] a toast whose Undo no longer applies goes: also after a failed undo, whose step is off the history (review F1 of e836f54)
      state.working = null;
    }
  }
  return { runNowCreated };
}

/** [UI-85] R-290: a command on the selection bar's target that changed data is the bar's act: the mode ends with it. */
function endModeIfActed(d: Pick<CommandDeps, 'undo' | 'stopSelecting'>, target: Target, versionBefore: number) {
  if (target.endsMode && d.undo.version !== versionBefore) d.stopSelecting();
}

/** What a command's events say it made, if anything. */
const createdOf = (events: readonly CommandEvent[]): Created | undefined =>
  events.find((e): e is Created => e.type === 'created');

/** [CMD-55] R-505: whether the open list draws group headings, its view's grouping as core reads it; absent without a view. */
const groupedIn = (view: View | undefined, schema: Schema | null): { grouped?: boolean } =>
  view && schema ? { grouped: listGroupingOf(view, schema.filter) !== undefined } : {};

/** [CMD-28] A key press queued, resolved to a command at its turn; characters typed ahead for a field wait theirs. */
function keyRunning(
  d: CommandDeps,
  above: Above,
  t: Pick<ReturnType<typeof targets>, 'now' | 'context'> & { copies: ReturnType<typeof createCommandCopies> },
  runNow: JobRun,
) {
  const { state } = d;
  const { now, context, copies } = t;
  let typedWaiting = 0; // characters typed ahead, still waiting their turn (a field's, or shortcuts if none opens)
  let burst = BURST_START; // [CMD-28] the keys behind characters typed ahead, as their turns left it
  /** [CMD-28] B-95: whether characters typed ahead for a field wait their turn; a key pressed in that field meanwhile waits behind them. */
  const typingAhead = (): boolean => typedWaiting > 0;

  /**
   * Queues a key press. It is resolved to a command when its turn comes, against the state the
   * earlier keys left behind (a queued ↓ changes what Enter means). `text`: the character it types, which goes
   * into a field a key before it opened ([CMD-28], B-58).
   */
  function runKey(keys: string, text?: string, o: { fromField?: boolean } = {}): Promise<void> {
    const quickAtPress = above().quickFocus(); // the quick filter's field as this key was pressed
    const behindTyped = typedWaiting > 0; // behind characters typed ahead for a field: one burst with them
    const fromField = o.fromField ? { pressedIn: typingOverlay(state) } : undefined; // B-192: the field's overlay as pressed
    if (text === undefined && !behindTyped && !fromField) {
      const target = now(); // ADR 144 Amendment 1: a command that copies reads what it copies as the key is pressed
      const copying = copies.key(keys, target, screenTakes(shownScreen(state, d.paneShown), keys));
      if (copying) return copying;
    }
    if (text !== undefined) typedWaiting++;
    return d.enqueue(() => {
      if (text !== undefined) typedWaiting--;
      const at = keyTurn(
        state,
        d.closeScreen,
        {
          keys,
          quickAtPress,
          quickNow: above().quickFocus(),
          behindTyped,
          ...(fromField ? { fromField } : {}),
          ...(text === undefined ? {} : { text }),
        },
        burst,
      );
      burst = at.burst;
      const { turn } = at;
      if (turn === 'closed' || turn === 'drop') return undefined;
      if (turn !== 'run') return d.typeAhead('type' in turn ? { text: turn.type } : turn, d.within); // [CMD-28] typed for a field that opened first
      const target = now(); // ADR 055: a key acts on what the keys and clicks before it left
      const takes = screenTakes(shownScreen(state, d.paneShown), keys);
      const command = d.registry.commandForKeys(keys, context(target), takes); // [CMD-51] [UI-83]
      // [CMD-64] one that copies copies only as its key is pressed (ADR 144 Amendment 1): behind typed keys, none was made
      if (command?.copies !== undefined) return void d.toasts.show(notCopiedText(d.keyOf(command.id)));
      return command ? runNow(command.id, { target, by: 'key' }) : undefined;
    }, 'A key'); // never the key: keys typed ahead are a title's letters (ADR 232 decision 7)
  }
  return { runKey, typingAhead };
}

/** A command and what follows it in one job, for a form (ADR 053). */
function formRunning(d: CommandDeps, now: () => Target, runNow: JobRun) {
  /** `runThen`'s command and what follows it, inside the current job: for a form that decides its arguments at its turn (R-147). */
  const runThenNow = <K extends CommandId>(
    id: K,
    args: ArgsFor<K>,
    o: Omit<CommandJob, 'run' | 'problem'>,
    target = now(),
  ): Promise<void> =>
    commandJob({
      ...o,
      run: () => runNow(id, { args, target, rethrow: o.field !== undefined }),
      problem: (e) => d.problemOf(e, id),
    })();
  /**
   * ADR 053: a command and what follows it (`after`, on success) in one job, so no key runs between
   * them. With `field`, a form shows the command's error under its field (null when it ran), not a toast.
   */
  const runThen = <K extends CommandId>(
    id: K,
    args: ArgsFor<K>,
    o: Omit<CommandJob, 'run' | 'problem'>,
    target = now(),
  ): Promise<void> => d.enqueue(() => runThenNow(id, args, o, target), id);
  return { runThen, runThenNow };
}

export function createCommands(d: CommandDeps) {
  const { state } = d;
  let connected: CommandsAbove | undefined;
  const above: Above = () => {
    if (!connected) throw new Error('A command ran before the store was built.');
    return connected;
  };
  const { now, on, context } = targets(d, above);
  const { runNowCreated } = running(d, context, above);
  const runNow: JobRun = async (id, how) => void (await runNowCreated(id, how));
  const copies = createCommandCopies({ registry: d.registry, copy: d.copy, enqueue: d.enqueue, context, runNow });

  // ADR 055: the target is pinned here, when the job is queued, unless the caller gives its own. [CMD-64] One that copies
  // copies now, as the click that ran it is handled (ADR 144 Amendment 1).
  const run = <K extends CommandId>(id: K, ...[args, target = now()]: RunRest<K>): Promise<void> =>
    copies.run(id, target, 'control') ??
    d.enqueue(() => runNow(id, { ...(args === undefined ? {} : { args }), target } as RunHow<K>), id); // `args` is typed by `RunRest`, which TypeScript can't relate to `RunHow`

  const { runKey, typingAhead } = keyRunning(d, above, { now, context, copies }, runNow);
  const { runThen, runThenNow } = formRunning(d, now, runNow);

  /** Resolves once every job queued so far has run, and those they posted (end-to-end tests wait for the refresh a change posted, and the plan it posts, R-440). */
  const idle = (): Promise<void> => d.settled();

  /** [TREE-11] The answer to "Complete … and its open subtasks?": run the command again with it, or not. */
  function answerAsk(subtasks: 'all' | 'only-this' | null): Promise<void> {
    const asked = state.ask;
    state.ask = null;
    // ADR 055: on the tasks the question was about, whatever is selected by now
    if (!subtasks || !asked) return Promise.resolve();
    if (asked.again) return run(asked.again.command, { ...asked.again.args, subtasks }, asked.target); // ADR 131: a drop asks too
    return run('task.toggleComplete', { subtasks }, asked.target);
  }

  /** ADR 159: the modules above, once they are built; a command can't run before. */
  const connect = (a: CommandsAbove) => void (connected = a);
  /** The ids of the commands available for a target, now. */
  const commandsOn = (t: Target) => d.registry.available(context(t)).map((c) => c.id);
  /** [UI-57] [VIEW-17] The view commands available for the open view, nothing selected: the sidebar's menu (on the desktop) and the view's notice offer these. */
  const viewCommands = () => commandsOn({ ...now(), selection: [] });
  return {
    now,
    on,
    context,
    run,
    runKey,
    typingAhead,
    /** [CMD-64] A palette pick of a command that copies: the copy now, the pick's `turn` in its turn; undefined for any other. */
    pickCopying: copies.pick,
    runNow,
    runNowCreated,
    runThen,
    runThenNow,
    idle,
    answerAsk,
    connect,
    viewCommands,
    commandsOn,
  };
}
