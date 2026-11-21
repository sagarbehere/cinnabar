import { domIdOfKey } from './rows';
import { isDrawn } from './row-height';

/** What `keepInView` reads and does: the row, if drawn; the box it is shown in; a scroll to it by its place; the next frame. */
export interface InViewHost {
  row: () => Element | null;
  box: () => DOMRect | undefined;
  scrollByPlace: () => void;
  nextFrame: (run: () => void) => void;
}

/** R-331: how many frames a revealed row is kept in view while the rows it passed measure themselves. */
const REVEAL_FRAMES = 10;

/**
 * [UI-25] ADR 187 point 4: keeps a row in view for `frames` frames. A virtual list scrolls to a row's place counting the
 * rows passed by their estimate, and each scroll draws and measures more of them (titles wrapped on the phone), moving it
 * down again: until it is drawn, the list scrolls to its place; once drawn, each frame that finds it out of the box brings
 * it in.
 */
export function keepInView(host: InViewHost, frames: number): void {
  const el = host.row();
  const box = host.box();
  const r = el?.getBoundingClientRect();
  if (!el) host.scrollByPlace();
  else if (!box || !r || r.top < box.top || r.bottom > box.bottom) el.scrollIntoView({ block: 'nearest' });
  if (frames > 1) host.nextFrame(() => keepInView(host, frames - 1));
}

/** What `createRevealer` reads and does: a row by its key, the box, a scroll to a key's place, the next frame, whether the list is shown. */
export interface RevealHost {
  row: (key: string) => Element | null;
  box: () => DOMRect | undefined;
  scrollTo: (key: string) => void;
  nextFrame: (run: () => void) => void;
  /** False while the list is hidden (under a screen on the phone, where every size reads 0). */
  shown: () => boolean;
}

/** Whether `el` is drawn and wholly inside `box`. */
const inBox = (el: Element | null, box: DOMRect | undefined): boolean => {
  const r = el?.getBoundingClientRect();
  return !!r && !!box && r.bottom > r.top && r.top >= box.top && r.bottom <= box.bottom;
};

/**
 * [UI-55] R-331: the list's one way to bring a row into view (the active row, the task just made, the entry row):
 * `keepInView` for REVEAL_FRAMES frames. A row is owed until a frame finds it in view: chosen while the list is hidden
 * (under a screen on the phone, where every size reads 0), or not reached before a screen hid it (a task's screen opened
 * from Quick find), it is revealed when the list is `shown()` again. `forget` drops it, and stops a reveal still running,
 * as a newer reveal does: the list calls it when the person moves it themselves (a pointer's choice, a finger, the
 * wheel), so nothing scrolls later unasked.
 */
export function createRevealer(host: RevealHost): {
  reveal: (key: string, row?: () => Element | null) => void;
  shown: () => void;
  forget: () => void;
} {
  let owed: { key: string; row: () => Element | null } | null = null;
  let latest = 0;
  function reveal(key: string, row: () => Element | null = () => host.row(key)) {
    const mine = ++latest;
    owed = { key, row };
    if (!host.shown()) return;
    keepInView(
      {
        row,
        box: host.box,
        scrollByPlace: () => host.scrollTo(key),
        nextFrame: (run) =>
          host.nextFrame(() => {
            if (latest !== mine || !host.shown()) return; // a newer reveal, forgotten, or hidden (still owed)
            if (inBox(row(), host.box())) owed = null;
            run();
          }),
      },
      REVEAL_FRAMES,
    );
  }
  return {
    reveal,
    shown: () => void (owed && reveal(owed.key, owed.row)),
    forget: () => {
      latest++;
      owed = null;
    },
  };
}

/**
 * The task list's revealer: its rows by their DOM id (`domIdOfKey`), its scroller's box, a scroll to a key's place by
 * its index among `keys` (counting the rows above it by their estimate), shown while the scroller has a box at all. The
 * person moving the list (the wheel, a finger, a pointer or a key on it, its scrollbar) forgets a row owed (review F1 of 6d99a9a).
 */
export function listRevealer(o: {
  scroller: () => HTMLElement | undefined;
  keys: () => readonly { key: string }[];
  scrollToIndex: (i: number) => void;
}) {
  const heard = new WeakSet<HTMLElement>();
  const listen = () => {
    const el = o.scroller();
    if (!el || heard.has(el)) return;
    heard.add(el);
    // a key that scrolls it natively (PageDown, End, Space) too; a key that chooses a row reveals that row after (review F1 of 58de869)
    for (const kind of ['wheel', 'touchstart', 'pointerdown', 'mousedown', 'keydown'] as const)
      el.addEventListener(kind, () => revealer.forget(), { passive: true });
  };
  const revealer = createRevealer({
    row: (key) => document.getElementById(domIdOfKey(key)),
    box: () => o.scroller()?.getBoundingClientRect(),
    scrollTo: (key) => {
      const i = o.keys().findIndex((r) => r.key === key);
      if (i >= 0) o.scrollToIndex(i);
    },
    nextFrame: (run) => requestAnimationFrame(run),
    shown: () => isDrawn(o.scroller()),
  });
  return { ...revealer, reveal: (key: string, row?: () => Element | null) => (listen(), revealer.reveal(key, row)) };
}
