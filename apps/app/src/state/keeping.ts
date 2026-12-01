// [UI-40] Keeping the data in a browser (ADR 148): the state Settings → Data shows, read when it opens, and the
// asks: *Protect it*, *Start syncing*, a joined account once it has opened, and the app installed on an iPhone or iPad
// at launch. A native app has none (`keeping` null).
import type { ShowProblem } from '../errors';
import { keepWords, takeAskToKeep } from '@cinnabar/core';
import type { LocalState } from '@cinnabar/storage/adapter';
import { computed } from 'vue';
import type { DataKeeping } from '../keep-data';
import type { SectionDeps } from '../runner';
import type { AppState } from './app-state';

export interface KeepingDeps extends Pick<SectionDeps, 'post'> {
  state: AppState;
  keeping: DataKeeping | null;
  localState: LocalState;
  /** [UI-73] An error outside any job, toasted at once (R-470). */
  showProblem: ShowProblem;
}

export function createKeeping(d: KeepingDeps) {
  const { state, keeping } = d;
  /** Inside a job: what the browser says now. */
  const read = async () => {
    if (keeping) state.keep = await keeping.read();
  };
  /**
   * Asks, outside the queue: Firefox waits for the person, and a job that waited would hold every key behind it
   * for as long (ADR 177). The answer is shown in its own job.
   */
  const ask = () => {
    if (!keeping) return;
    keeping.ask().then(
      (answer) => d.post(() => void (state.keep = answer), 'Show whether the data is kept'),
      (error: unknown) => d.showProblem(error, 'Ask the browser to keep the data'),
    );
  };
  /**
   * At start: a join left a note to ask once the joined account has opened ([UI-40]); the app installed on an iPhone or
   * iPad asks while the data isn't kept (ADR 148's amendment).
   */
  const start = async () => {
    const asked = await takeAskToKeep(d.localState); // taken everywhere: a native app has nothing to ask, and keeps no note
    await read();
    if (asked || (keeping?.asksAtLaunch && state.keep !== 'protected')) ask();
  };
  /** Settings → Data's words for it (core's), or null where it doesn't apply. */
  const shown = computed(() =>
    state.keep ? keepWords(state.keep, state.sync.relay !== null, keeping?.safariTab) : null,
  );
  return { read, ask, start, shown };
}
