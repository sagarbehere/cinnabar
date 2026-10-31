// [DATA-03] ADR 073: today advances on its own. The clock is asked once a minute (`createTodayTick`)
// and as soon as the window is shown again (`PageLife`, ADR 175), so an app left open overnight moves to the new day.
import { dayOf, type Clock } from '@cinnabar/core';
import { createTodayTick, windowTimers } from '@cinnabar/ui/logic';
import type { PageLife } from './page-life';

/** Calls `newDay` when the clock's date or zone changes (ADR 073 decision 10); refreshing is the caller's (it posts a queued job). */
export function watchToday(clock: Clock, newDay: () => void, onShown: PageLife['onShown']): void {
  const tick = createTodayTick({ timers: windowTimers, day: () => dayOf(clock), changed: newDay });
  onShown(() => tick.check());
}
