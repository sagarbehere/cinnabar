import { LOST_GRACE_MS } from '../../../packages/core/src/sync-status';
import { CLICK_GUARD_MS, DOUBLE_CLICK_MS } from '../../../packages/ui/src/logic/timing';

/** How much a slow machine (E2E_SLOW_MACHINE, see playwright.config.ts) stretches a wait. */
export const scaledMs = (ms: number) => (process.env.E2E_SLOW_MACHINE ? ms * 5 : ms);

/**
 * Test-only countdown lengths (`?linger=`), scaled on a slow machine: at 0.7 s a countdown could
 * end before a slow machine got to check it. ×3 still left [UI-46] "removes it at once" (within
 * half a countdown) failing 1 run in 20 on the loaded VPS, so ×5.
 */
export const lingerMs = (ms: number) => scaledMs(ms);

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

/** [CMD-33] Past the click guard after a row leaves: a click counts again by then. */
export const pastClickGuard = () => scaledMs(CLICK_GUARD_MS + AFTER);

/** [UI-76] A test-only wait for a lost connection (`?lostGrace=`), scaled on a slow machine like the countdowns. */
export const lostGraceMs = (ms: number) => scaledMs(ms);

/** [UI-76] Past a lost connection's wait (`ms`: the app's, or a test's shorter one), with room for a connection to a closed port on this machine to fail first. */
export const pastLostGrace = (ms = scaledMs(LOST_GRACE_MS)) => ms + scaledMs(1_000);
