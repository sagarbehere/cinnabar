// [UI-76] [UI-77] The sync status as the app shows it (ADR 143): storage reports it, core words it; this reads it again
// when a lost connection's wait ends, and its times ("since 09:14", ADR 194) follow the day as `today` moves on.
// [UI-113] ADR 243 decisions 4 and 6: its changes, and sync after the start, as the diagnostic log's lines.
import {
  connectionStep,
  START_SYNC_BUDGET_MS,
  startSyncLine,
  syncShown,
  type SyncDrop,
  type TimeFormat,
} from '@cinnabar/core';
import type { SyncStatus } from '@cinnabar/storage/adapter';
import { formatStatusTime, timerNow, windowTimers } from '@cinnabar/ui/logic';
import { computed, ref } from 'vue';
import type { AppState } from './app-state';
import type { HeldLog } from '../held-log';

export function createSyncStatus(d: {
  state: AppState;
  watch: (listener: (status: SyncStatus) => void) => () => void;
  timeZone: () => string;
  timeFormat: () => TimeFormat;
  lostGraceMs?: number;
  /** [UI-113] Where its lines go (ADR 243 decision 2), and the time since the page loaded, which the start's is judged by. */
  held: HeldLog | null;
  sinceLoad: () => number;
  onShown: (listener: () => void) => void;
}) {
  const now = ref(timerNow());
  const shown = computed(() => {
    const zone = d.timeZone(); // the device's as it is now (ADR 073 decision 10)
    const timeOf = (at: number) => formatStatusTime(at, d.state.today, zone, d.timeFormat()); // B-125: [UI-98]
    return syncShown({
      relay: d.state.sync.relay,
      paused: d.state.sync.paused,
      status: d.state.sync.status,
      now: now.value,
      timeOf,
      ...(d.lostGraceMs ? { lostGraceMs: d.lostGraceMs } : {}),
    });
  });
  let handle: unknown;
  /** Read again when the words change by time alone: a lost connection's wait ending. */
  const schedule = () => {
    windowTimers.clear(handle);
    const { changesAt } = shown.value;
    if (changesAt !== null) handle = windowTimers.set(tick, changesAt - now.value);
  };
  function tick() {
    now.value = timerNow();
    schedule();
    noteChange(); // a lost connection's grace ending is a change too
  }
  const noteChange = syncLines(d, () => shown.value);
  d.watch((status) => {
    d.state.sync.status = status;
    tick(); // its line too
  });
  return { shown };
}

/**
 * [UI-113] ADR 243: each change of sync as shown, a line (decision 4); and sync after the start, judged at each change,
 * by a timer at the budget and at each showing (a page iOS froze past it), by the clock (decision 6): written once.
 */
function syncLines(
  d: { state: AppState; held: HeldLog | null; sinceLoad: () => number; onShown: (listener: () => void) => void },
  shown: () => ReturnType<typeof syncShown>,
) {
  const { held } = d;
  if (!held) return () => undefined;
  let drop: SyncDrop = null;
  let started = false;
  const atStart = () => {
    if (started) return;
    const { done, line } = startSyncLine({ shown: shown(), status: d.state.sync.status, ms: d.sinceLoad() });
    started = done;
    if (line) held.write('sync start', { step: 'connection', detail: line });
  };
  windowTimers.set(atStart, Math.max(0, START_SYNC_BUDGET_MS - d.sinceLoad()));
  d.onShown(atStart);
  return () => {
    const step = connectionStep({ drop, shown: shown(), status: d.state.sync.status, now: timerNow() });
    drop = step.drop;
    if (step.line) held.write(step.line.key, { step: 'connection', detail: step.line.detail });
    atStart();
  };
}
