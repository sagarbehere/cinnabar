// The store's last layers (ADR 159): this device's own parts ([UI-40], [UI-81], [UI-106]), Settings ([UI-22], [UI-58],
// [PROP-03]), sync ([UI-23]) and erasing ([UI-93]), and what only this device's app does for a command.
import { instantMs, type DeviceActions, type TimeFormat } from '@cinnabar/core';
import { formatStatusTime, listCursor, windowTimers } from '@cinnabar/ui/logic';
import type { Runner } from './runner';
import { createErase } from './state/erase';
import { createKeeping } from './state/keeping';
import { createReminders } from './state/reminders';
import { createSettings } from './state/settings';
import { createSync } from './state/sync';
import { createUpdates } from './state/updates';
import { clickNoter, createWakes, permissionNoter, planNoter, type WakesDeps } from './state/wakes';
import type { EntrySection, MenuSection, PickerSection } from './store-editing';
import type { StoreFoundation } from './store-foundation';
import type { ListSection, SelectionSection, CommandSection } from './store-list';
import type { AppOptions } from './store-options';

/** This device's keeping, reminders, updates and wakes, on the layers below them. */
export function deviceSection(
  o: AppOptions,
  b: { f: StoreFoundation; list: ListSection; sel: SelectionSection; menu: MenuSection; pick: PickerSection },
) {
  const { state, core, schema, queue, toasts } = b.f;
  const { editor } = b.menu;
  const { selection } = b.sel;
  return deviceParts(o, {
    state,
    core,
    post: queue.post,
    schema,
    onRefresh: b.list.loading.onRefresh,
    onJump: b.list.loading.onJump,
    leaveEditor: editor.leaveEditor,
    openFromOutside: editor.openFromOutside,
    openView: selection.openView,
    openTask: b.pick.picked.openPicked, // [UI-110] ADR 239 decision 3
    jumpList: selection.jumpList,
    editView: async (id) => void (await editor.ui.openViewEditor(id)),
    showProblem: b.f.problems.showProblem,
    toast: (m) => toasts.show(m),
    enqueueOrThrow: queue.enqueueOrThrow,
    timeFormat: b.f.synced.timeFormatOrDefault,
  });
}

export type DeviceSection = ReturnType<typeof deviceSection>;

/** Settings, sync and erasing, which reach this device's parts. */
export function settingsSection(
  o: AppOptions,
  b: {
    f: StoreFoundation;
    list: ListSection;
    cmd: CommandSection;
    edit: EntrySection;
    menu: MenuSection;
    dev: DeviceSection;
  },
) {
  const { state, core, queue, toasts } = b.f;
  const { run, runThen } = b.cmd;
  const { onRefresh } = b.list.loading;
  const settings = createSettings({
    state,
    core,
    schema: () => b.f.schema.value,
    showScreen: b.list.screens.showScreen,
    post: queue.post,
    run,
    runThen,
    runNow: b.cmd.runNow,
    enqueue: queue.enqueue,
    listCursor,
    jumpKey: b.list.jumps.jumpKey,
    jumpRange: b.list.jumps.jumpRange,
    commandsOn: b.cmd.commandsOn, // [CMD-62] R-521
    tags: { load: b.edit.tags.load, move: b.edit.tags.move },
    readKeeping: b.dev.keeping.read,
    readNotify: b.dev.readNotify,
    onRefresh,
    leaveEditor: b.menu.editor.leaveEditor,
    painted: o.painted,
  });
  const sync = createSync({
    state,
    core,
    timeFormat: b.f.synced.timeFormatOrDefault,
    post: queue.post,
    run,
    runThen,
    localState: o.localState,
    account: o.account,
    toast: (text) => toasts.show(text),
    openSettings: settings.open,
    askToKeep: b.dev.keeping.ask,
    onRefresh,
    ...(o.timings?.lostGraceMs ? { lostGraceMs: o.timings.lostGraceMs } : {}),
    held: o.held, // [UI-113] ADR 243 decisions 4, 6
    log: o.log,
    sinceLoad: o.startTimes.sinceLoad,
    onShown: o.startTimes.onShown,
  });
  const erase = createErase({ state, core, post: queue.post, run, account: o.account, shown: sync.shown }); // [UI-93] [CMD-53]
  return { settings, sync, erase };
}

export type SettingsSection = ReturnType<typeof settingsSection>;

/** An optional dependency given only when there is one (`exactOptionalPropertyTypes`). */
const withPlanned = (planned: ReturnType<typeof planNoter>) => (planned ? { planned } : {});
const withClickDone = (clickDone: ReturnType<typeof clickNoter>) => (clickDone ? { clickDone } : {});
const withPermissionRead = (permissionRead: ReturnType<typeof permissionNoter>) =>
  permissionRead ? { permissionRead } : {};

