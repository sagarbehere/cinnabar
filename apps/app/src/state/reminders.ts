// [UI-106] [UI-108] Reminders on this device (ADR 200 decisions 44 and 46): the switch, kept on this device only, the
// OS's permission, and the plan handed to the OS after the start and after each refresh (a new day, a change of zone
// and a change from sync all refresh). In a browser there is no notifier ([UI-107]), and nothing here runs.
import { builtinViewId, clickOutcome, NOTIFY, notifyState, readClick, readLocal, reminderChanges, upcomingReminders, writeLocal, type Schema } from '@cinnabar/core';
import type { LocalState } from '@cinnabar/storage/adapter';
import type { Ref } from 'vue';
import type { Notifier } from '../notifier';
import { oneWaiting, type SectionDeps } from '../runner';
import type { AppState } from './app-state';
import type { RunBy } from '../screen-keys';
import type { OnRefresh } from './loading';

export interface RemindersDeps extends Pick<SectionDeps, 'core' | 'post'> {
  state: AppState;
  schema: Ref<Schema | null>;
  notifier: Notifier | null;
  localState: LocalState;
  onRefresh: OnRefresh;
  /** [UI-110] What a click opens: a view, a task (loaded, then selected alone with its details), and what it says. */
  openView: (id: string) => Promise<void>;
  openTask: (id: string) => Promise<void>;
  /** [CMD-51] Inside a job: what a click opens, opened as the palette's pick is: the editor, then a screen, left first (R-441). */
  openFromOutside: (open: () => Promise<void>, by: RunBy) => Promise<void> | void;
  toast: (message: string) => void;
  /** [UI-73] An error outside any job, toasted at once (R-470). */
  showProblem: (error: unknown, job: string) => void;
}

/** Inside a job: nothing planned, and every reminder the OS holds for this app withdrawn ([UI-106]). */
async function withdraw(n: Notifier, state: AppState): Promise<void> {
  state.notify.full = false;
  const held = await n.held();
  if (held.length) await n.cancel(held.map((h) => h.id));
}

export function createReminders(d: RemindersDeps) {
  const { state, notifier } = d;

  /**
   * Inside a job, before this run first lists, schedules or withdraws: what earlier runs left withdrawn ([UI-108], R-439, R-482).
   * Tried again until it succeeds where it matters (the switch on, or turning it off: review F1 of 6262bb3), but once with
   * the switch off, so an off switch's refreshes ask a failing OS nothing (review F1 of c18cad5).
   */
  let tried = false;
  let started = false;
  async function startRun(n: Notifier, o: { retry: boolean }): Promise<void> {
    if (started || (tried && !o.retry)) return;
    tried = true;
    await n.startRun();
    started = true;
  }

  /**
   * Inside a job: the switch as kept (another window may have changed it); on, what the OS says now and, allowed, the plan
   * handed to the OS, changing only what differs from what it holds ([UI-108]). Off, the OS is asked nothing at a refresh
   * (review F1 of c18cad5) but, once a run, to withdraw what earlier runs left (`startRun`); Settings and the window coming
   * back read the permission themselves (`shown`).
   */
  async function plan(): Promise<void> {
    const s = d.schema.value;
    if (!notifier || !s) return;
    state.notify.on = (await readLocal(d.localState, NOTIFY)) ?? false;
    await startRun(notifier, { retry: state.notify.on });
    if (!state.notify.on) return void (state.notify.full = false);
    state.notify.permission = await notifier.permission();
    if (notifyState(state.notify.on, state.notify.permission) !== 'on') return void (state.notify.full = false); // review F3 of d3864f8: nothing planned, so not full; R-456
    const planned = await upcomingReminders(d.core, s);
    const changes = reminderChanges(await notifier.held(), planned);
    if (changes.cancel.length) await notifier.cancel(changes.cancel);
    if (changes.schedule.length) await notifier.schedule(changes.schedule);
    state.notify.full = planned.full;
  }

  /**
   * Inside a job: what the OS says now, for Settings ([UI-106]), then the plan: when Settings → Notifications opens and when
   * the window comes back (from System Settings, say), so a refusal
   * made there while the app runs shows, and an allowance plans at once (the owner's smoke test, 2026-11-13; review F1 of 7651317).
   */
  async function shown(): Promise<void> {
    if (!notifier) return;
    state.notify.permission = await notifier.permission();
    await plan();
  }

  /** Inside a job: off, every reminder this device planned withdrawn ([UI-106]). */
  async function turnOff(): Promise<void> {
    if (!notifier) return;
    await writeLocal(d.localState, NOTIFY, false);
    state.notify.on = false;
    await startRun(notifier, { retry: true });
    await withdraw(notifier, state);
  }

  /**
   * [UI-106] The switch. Turning it on asks the OS outside the queue, as its dialog waits for the person (ADR 177, as
   * keeping's ask); the answer is kept, and the plan made, in a job of its own. The switch is kept on whatever the OS
   * answers but none (the owner, 2026-11-18): refused, nothing is planned and Settings says why, and allowed later in the OS's
   * settings, it plans then (`shown`).
   */
  const setNotify = (on: boolean): void => {
    if (!notifier) return;
    if (!on) return d.post(turnOff, 'Turn notifications off');
    notifier.ask().then(
      (permission) => d.post(async () => {
        state.notify.permission = permission;
        // review F3 of d035723: no answer (the ask dismissed) keeps nothing: kept on, the switch would read off (D148) and
        // turn itself on when the OS later allowed, which the owner ruled out
        if (permission === 'prompt') return;
        await writeLocal(d.localState, NOTIFY, true);
        await plan();
      }, 'Turn notifications on'),
      (error: unknown) => d.showProblem(error, 'Ask to allow notifications'),
    );
  };

  const listen = clickListener(d);

  /**
   * [UI-108] Once per refresh (after the start, each change, a new day, a change of zone), the plan in a job of its own,
   * posted by the refresh: an OS that fails it fails that job alone, never the start or the list (R-440); one waits at most.
   */
  const postPlan = oneWaiting(d.post, plan, 'Plan reminders');
  d.onRefresh(() => void (notifier && postPlan()));
  const recheck = rechecker(d, shown);
  return { plan, shown, listen, recheck, setNotify, openSettings: async () => notifier?.openSettings() };
}

