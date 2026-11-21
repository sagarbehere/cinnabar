// [UI-76] [UI-77] The sync status as the app shows it (ADR 143): storage reports it, core words it; this reads it again
// when a lost connection's wait ends, and its times ("since 09:14", ADR 194) follow the day as `today` moves on.
import { syncShown, type TimeFormat } from '@cinnabar/core';
import type { SyncStatus } from '@cinnabar/storage/adapter';
import { formatStatusTime, timerNow, windowTimers } from '@cinnabar/ui/logic';
import { computed, ref } from 'vue';
import type { AppState } from './app-state';

export function createSyncStatus(d: {
  state: AppState;
  watch: (listener: (status: SyncStatus) => void) => () => void;
  timeZone: () => string;
  timeFormat: () => TimeFormat;
  lostGraceMs?: number;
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
  }
  d.watch((status) => {
    d.state.sync.status = status;
    tick();
  });
  return { shown };
}
