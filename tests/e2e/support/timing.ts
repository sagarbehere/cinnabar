import {
  CLICK_GUARD_MS,
  COMPLETE_LINGER_MS,
  DOUBLE_CLICK_MS,
  LONG_PRESS_MS,
} from '../../../packages/ui/src/logic/timing';
import type { Page } from '@playwright/test';
import { hangBoundMs, slowMachineMs } from '../../../scripts/lib/load-limits';

/** A wait as a slow machine (E2E_SLOW_MACHINE, see playwright.config.ts) takes it (`load-limits.ts` owns the factor). */
export const scaledMs = (ms: number) => slowMachineMs(ms);

/**
 * ADR 217: a bound a test sets on waiting for something (an expect's, a poll's, a test's own): it only catches a hang,
 * so it is stretched as the config's defaults are, by a slow machine and by the full run's factor. A bound a test
 * asserts as promptness ("removes it at once") is written as it is, never through this.
 */
export const hangMs = (ms: number) => hangBoundMs(ms);

/** An expect's or a poll's own bound, as `hangMs`: `toBeVisible(within(30_000))`. */
export const within = (ms: number) => ({ timeout: hangMs(ms) });

/** Test-only countdown lengths (`?linger=`), scaled on a slow machine: at 0.7 s a countdown could end before a slow machine got to check it. */
const lingerMs = (ms: number) => scaledMs(ms);

// R-311: the countdowns a test opens the app with, named by what the test does while they run.
/** [UI-17] For a test that only waits for the task to leave. */
export const SHORT_LINGER = lingerMs(700);
/**
 * [UI-17] For checks made while it runs (where a task goes, `leaving`, the toast, the ring, a pause), then a wait for
 * the task to leave: at 0.7 s the checks could outlast it on a loaded machine and find the row gone (FLAKY in the full
 * run of 68d289b).
 */
export const WATCHED_LINGER = lingerMs(3000);
/** [UI-17] For checks made while it runs, with no wait for it to end; or so a task gone within an expect's wait left at once. */
export const LONG_LINGER = 60_000;

/**
 * [UI-17] [UI-46] How long a test waits for a task to leave after its countdown (`ms`: the countdown, already scaled):
 * the countdown, then an expect's usual wait for the list to refresh and draw it gone. A bound of a few countdowns
 * alone (2.8 s at 0.7 s) left no room on a loaded machine (the FLAKY inbox tests of 2026-10-26). A test that promises
 * the task goes at once says so with its own bound.
 */
export const pastCountdown = (ms: number) => ms + hangMs(5_000);

/**
 * [CMD-33] ADR 192: how long a test that sets no `?linger=` waits for a completed task to leave (one that sets it waits
 * `pastCountdown` of its own: the hook sets a completion's time too). A check made while it stays opens the app with
 * `WATCHED_LINGER` or `LONG_LINGER` (R-311): the 2 s isn't scaled on a slow machine.
 */
export const pastCompleteLinger = () => pastCountdown(COMPLETE_LINGER_MS);

/** [UI-55] [UI-69] A test-only wait for a second click (`?dblclick=`), scaled on a slow machine like the countdowns. */
export const doubleClickMs = (ms: number) => scaledMs(ms);

/**
 * Room after a product wait before a test acts on its end, for the page's timer to have fired
 * (the specs used 100–400 ms before; read against their traces when R-14 named it).
 */
const AFTER = 200;

/**
 * [UI-55] [UI-69] Past the wait for a second click: a single click has counted as one by then. `ms`:
 * the app's wait when a test shortened it (`?dblclick=`, already scaled).
 */
export const pastDoubleClick = (ms = scaledMs(DOUBLE_CLICK_MS)) => ms + scaledMs(AFTER);

/** [UI-62] Past a long-press's time: a press held this long has acted, or (where it shouldn't) would have. */
export const pastLongPress = () => scaledMs(LONG_PRESS_MS * 2);

/** [CMD-33] Past the click guard after a row leaves: a click counts again by then. */
export const pastClickGuard = () => scaledMs(CLICK_GUARD_MS + AFTER);

/** [CMD-33] ADR 241: a stay (`ms`, already scaled) and a beat after: long enough that a row not held would have left. */
export const pastStay = (ms: number) => ms + scaledMs(AFTER);

/** [UI-76] A test-only wait for a lost connection (`?lostGrace=`), scaled on a slow machine like the countdowns. */
export const lostGraceMs = (ms: number) => scaledMs(ms);

/** [UI-76] Past a lost connection's wait (`ms`: a test's, shortened by `?lostGrace=`), with room for a connection to a closed port on this machine to fail first. */
export const pastLostGrace = (ms: number) => ms + hangMs(1_000);

/** ADR 186: how long after the queue is idle a step's drawing may still run, at 4 times slower (the sweep's frames after its job). */
export const DRAWING_AFTER_IDLE_MS = 500;

/**
 * [CMD-53] How long a test waits for the window to start over after *Erase…*: the old files let go, the reload, a new
 * account opened and its list drawn. Seconds in WebKit under the full run's load, past an expect's usual 5 s (the FLAKY of
 * erase.spec.ts:97 in the full run of c0db94f, whose passing runs take about 8 s in all).
 */
export const START_OVER_MS = hangMs(15_000);

/** `count` frames pass in the page: what a frame or two of drawing would do (a scroll, a measure) has been done. A wait on frames, not on time. */
export const framesPass = (page: Page, count = 10): Promise<void> =>
  page.evaluate(
    (n) =>
      new Promise<void>((done) => {
        let left = n;
        const frame = () => (--left ? requestAnimationFrame(frame) : done());
        requestAnimationFrame(frame);
      }),
    count,
  );
