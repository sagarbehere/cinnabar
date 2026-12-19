// Start-up (ADR 159 decision 4): the queue's first job opens the account, then the store follows this device and the
// minute, and brings back what was typed when the app was last hidden.
import { accountSize, followDeviceLabel, logLines, seedNewAccount } from '@cinnabar/core';
import { taskShown } from '@cinnabar/ui/logic';
import type { ChangeTracker } from './changes';
import type { Runner, SectionDeps } from './runner';
import type { AppState } from './state/app-state';
import { createTyping, type TypingDeps } from './state/typing';
import type { StoreSections } from './store-connect';
import type { AppOptions } from './store-options';

/** Starts the store once every layer is built: the start job, then what follows it; resolves to the kept text's module. */
export function startStore(o: AppOptions, b: StoreSections) {
  const { state, core, queue } = b.f;
  const { loading } = b.list;
  const { selection } = b.sel;
  const { keeping, updates, reminders, addresses, wakes } = b.dev;
  return startUp(o, {
    log: o.log,
    core,
    state,
    post: queue.post,
    enqueueOrThrow: queue.enqueueOrThrow,
    changes: b.list.changes,
    keeping,
    followSync: b.set.sync.follow,
    showList: loading.showList,
    countViews: loading.countViews,
    refresh: loading.refresh,
    minuteTurn: loading.minuteTurn,
    updates,
    listenForClicks: reminders.listen,
    listenForAddresses: addresses.listen,
    startWakes: wakes.start,
    logStart: wakes.logStart,
    typing: {
      openView: selection.openView,
      reopenEntry: b.edit.entry.reopenEntry,
      selectNow: selection.selectNow,
      startRename: b.edit.rowEditor.startRename,
      loadRows: loading.loadRows,
      shown: (id) => taskShown(loading.listRows.value, id),
    },
  });
}

/** ADR 159 decision 4: the queue's first job; ADR 181: it shows the list, and the counts, then the repairs, are the jobs after it. */
function startJob(
  o: Pick<AppOptions, 'newAccount' | 'storage' | 'startTimes' | 'life' | 'afterPaint'>,
  d: Pick<SectionDeps, 'core' | 'post'> & {
    /** [UI-113] Where the start's and the account's lines go (ADR 243 decisions 6, 13), where a log is kept. */
    log: AppOptions['log'];
    changes: ChangeTracker;
    keeping: { start: () => Promise<void> };
    showList: () => Promise<void>;
    countViews: () => Promise<void>;
    /** ADR 167's one reader of how this device syncs ([UI-111]: the shell's mark brought in line once a start). */
    followSync: () => Promise<void>;
  },
) {
  return async () => {
    const began = o.startTimes.sinceLoad();
    if (o.newAccount) await seedNewAccount(d.core); // ADR 083: seeds only a new account (its views and its home time zone, [DATA-42])
    d.post(d.countViews, 'Count the views'); // ADR 181 decision 4: the page draws when this job ends, so the counts come next
    const { log } = d;
    if (log) d.post(() => logAccount(d.core, log), 'Count the account'); // [UI-113] ADR 243 decision 13: never awaited in the start
    d.post(d.followSync, 'Follow this device’s sync'); // [UI-111] after the counts: the page first
    d.changes.start((l) => o.storage.onChange(l)); // after start's own writes; ADR 181: the repairs after the counts, the list shown first
    await d.keeping.start(); // [UI-40] a joined account's note, and what the browser says
    await d.showList();
    if (log) logStartTimes(o, log, began);
  };
}

/**
 * [UI-113] ADR 243 decision 6: the start's line as its job ends: ready when, the storage's and the first load's times,
 * and when the page was drawn after it, if it was shown throughout (else "started hidden": a launch for a wake).
 */
