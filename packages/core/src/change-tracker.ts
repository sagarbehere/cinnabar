// [SYNC-03] When what is shown is read again (ADR 057): the storage's change signal is the one trigger. A step's own
// write is signalled before its `mutate` resolves, so the job that made it catches up at its end, and a job queued
// behind it sees the new state. A change from elsewhere (sync) posts a job of its own, which first runs the repairs
// (`maintenance`, never inside a refresh), then catches up if nothing has yet. In core so the agent can track changes
// as the app does (ADR 250 decision 16).
import { oneWaiting, type SerialQueue } from './serial-queue';

export interface ChangeTracker {
  /** For the adapter's `onChange`: counts the change, and posts a catch-up job unless one is waiting. */
  changed: () => void;
  /** Inside the start job: hears every change from here on, and queues the start's repairs as the next job (ADR 181). */
  start: (subscribe: (listener: () => void) => unknown) => void;
  /** Refreshes if a change came since the last refresh started; called at the end of a job that may have written. */
  catchUp: () => Promise<void>;
  /**
   * Whether what the last finished refresh loaded is current: no change has come since the
   * refresh that loaded it started. False while a refresh started after a change is still running.
   */
  upToDate: () => boolean;
}

/** A job as it is: what `wrap` does when no caller wraps it. */
const asItIs = (job: () => Promise<void>) => job();

export function trackChanges(o: {
  post: SerialQueue['post'];
  refresh: () => Promise<void>;
  maintenance: () => Promise<unknown>;
  /** Runs the job a change from elsewhere posts (the app: [CMD-33] ADR 242, its loads move rows no one asked to move). */
  wrap?: (job: () => Promise<void>) => Promise<void>;
}): ChangeTracker {
  const wrap = o.wrap ?? asItIs;
  let count = 0;
  let refreshedAt = 0;
  /** The count the last finished refresh started at: what it loaded holds every change up to it. */
  let shownAt = 0;
  const catchUp = async () => {
    if (count === refreshedAt) return;
    const was = refreshedAt;
    const at = count;
    refreshedAt = at; // a change during the refresh moves the count again, and is caught up after it
    try {
      await o.refresh();
      shownAt = at;
    } catch (e) {
      refreshedAt = was; // still to show: the next catch-up tries again (the queue reports this failure)
      throw e;
    }
  };
  const showChanges = oneWaiting(
    o.post,
    // a change a step made is caught up at that step's end; one still to show here came from elsewhere
    () =>
      wrap(async () => {
        await o.maintenance();
        await catchUp();
      }),
    'Show the changes',
  );
  const changed = () => {
    count++;
    showChanges();
  };
  return {
    changed,
    start(subscribe) {
      subscribe(changed); // a change from here on is shown by the catch-up behind the start job
      o.post(async () => void (await o.maintenance()), 'Repair the account'); // ADR 181: after the list, as after any change
    },
    catchUp,
    upToDate: () => count === shownAt,
  };
}
