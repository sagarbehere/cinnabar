// The store's first layer (ADR 159): the core, the registry, the undo history, the synced settings, the state, the
// toasts and the one queue, which every module built after them reads.
import {
  createContext,
  createDefaultRegistry,
  repairLines,
  repairToast,
  NOTHING_LOADED,
  readFolds,
  DEFAULT_TIME_FORMAT,
  type MaintenanceReport,
  type Schema,
  type TimeFormat,
} from '@cinnabar/core';
import { StorageWriteError } from '@cinnabar/storage/adapter';
import { BUSY_AFTER_MS, BUSY_LONG_MS, createToasts, windowTimers, keyOfFor } from '@cinnabar/ui/logic';
import { computed, shallowRef, type ShallowRef } from 'vue';
import { problemReporter } from './errors';
import type { JobMeasure } from './job-measure';
import { createRunner, type JobName } from './runner';
import { createAppState, type AppState } from './state/app-state';
import { TrackedUndoStack } from './state/undo-history';
import type { AppOptions } from './store-options';

/**
 * Synced settings as the schema read them in the last refresh, for the views to follow: no copy to go stale (R-11). The week's
 * first day ([UI-47]); times 24- or 12-hour ([UI-98]); the morning summary's time ([UI-106]); the Workdays ([DATA-62]).
 */
function settingsOf(schema: ShallowRef<Schema | null>) {
  const read = <T>(what: string, of: (s: Schema) => T) =>
    computed(() => {
      if (!schema.value) throw new Error(`The ${what} was read before the first refresh.`);
      return of(schema.value);
    });
  /** [UI-98] B-125: the time format where a time can show before the first refresh (the sync status): the default until then. */
  const timeFormatOrDefault = (): TimeFormat => schema.value?.timeFormat ?? DEFAULT_TIME_FORMAT;
  return {
    weekStartNow: read('week start', (s) => s.compile.weekStart),
    timeFormat: read('time format', (s) => s.timeFormat),
    morningTime: read('morning time', (s) => s.morningTime),
    homeTimeZone: read('home time zone', (s) => s.homeTimeZone),
    workdays: read('workdays', (s) => s.workdays),
    timeFormatOrDefault,
  };
}

/**
 * ADR 053: everything that reads or changes list state runs in one serial queue, so a fast typist's keys apply in order
 * (e.g. switching view, then moving the selection in the new view). A job that throws is toasted (`toast`); a slow one
 * holds the next and says so ([UI-92], ADR 177), never a fault. R-319: `afterEveryJob` connects what follows at the end
 * of every job, once it exists (the selection's `settleSummary`).
 */
function storeQueue(
  o: Pick<AppOptions, 'onFault'>,
  measure: JobMeasure,
  state: AppState,
  toast: <N extends string>(error: unknown, job: JobName<N>) => void,
) {
  let afterJob: () => Promise<void> | void = () => undefined;
  const runner = createRunner({
    after: () => afterJob(),
    busy: { afterMs: BUSY_AFTER_MS, longMs: BUSY_LONG_MS, show: (busy) => (state.busy = busy) },
    measure, // ADR 223: what each job waits on, for a slow job's line
    // [UI-73] a write storage reports failed (Q72): the banner, not a toast
    report: (error, job) =>
      error instanceof StorageWriteError ? o.onFault({ kind: 'runtime', detail: error }) : toast(error, job),
  });
  return { ...runner, afterEveryJob: (after: () => Promise<void> | void) => void (afterJob = after) };
}

/** The first layer: what every module reads, and the queue every job goes through. */
export async function storeFoundation(o: AppOptions, measure: JobMeasure) {
  const core = createContext({ storage: o.storage, device: o.device, clock: o.clock });
  const registry = createDefaultRegistry();
  const undo = new TrackedUndoStack(); // [CMD-15] its availability followed by the views (`undo-history.ts`)

  const schema = shallowRef<Schema | null>(null);
  const synced = settingsOf(schema);
  /** A command's title as shown: worked out from what is loaded when it names a property ([PROP-23]). */
  const titleOf = (id: string): string => registry.titleOf(id, schema.value ?? NOTHING_LOADED);
  /** [UI-61] A key as shown (tooltips, menus, the palette, a `keys:…` written out), from the registry; nothing while the glyphs are hidden ([UI-86]): the one formatter (R-281). */
  const keyOf = keyOfFor((id) => registry.keyOf(id, o.platform), o.platform, o.keyGlyphs);
  /** ADR 104: whether a command deletes something, for the look of a control that runs it. */
  const dangerOf = (id: string): boolean => registry.dangerOf(id);
  const state = createAppState({
    folds: await readFolds(o.localState),
    today: o.clock.today(),
    device: o.device,
    relay: o.account.relay,
    paused: o.account.paused,
    phone: o.arrangement.phone(),
    finger: o.pointer.finger(),
    keyboardUp: o.keyboard.up(),
  });
  const view = computed(() => state.views.find((v) => v.id === state.viewId));

  // [UI-72] ADR 060: an Undo toast records the undo history's version; it goes once the history moves on.
  const toasts = createToasts({
    timers: windowTimers,
    version: () => undo.version,
    phone: () => state.phone,
    changed: (t) => (state.toast = t),
  });
  const showRepairs = (r: MaintenanceReport) => {
    const text = repairToast(r);
    if (text) toasts.show(text);
    for (const line of repairLines(r)) o.held?.write(line); // [UI-113] ADR 243 decision 12
  }; // [TREE-09] ADR 086: the repairing device says so
  // [UI-73] What a failed command or list load says (ADR 052); never silent.
  const problems = problemReporter({ titleOf, show: (text) => toasts.show(text) });
  const queue = storeQueue(o, measure, state, (error, job) => toasts.show(problems.problemOf(error, job)));
  return {
    core,
    registry,
    undo,
    schema,
    synced,
    titleOf,
    keyOf,
    dangerOf,
    state,
    view,
    toasts,
    showRepairs,
    problems,
    queue,
  };
}

export type StoreFoundation = Awaited<ReturnType<typeof storeFoundation>>;
