// [DATA-03] ADR 073: today advances on its own. The clock is asked once a minute (`createTodayTick`)
// while the window is shown, and as soon as it is shown again (`PageLife`, ADR 175), so an app left open overnight
// moves to the new day.
import { dayOf, type Clock } from '@cinnabar/core';
import { createTodayTick, windowTimers } from '@cinnabar/ui/logic';
import type { PageLife } from './page-life';

/** Calls `newDay` when the clock's date or zone changes (ADR 073 decision 10); refreshing is the caller's (it posts a queued job). Returns its stop. */
export function watchToday(clock: Clock, newDay: () => void, life: Pick<PageLife, 'shown' | 'onShown' | 'onHidden'>): () => void {
  return createTodayTick({ timers: windowTimers, life, day: () => dayOf(clock), changed: newDay }).stop;
}
