// [UI-106] [UI-108] Reminders on this device (ADR 200 decisions 44 and 46): the switch, kept on this device only, the
// OS's permission, and the plan handed to the OS after the start and after each refresh (a new day, a change of zone
// and a change from sync all refresh). In a browser there is no notifier ([UI-107]), and nothing here runs.
import type { ShowProblem } from '../errors';
import {
  builtinViewId,
  clickOutcome,
  MORNING_SUMMARY,
  morningSummaryOn,
  NOTIFY,
  notifyState,
  readClick,
  readLocal,
  reminderChanges,
  upcomingReminders,
  writeLocal,
  type ReminderPlan,
  type Schema,
  type ClickKind,
  type NotifyPermission,
} from '@cinnabar/core';
import type { LocalState } from '@cinnabar/storage/adapter';
import type { Ref } from 'vue';
import type { Notifier } from '../notifier';
import { oneWaiting, type SectionDeps, type OnRefresh } from '../runner';
import type { AppState } from './app-state';
import type { RunBy } from '../screen-keys';
import type { OnJump } from './loading';

export interface RemindersDeps extends Pick<SectionDeps, 'core' | 'post'> {
  state: AppState;
  schema: Ref<Schema | null>;
  notifier: Notifier | null;
  localState: LocalState;
  onRefresh: OnRefresh;
  /** [UI-108] ADR 223: a jump of the clock within the day. */
  onJump: OnJump;
  /** [UI-110] What a click opens: a view, a task (shown in a list that holds it, as the palette's pick: ADR 239), and what it says. */
  openView: (id: string) => Promise<void>;
  openTask: (id: string) => Promise<void>;
  /** [UI-110] ADR 239 decision 3: the morning summary's Today at its top (`selection.ts`). */
  jumpList: (to: string | null) => void;
  /** [UI-110] ADR 225: Today's notice opens Today's editor while it needs repair. */
  editView: (id: string) => Promise<void>;
  /** [CMD-51] Inside a job: what a click opens, opened as the palette's pick is: the editor, then a screen, left first (R-441). */
  openFromOutside: (open: () => Promise<void>, by: RunBy) => Promise<void> | void;
  toast: (message: string) => void;
  /** [UI-73] An error outside any job, toasted at once (R-470). */
  showProblem: ShowProblem;
  /** [UI-113] ADR 223's amendment: a plan that changed what the OS holds, for the diagnostic log (iOS only). */
  planned?: (plan: ReminderPlan) => void;
  /** [UI-113] ADR 243 decision 8: what a click did, for the diagnostic log, once it is done; where a log is kept. */
  clickDone?: (kind: ClickKind) => void;
  /** [UI-113] ADR 243 decision 10: the permission as read, when it changed this page; where a log is kept. */
  permissionRead?: (permission: NotifyPermission) => void;
}

/** Inside a job: nothing planned, and every reminder the OS holds for this app withdrawn ([UI-106]). */
async function withdraw(n: Notifier, state: AppState): Promise<void> {
  state.notify.full = false;
  const held = await n.held();
  if (held.length) await n.cancel(held.map((h) => h.id));
}

/**
 * Inside a job, notifications off: once a run, everything the OS holds for this app withdrawn, so a turning off whose
 * withdrawal failed is finished at the next start (R-482, review F3 of 51bc871); its other refreshes ask the OS nothing
 * (review F1 of c18cad5), a failure here included.
 */
function onceARun(state: AppState): (n: Notifier) => Promise<void> {
  let offTried = false;
  return async (n) => {
    state.notify.full = false;
    if (offTried) return;
    offTried = true;
    await withdraw(n, state);
  };
}

/** This device's *Notifications* and *Morning summary* switches (ADR 225), read together (ADR 230). */
async function switchesOf(local: RemindersDeps['localState']): Promise<[boolean, boolean]> {
  const [notify, morning] = await Promise.all([readLocal(local, NOTIFY), readLocal(local, MORNING_SUMMARY)]);
  return [notify ?? false, morningSummaryOn(morning)];
}

/** [UI-113] ADR 243 decision 10: the one setter of the permission as read, its line written when it changed this page. */
const permissionSetter =
  (d: Pick<RemindersDeps, 'state' | 'permissionRead'>) =>
  (p: NotifyPermission): void => {
    if (p !== d.state.notify.permission) d.permissionRead?.(p);
    d.state.notify.permission = p;
  };