/** This device's own parts: keeping the data in a browser ([UI-40]), reminders ([UI-106], [UI-108]) and updates ([UI-81]). */
function deviceParts(
  o: Pick<
    AppOptions,
    'keeping' | 'notifier' | 'updates' | 'localState' | 'wakes' | 'log' | 'account' | 'clock' | 'version'
  >,
  d: Omit<Parameters<typeof createReminders>[0], 'notifier' | 'localState'> & {
    leaveEditor: Parameters<typeof createUpdates>[0]['leaveEditor'];
    enqueueOrThrow: Runner['enqueueOrThrow'];
    timeFormat: () => TimeFormat;
  },
) {
  const { leaveEditor, enqueueOrThrow, timeFormat, ...shared } = d;
  const reminders = createReminders({
    ...shared,
    notifier: o.notifier,
    localState: o.localState,
    ...withPlanned(planNoter(o.log)), // [UI-113] the plan's line, where a log is kept
    ...withClickDone(clickNoter(o.log)), // [UI-113] ADR 243 decision 8: a click's line
    ...withPermissionRead(permissionNoter(o.log)), // decision 10: the permission's
  });
  const wakes = wakesFor(o, {
    state: d.state,
    enqueueOrThrow,
    post: d.post,
    plan: reminders.plan,
    toast: d.toast,
    timeZone: () => d.core.clock.timeZone,
    timeFormat,
  });
  return {
    keeping: createKeeping({
      state: d.state,
      post: d.post,
      showProblem: d.showProblem,
      keeping: o.keeping,
      localState: o.localState,
    }),
    reminders,
    wakes,
    updates: createUpdates({ state: d.state, post: d.post, updates: o.updates, leaveEditor }),
    /** [UI-106] Settings → Notifications opened: what the OS says now. */
    readNotify: reminders.shown,
  };
}

/** [UI-108] [UI-113] ADR 208: iOS's background wakes, on this device's sync and clock, and the diagnostic log where one is kept; their times worded as the sync status's ([UI-98]). */
function wakesFor(
  o: Pick<AppOptions, 'wakes' | 'log' | 'account' | 'clock' | 'version' | 'localState'>,
  d: Pick<WakesDeps, 'state' | 'enqueueOrThrow' | 'post' | 'plan' | 'toast'> & {
    timeZone: () => string;
    timeFormat: () => TimeFormat;
  },
) {
  const { state } = d;
  return createWakes({
    ...d,
    log: o.log,
    wakes: o.wakes,
    sync: () => (state.sync.relay === null ? null : { relay: state.sync.relay, paused: state.sync.paused }),
    watchSyncStatus: o.account.watchSyncStatus,
    now: () => instantMs(o.clock.now()),
    timers: windowTimers,
    copy: o.account.copy,
    timeOf: (at) => formatStatusTime(at, state.today, d.timeZone(), d.timeFormat()),
    version: o.version,
    localState: o.localState,
  });
}

/** R-143: what only this device's app does for a command: its label, its theme ([CMD-49]) and text size ([CMD-54]), sync ([UI-23]), erasing ([CMD-53]), keeping the data ([UI-40]), notifications ([UI-106]) and updates ([UI-81]). */
export function deviceActions(
  o: Pick<AppOptions, 'theme' | 'textSize'>,
  d: {
    label: DeviceActions['renameDevice'];
    sync: Pick<DeviceActions, 'startSync' | 'joinAccount' | 'pauseSync' | 'removeSync'>;
    erase: Pick<DeviceActions, 'eraseData'>;
    keep: DeviceActions['protectData'];
    detailed: DeviceActions['setDetailedTiming'];
    clearDiagnostics: DeviceActions['clearDiagnostics'];
    notify: {
      setNotify: DeviceActions['setNotify'];
      setMorningSummary: DeviceActions['setMorningSummary'];
      openSettings: DeviceActions['openNotifySettings'];
    };
    updates: Pick<DeviceActions, 'reloadToUpdate' | 'downloadUpdate' | 'hideUpdate'>;
  },
): DeviceActions {
  return {
    renameDevice: d.label,
    setDetailedTiming: d.detailed,
    clearDiagnostics: d.clearDiagnostics,
    setNotify: d.notify.setNotify,
    setMorningSummary: d.notify.setMorningSummary,
    openNotifySettings: d.notify.openSettings,
    setTheme: (theme) => o.theme.set(theme),
    textSize: () => o.textSize.value,
    setTextSize: (size) => o.textSize.set(size),
    ...d.sync,
    ...d.erase,
    protectData: d.keep,
    ...d.updates,
  };
}
