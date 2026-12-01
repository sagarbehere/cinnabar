/**
 * [UI-17] How long a task that stops matching the view stays in place, with its countdown ring.
 * The one definition: the app store, the list and the stories all use this (tests shorten it with
 * the dev-only `?linger=` URL hook).
 */
export const LINGER_MS = 5_000;

/**
 * [CMD-33] ADR 192: how long a task completed or reopened out of the view stays, ticked (or not), with no ring, before
 * it leaves. The dev-only `?linger=` hook sets it too, as it sets the countdown.
 */
export const COMPLETE_LINGER_MS = 2_000;

/**
 * [CMD-33] ADR 242: after the open list's rows change, a click on a task is ignored this long: it was aimed at the rows
 * as they were (the row below a completed task slid under the pointer, another device's task pushed the rows down).
 */
export const CLICK_GUARD_MS = 500;

/**
 * [CMD-33] ADR 242's amendment, decision 2: the guard's window ends at the latest this long after the move, painted or
 * not, so a page that draws nothing (hidden, a sleeping display) never keeps it open: the guard fails open.
 */
export const CLICK_GUARD_CAP_MS = 1_500;

/**
 * [CMD-33] ADR 242's amendment, decision 3: how long the guard keeps a move's window, longer than any swipe is held: a
 * swipe let go after later moves is judged by the move before its touch-down.
 */
export const CLICK_GUARD_KEEP_MS = 60_000;

/**
 * [UI-18] [UI-69] How far (in px) a press must move before it is a drag; a click whose press moved
 * less is a click (it may open the row editor), not the end of a drag.
 */
export const DRAG_START_PX = 5;

/** [UI-18] ADR 191: how near the list's top or bottom edge (in px) a drag scrolls it by itself, and how far a frame at most (at the edge or past it). */
export const EDGE_SCROLL_ZONE_PX = 48;
export const EDGE_SCROLL_MAX_PX = 14;

/** A pointer's place on the screen, in the window's coordinates. */
export interface Point {
  x: number;
  y: number;
}

/**
 * [UI-18] [UI-26] R-301: whether a press has moved `DRAG_START_PX` from where it went down: from then on it is a drag, a
 * scroll or a swipe, and never a click or a long-press. The one answer, so one press is never two of them.
 */
export const movedPast = (from: Point, to: Point): boolean => Math.hypot(to.x - from.x, to.y - from.y) >= DRAG_START_PX;

/** [UI-26] ADR 173 decision 3: how far across its row a swipe must go, as a share of the row's width, to do something. */
export const SWIPE_FRACTION = 1 / 3;
/**
 * [UI-26] [UI-18] How long after a swipe's or a drag's lift the click it may send is swallowed: a mouse's comes at once, a
 * touch's at once or never; a press anywhere ends it sooner, so a later tap or key is never taken (review N1 of 27a6765).
 */
export const LIFT_CLICK_MS = 100;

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
 * [CMD-33] ADR 242: the clock an input event's `timeStamp` is on (the page's, since it loaded): when a press or click
 * happened, not when the page got to it, so a busy page judges it as it was.
 */
export const inputNow = (): number => performance.now();

/** [UI-92] ADR 177: a queued job running longer than this says the app is working (well past [UI-36]'s budget for opening a view, so ordinary work never flickers it). */
export const BUSY_AFTER_MS = 1_000;
/** [UI-92] ADR 177: …and after this long, how to get out of a hang (twice the slowest job measured on an iPhone, B-47). */
export const BUSY_LONG_MS = 30_000;

/** [UI-23] ADR 171: how often the scanner reads the camera's picture for a code (a read of an 800 × 600 picture: tests/perf/scan.test.ts). */
export const SCAN_EVERY_MS = 150;
/** The widest picture the scanner reads, in pixels: a phone's camera picture scaled down, enough for a code on a screen. */
export const SCAN_PICTURE_MAX_PX = 800;
/** The camera's width the scanner asks for, in pixels: a code on another device's screen stays sharp at it. */
export const SCAN_CAMERA_IDEAL_PX = 1280;

/** [UI-72] How long a toast stays, and how long it stays again once the pointer and focus have left it (Q9, ADR 060). */
export const TOAST_MS = 6_000;
/** [UI-72] The same on the phone, where a toast is large (ADR 060's amendment, the owner, 2026-10-31; 2 s since ADR 192). */
export const TOAST_PHONE_MS = 2_000;

/** [UI-25] ADR 187 point 4: how long the task the phone's sheet made is ringed once the sheet closes. */
export const MADE_MARK_MS = 1_500;

/** [UI-83] P2: the longest a phone screen waits for its mark to be painted, for a page hidden while it waits (it paints nothing); far longer than a frame. */
export const PAINT_WAIT_MS = 1_000;
/**
 * [UI-83] P2: how long iOS takes, after a paint, to take its back-swipe picture of the screen: 2 frames weren't enough
 * and 500 ms was; 150 ms, confirmed on the owner's iPhone (2026-10-31).
 */
export const PICTURE_WAIT_MS = 150;