export function createReminders(d: RemindersDeps) {
  const { state, notifier } = d;

  const withdrawOnce = onceARun(state);
  const readPermission = permissionSetter(d);

  /**
   * Inside a job: the switch as kept (another window may have changed it); on, what the OS says now and, allowed, the plan
   * handed to the OS, changing only what differs from what it holds, earlier runs' requests among them ([UI-108]). Off, the
   * OS is asked nothing at a refresh (review F1 of c18cad5); Settings and the window coming back read the permission
   * themselves (`shown`), and a run's first plan withdraws what the OS holds (`withdrawOnce`).
   */
  async function plan(): Promise<void> {
    const s = d.schema.value;
    if (!notifier || !s) return;
    [state.notify.on, state.notify.morning] = await switchesOf(d.localState);
    if (!state.notify.on) return withdrawOnce(notifier);
    readPermission(await notifier.permission());
    if (notifyState(state.notify.on, state.notify.permission) !== 'on') return void (state.notify.full = false); // review F3 of d3864f8: nothing planned, so not full; R-456
    const planned = await upcomingReminders(d.core, s, { morning: state.notify.morning });
    const changes = reminderChanges(await notifier.held(), planned, await notifier.next());
    if (changes.cancel.length) await notifier.cancel(changes.cancel);
    if (changes.schedule.length) await notifier.schedule(changes.schedule, changes.next);
    if (changes.cancel.length || changes.schedule.length) d.planned?.(planned);
    state.notify.full = planned.full;
  }

  /**
   * Inside a job: what the OS says now, for Settings ([UI-106]), then the plan: when Settings → Notifications opens and when
   * the window comes back (from System Settings, say), so a refusal
   * made there while the app runs shows, and an allowance plans at once (the owner's smoke test, 2026-11-13; review F1 of 7651317).
   */
  async function shown(): Promise<void> {
    if (!notifier) return;
    readPermission(await notifier.permission());
    await plan();
  }

  /** Inside a job: off, every reminder this device planned withdrawn ([UI-106]). */
  async function turnOff(): Promise<void> {
    if (!notifier) return;
    await writeLocal(d.localState, NOTIFY, false);
    state.notify.on = false;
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
      (permission) =>
        d.post(async () => {
          readPermission(permission);
          // review F3 of d035723: no answer (the ask dismissed) keeps nothing: kept on, the switch would read off (D148) and
          // turn itself on when the OS later allowed, which the owner ruled out
          if (permission === 'prompt') return;
          await writeLocal(d.localState, NOTIFY, true);
          await plan();
        }, 'Turn notifications on'),
      (error: unknown) => d.showProblem(error, 'Ask to allow notifications'),
    );
  };

  const setMorningSummary = morningSwitch(d, plan);
  const listen = clickListener(d);

  /**
   * [UI-108] Once per refresh (after the start, each change, a new day, a change of zone), the plan in a job of its own,
   * posted by the refresh: an OS that fails it fails that job alone, never the start or the list (R-440); one waits at most.
   */
  const postPlan = oneWaiting(d.post, plan, 'Plan reminders');
  d.onRefresh('the reminders posted', () => void (notifier && postPlan()));
  d.onJump(() => void (notifier && postPlan())); // ADR 223: a jump within the day plans again, refreshing nothing else
  const recheck = rechecker(d, shown);
  return {
    plan,
    shown,
    listen,
    recheck,
    setNotify,
    setMorningSummary,
    openSettings: async () => notifier?.openSettings(),
  };
}

/** [UI-106] ADR 225: *Morning summary*, kept on this device, then the plan again in the same job (none planned while notifications are off). */
function morningSwitch(d: RemindersDeps, plan: () => Promise<void>): (on: boolean) => void {
  return (on) => {
    if (!d.notifier) return;
    d.post(
      async () => {
        await writeLocal(d.localState, MORNING_SUMMARY, on);
        await plan();
      },
      on ? 'Turn morning summary on' : 'Turn morning summary off',
    );
  };
}

/** [UI-110] A reminder's click: what it opens, in a job, once the start listens (`listen`). */
function clickListener(d: RemindersDeps): () => void {
  const { notifier } = d;
  /** [UI-110] A click, in a job: what it opens as the tasks are now (core's `clickOutcome`); data that doesn't read opens nothing more than the app. */
  const clicked = (data: Readonly<Record<string, unknown>>) =>
    d.post(async () => {
      const opens = readClick(data);
      const s = d.schema.value;
      if (!opens || !s) return d.clickDone?.(opens ? 'not-ready' : 'unread');
      const outcome = await clickOutcome(d.core, s, opens);
      if (outcome.say) d.toast(outcome.say);
      if (!outcome.today && !outcome.select) return d.clickDone?.(outcome.kind);
      const { today, edit, select } = outcome;
      const todayId = builtinViewId(d.core, 'today');
      await d.openFromOutside(async () => {
        if (today) await d.openView(todayId);
        if (edit) await d.editView(todayId); // [UI-110] ADR 225: Today's notice while Today needs repair
        if (select) await d.openTask(select);
        else if (opens.kind === 'today') d.jumpList(null); // ADR 239 decision 3: the summary, about Today's tasks: Today at its top; Today's notice as before
      }, 'outside'); // [UI-110] "as choosing it in quick find does" (D153)
      d.clickDone?.(outcome.kind); // [UI-113] once opened: a failure is the job's error line instead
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
