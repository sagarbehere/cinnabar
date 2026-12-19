// [UI-124] A task's address opened (ADR 250 decision 18): from the OS in the Mac and iOS apps (`Linker`), or as the page's
// own address in the web app (`/task/<id>`, read through `history.ts`, then shown as `/`). Each is opened in a job once the
// start listens, as a reminder's click is: core's `linkOutcome` says what it opens as the tasks are now, opened as the
// palette's pick is (ADR 239's one way), or what it says instead. It never writes.
import { addressedTask, linkOutcome, logLines } from '@cinnabar/core';
import type { Linker } from '../linker';
import type { HistoryHost } from './phone-history';
import type { RemindersDeps } from './reminders';

/** What opening an address reaches: what a reminder's click does (`RemindersDeps`), and where the addresses come from. */
export interface AddressesDeps extends Pick<
  RemindersDeps,
  'core' | 'post' | 'schema' | 'openTask' | 'openFromOutside' | 'toast' | 'showProblem' | 'note'
> {
  /** The OS's addresses, in a native app; none in a browser. */
  linker: Linker | null;
  /** The page's address as opened, and showing the list's in its place. */
  history: Pick<HistoryHost, 'address' | 'showRoot'>;
}

export function createAddresses(d: AddressesDeps) {
  /** [UI-124] An address, in a job: what it opens as the tasks are now; one that isn't a task's opens nothing. */
  const opened = (url: string) =>
    d.post(async () => {
      const id = addressedTask(url);
      const s = d.schema.value;
      if (id === null || !s) return d.note?.(logLines.link(id === null ? 'unread' : 'not-ready'));
      const outcome = await linkOutcome(d.core, s, id);
      if (outcome.kind !== 'task') {
        d.toast(outcome.say);
        return d.note?.(logLines.link(outcome.kind));
      }
      await d.openFromOutside(() => d.openTask(outcome.select), 'outside'); // [UI-124] as choosing it in quick find does
      d.note?.(logLines.link('task')); // [UI-113] once opened: a failure is the job's error line instead
    }, 'Open a task’s address');

  /**
   * [UI-124] Listens, called once by the start after its job (and the reminders' clicks): in a browser, the page's own
   * address when it names a task, shown as `/` at once so a reload opens the list; in a native app, the OS's.
   */
  const listen = () => {
    const page = d.history.address();
    if (addressedTask(page) !== null) {
      d.history.showRoot();
      opened(page);
    }
    d.linker?.onOpen(opened).catch((error: unknown) => d.showProblem(error, 'Listen for task addresses'));
  };
  return { listen };
}
