// [DATA-03] ADR 073: today advances on its own. The clock is asked once a minute (`createTodayTick`)
// and as soon as the window is shown again, so an app left open overnight moves to the new day.
import type { Clock } from '@cinnabar/core';
import { createTodayTick, windowTimers } from '@cinnabar/ui/logic';

/** Calls `newDay` when the clock's date changes; refreshing is the caller's (it posts a queued job). */
export function watchToday(clock: Clock, newDay: () => void): void {
  const tick = createTodayTick({ timers: windowTimers, today: () => clock.today(), changed: newDay });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tick.check();
  });
}
