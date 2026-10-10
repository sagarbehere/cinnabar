/**
 * [UI-17] How long a task that stops matching the view stays in place, with its countdown ring.
 * The one definition: the app store, the list and the stories all use this (tests shorten it with
 * the dev-only `?linger=` URL hook).
 */
export const LINGER_MS = 5_000;

/**
 * [CMD-33] After a row leaves the list, clicks on a checkbox are ignored this long: the row below
 * has just slid under the pointer, and a quick double-click must not complete it too.
 */
export const CLICK_GUARD_MS = 500;

/**
 * [UI-55] [UI-69] How long a click on a selected task waits for a second click before it counts as
 * a single click (a double-click opens the detail pane instead).
 */
export const DOUBLE_CLICK_MS = 300;

/**
 * [UI-17] [CMD-33] Milliseconds for timers (countdowns, the click guard). Never a date: dates and
 * "today" come from the core Clock.
 */
export const timerNow = (): number => Date.now();

/**
 * [UI-73] ADR 053: a queued job that hasn't settled after this long is released and reported as a
 * storage fault (only storage can leave one hanging; importing 2,000 tasks takes 0.6 s).
 */
export const QUEUE_WATCHDOG_MS = 10_000;

/** [UI-72] How long a toast stays, and how long it stays again once the pointer and focus have left it (Q9, ADR 060). */
export const TOAST_MS = 6_000;
