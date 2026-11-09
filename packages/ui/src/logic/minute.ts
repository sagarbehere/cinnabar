// [UI-99] [UI-100] ADR 200 decision 13: the clock's minute, reactive, for what a passing time recolours (a due chip
// turning red), without a re-query. The app provides it from its clock ([DATA-03]); without one, nothing moves.
import { inject, shallowRef, type InjectionKey, type Ref } from 'vue';
import { whileShown, type ShownLife, type Timers } from './timing';

const MINUTE_MS = 60_000;
const startOf = (ms: number) => Math.floor(ms / MINUTE_MS) * MINUTE_MS;

/**
 * [UI-100] The minute (epoch ms at its start): it moves at each minute's start while the page is shown, and at once as it
 * is shown again (`whileShown`). `now` is the clock's, in epoch ms.
 */
export function createMinute(o: { timers: Timers; life: ShownLife; now: () => number }): { minute: Readonly<Ref<number>>; stop: () => void } {
  const minute = shallowRef(startOf(o.now()));
  const ticks = whileShown({ timers: o.timers, life: o.life, everyMs: () => startOf(o.now()) + MINUTE_MS - o.now(), run: () => (minute.value = startOf(o.now())) });
  return { minute, stop: ticks.stop };
}

export const MINUTE: InjectionKey<Readonly<Ref<number>>> = Symbol('minute');
/** The app's minute; without one (a story), the earliest, so no chip turns red by the minute. */
export const useMinute = (): Readonly<Ref<number>> => inject(MINUTE, () => shallowRef(Number.NEGATIVE_INFINITY), true);