function logStartTimes(
  o: Pick<AppOptions, 'startTimes' | 'life' | 'afterPaint'>,
  log: NonNullable<AppOptions['log']>,
  began: number,
): void {
  const readyMs = o.startTimes.sinceLoad();
  const times = { readyMs, storageMs: o.startTimes.storageMs, firstLoadMs: readyMs - began };
  const write = (drawnMs: number | null) => log.note(logLines.startTimes({ ...times, drawnMs }));
  const shown = () => o.life.shownThroughout(o.life.loaded); // a page loaded hidden (a wake's) wasn't shown at its load
  if (!shown()) return write(null);
  o.afterPaint(() => write(shown() ? o.startTimes.sinceLoad() : null)); // a hidden page paints when shown
}

/** [UI-113] ADR 243 decision 13: the account's size, counted in a job of its own after the start. */
async function logAccount(core: SectionDeps['core'], log: NonNullable<AppOptions['log']>): Promise<void> {
  const size = await accountSize(core); // a failure to count is the job's error
  log.note(logLines.account(size));
}

/** ADR 159 decision 4: the start: its job first in the queue, then what follows this device and the day; its error is App.vue's to show ([UI-73]). */
async function startUp(
  o: Pick<
    AppOptions,
    | 'newAccount'
    | 'storage'
    | 'localState'
    | 'theme'
    | 'textSize'
    | 'watchMinute'
    | 'exposeQueue'
    | 'windows'
    | 'startTimes'
    | 'life'
    | 'afterPaint'
  >,
  d: Parameters<typeof startJob>[1] & {
    state: AppState;
    enqueueOrThrow: Runner['enqueueOrThrow'];
    refresh: () => Promise<void>;
    minuteTurn: () => Promise<void>;
    updates: { listen: () => void };
    /** [UI-110] Listens for reminders' clicks; a click that launched the app is handed over then (R-442). */
    listenForClicks: () => void;
    /** [UI-124] Opens the page's address when it names a task, and hears the OS's, once the account is open. */
    listenForAddresses: () => void;
    /** [UI-108] ADR 208: hears iOS's background wakes, and takes one that launched the app, once the account is open. */
    startWakes: () => void;
    /** [UI-113] ADR 232 decision 2: the start's line in the diagnostic log, before anything the start writes. */
    logStart: () => void;
    /** [UI-90] ADR 175: what the kept text needs to come back where it was. */
    typing: Omit<TypingDeps, 'state' | 'core' | 'localState' | 'post' | 'windows'>;
  },
) {
  d.logStart(); // [UI-113] first, so a slow or failing start's lines come after it
  const started = d.enqueueOrThrow(startJob(o, d), 'Open the account');
  followDevice(o, d); // ADR 167: its name, theme and text size as another window gives them; sync's own module follows its value
  o.watchMinute(() => d.post(d.minuteTurn, 'The minute')); // [UI-100] what names now follows the minute; [DATA-03] a new day refreshes; a wake or the clock set within the day plans the reminders again (R-453, ADR 223)
  o.exposeQueue?.(d.post);
  d.updates.listen();
  await started;
  const typing = createTyping({
    ...d.typing,
    state: d.state,
    core: d.core,
    localState: o.localState,
    post: d.post,
    windows: o.windows,
  });
  typing.restore(); // [UI-90] what was typed when the app was last hidden, once the start has opened its view
  d.listenForClicks(); // [UI-110] after the restore is queued, so a click that launched the app opens its task last (R-442, D151)
  d.listenForAddresses(); // [UI-124] as the clicks: an address that launched the app opens its task after the start
  d.startWakes(); // [UI-108] after the start, so a wake that launched the app plans with the account open
  return typing;
}

/** ADR 167: this device's name, theme and text size, as another window (or this one) kept them, followed in a job; writes nothing. */
function followDevice(
  o: Pick<AppOptions, 'localState' | 'theme' | 'textSize'>,
  d: Pick<SectionDeps, 'core' | 'post'> & { state: AppState },
) {
  o.localState.onChange(() =>
    d.post(async () => {
      const label = await followDeviceLabel(o.localState, d.core);
      if (label !== undefined) d.state.settings.device = label;
      await o.theme.follow();
      await o.textSize.follow(); // [UI-94]
    }, 'Follow this device’s name, theme and text size'),
  );
}