/** [UI-110] A reminder's click: what it opens, in a job, once the start listens (`listen`). */
function clickListener(d: RemindersDeps): () => void {
  const { notifier } = d;
  /** [UI-110] A click, in a job: what it opens as the tasks are now (core's `clickOutcome`); data that doesn't read opens nothing more than the app. */
  const clicked = (data: Readonly<Record<string, unknown>>) => d.post(async () => {
    const opens = readClick(data);
    const s = d.schema.value;
    if (!opens || !s) return;
    const outcome = await clickOutcome(d.core, s, opens);
    if (outcome.say) d.toast(outcome.say);
    if (!outcome.today && !outcome.select) return;
    const { today, select } = outcome;
    await d.openFromOutside(async () => {
      if (today) await d.openView(builtinViewId(d.core, 'today'));
      if (select) await d.openTask(select);
    }, 'outside'); // [UI-110] "as choosing it in quick find does" (D153)
  }, 'Open what the reminder names');
  /**
   * [UI-110] Listens for clicks, called once, by the start, after its job and the restore of kept text are queued (review F1
   * of 8e5abda; R-442, D151): the plugin then hands over a click that launched the app, whose job opens its task last.
   */
  const listen = () => {
    if (!notifier) return;
    notifier.onClick(clicked).catch((error: unknown) => d.showProblem(error, 'Listen for reminders’ clicks'));
  };
  return listen;
}

/**
 * The window back (from the OS's settings, say), or the page shown again (R-457): what the OS says now, when on or
 * Settings → Notifications shows it; else nothing to read (note F1 of 81ac982). The page shown and the window's focus
 * come together on the Mac: one read (note F5 of 759dd94).
 */
function rechecker(d: RemindersDeps, shown: () => Promise<void>): () => void {
  const { state, notifier } = d;
  const sectionShown = () => state.screen === 'settings' && state.settings.section === 'notifications';
  const postShown = oneWaiting(d.post, shown, 'Plan reminders as notifications are allowed now');
  return () => void (notifier && (state.notify.on || sectionShown()) && postShown());
}
