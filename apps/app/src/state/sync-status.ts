// [UI-76] [UI-77] The sync status as the app shows it (ADR 143): storage reports it, core words it; this keeps the
// time it is read at current, every minute and when a lost connection's wait ends, so "5m ago" and the wait move on.
import { syncShown } from '@cinnabar/core';
import type { SyncStatus } from '@cinnabar/storage/adapter';
import { formatAgo, SYNC_TICK_MS, timerNow, windowTimers } from '@cinnabar/ui/logic';
import { computed, ref } from 'vue';
import type { AppState } from './app-state';

export function createSyncStatus(d: { state: AppState; watch: (listener: (status: SyncStatus) => void) => () => void; lostGraceMs?: number }) {
  const now = ref(timerNow());
  const shown = computed(() =>
    syncShown({ relay: d.state.sync.relay, paused: d.state.sync.paused, status: d.state.sync.status, now: now.value, ago: (at) => formatAgo(at, now.value), ...(d.lostGraceMs ? { lostGraceMs: d.lostGraceMs } : {}) }));
  let handle: unknown;
  /** The next tick: in a minute, or sooner when the words change by time alone. */
  const schedule = () => {
    windowTimers.clear(handle);
    const { changesAt } = shown.value;
    handle = windowTimers.set(tick, changesAt === null ? SYNC_TICK_MS : Math.min(SYNC_TICK_MS, changesAt - now.value));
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