/** Timers that can be injected: the browser's in the app, fake ones in tests. */
export interface Timers {
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

/** The browser's timers, for the app; tests pass fake ones. */
export const windowTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

/** The browser's wait: resolves after `ms`, for a module that takes its wait injected (tests pass one on their own clock). */
export const windowWait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The browser's interval: `tick` every `ms`, until the function it hands back is called. */
export const windowEvery = (ms: number, tick: () => void): (() => void) => {
  const id = setInterval(tick, ms);
  return () => clearInterval(id);
};

/** [UI-50] R-206: how long a touch or pen press is held before it acts as a right-click (iOS's own long-press is about this). */
export const LONG_PRESS_MS = 500;
/** The longest delay a browser's timer takes (2³¹ − 1 ms): a longer one fires at once. Reka's own long-press is set to it, so it never fires. */
export const NEVER_MS = 2_147_483_647;

/** [UI-21] How long the view editor waits after the last edit before rerunning its live preview. */
export const PREVIEW_DEBOUNCE_MS = 120;

/** [EXP-01] How long a download's object URL is kept after its click, so the browser has started reading it. */
export const DOWNLOAD_URL_MS = 1_000;

/** [UI-81] How often a visible window looks for a new version; it looks too each time it is shown again (ADR 147 decision 5). */
export const UPDATE_CHECK_MS = 15 * 60_000;
/** [UI-81] ADR 219 amendment 2: how often the Mac app's release build asks the website for the latest release (decision 7's times). */
export const MAC_UPDATE_CHECK_MS = 6 * 60 * 60_000;

/** What a job run while the page is shown reads of it (the app's `PageLife`): whether it is shown, and when that changes. */
export interface ShownLife {
  shown: () => boolean;
  onShown: (listener: () => void) => void;
  onHidden: (listener: () => void) => void;
}

/**
 * R-306: runs `run` every `everyMs` while the page is shown (a function: asked before each wait), each run starting the
 * wait again; none while it is hidden (the timer stops). Shown again, it runs at once. Starting doesn't run it. Its jobs:
 * the update check ([UI-81]) and the minute ([UI-100]), whose turn notices a new day ([DATA-03]). Returns how to stop.
 */
export function whileShown(o: { timers: Timers; life: ShownLife; everyMs: number | (() => number); run: () => void }): {
  stop: () => void;
} {
  const every = typeof o.everyMs === 'number' ? () => o.everyMs as number : o.everyMs;
  let handle: unknown = null;
  let stopped = false;
  const clear = () => {
    if (handle !== null) o.timers.clear(handle);
    handle = null;
  };
  const wait = (ms: number) => {
    clear();
    if (!stopped && o.life.shown()) handle = o.timers.set(runNow, ms);
  };
  function runNow() {
    if (stopped || !o.life.shown()) return;
    o.run();
    wait(every());
  }
  o.life.onShown(runNow);
  o.life.onHidden(clear);
  wait(every());
  return { stop: () => ((stopped = true), clear()) };
}

/** [UI-81] How long *Reload to update* waits for the changes already made to be stored before it reloads anyway. */
export const RELOAD_WRITES_WAIT_MS = 3_000;
/** [UI-81] …and how often it looks while it waits. */
export const RELOAD_WRITES_POLL_MS = 50;

/** [CMD-53] ADR 176 (D57): how long an erase waits for every window to let go of the old database (Evolu's own wait for a held one). */
export const ERASE_WAIT_MS = 10_000;
/** [CMD-53] …and the first wait before trying a still-held file again; each later one doubles. */
export const ERASE_RETRY_MS = 50;

/** [CMD-28] B-58 (D63): how long a character typed for a field a key before it opens waits for that field to take the focus. */
export const TYPE_AHEAD_WAIT_MS = 500;

/**
 * [UI-113] ADR 223's second amendment: while a probe of the database runs as the page is shown again, a tick this often;
 * a longer gap between ticks is the page itself paused (frozen, or its thread busy), not the database waiting.
 */
export const PAUSE_TICK_MS = 100;

/**
 * [UI-113] ADR 224's amendment: how long a slow line waits for Evolu's workers to send what they recorded, before it is
 * written with what came (a worker that doesn't answer in time is named so): long enough for a worker slow after a freeze.
 */
export const TRACE_COLLECT_MS = 15_000;

/**
 * [UI-113] ADR 232 decision 3: how often the page tells the shell it runs during a background wake, so a wake iOS ends
 * says when the page last ran, to the second.
 */
export const WAKE_ALIVE_MS = 1_000;

/** [UI-113] ADR 224 decision 1: how often each hop of the unlock trace is sampled: three of the page's ticks. */
export const TRACE_EVERY_MS = 3 * PAUSE_TICK_MS;
/** [UI-113] ADR 224 decision 1: how long every hop must be fast for the trace to stop. */
export const TRACE_SETTLED_MS = 2_000;
/** [UI-113] ADR 224 decision 1: the longest a trace runs. */
export const TRACE_MAX_MS = 30_000;
/** [UI-113] How long the trace waits for the shell's word on the device before writing without it. */
export const TRACE_DEVICE_WAIT_MS = 3_000;
