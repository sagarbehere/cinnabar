import { domIdOfKey } from './rows';
import { isDrawn } from './row-height';

/**
 * [UI-55] ADR 239: how a chosen row is brought into view. `step`: the least that shows it whole (a key, a task just made,
 * the entry row). `jump`: chosen from outside the list (Quick find, a reminder, *Open its series*), placed `JUMP_AT` down.
 */
export type Reveal = 'step' | 'jump';
/** A jump past its first frame, whose row the list moved: placed `JUMP_AT` down until the frames end. */
type Revealing = Reveal | 'placing';

/** What `keepInView` reads and does: the row, if drawn; the box it is shown in; a scroll to it by its place; a scroll by pixels; the next frame. */
export interface InViewHost {
  row: () => Element | null;
  box: () => DOMRect | undefined;
  scrollByPlace: () => void;
  scrollBy: (dy: number) => void;
  nextFrame: (run: () => void) => void;
}

/** [UI-55] ADR 239 decision 1: where a jump places its row's top, as a share of the list's height from its top. */
const JUMP_AT = 1 / 4;
/** …and decision 2: a row drawn whole with its top above this share of the list stays where it is. */
const JUMP_KEEPS_ABOVE = 2 / 3;

/** A row's or the list's top and bottom, as `getBoundingClientRect` gives them. */
type Span = Pick<DOMRect, 'top' | 'bottom'>;

/** [UI-55] ADR 239 decision 2: whether a drawn row is already where a jump would leave it: whole, its top in the list's top two-thirds. */
export function jumpKeeps(row: Span, box: Span): boolean {
  return (
    row.top >= box.top && row.bottom <= box.bottom && row.top <= box.top + (box.bottom - box.top) * JUMP_KEEPS_ABOVE
  );
}

/**
 * [UI-55] ADR 239 decisions 1, 2: how far a jump scrolls the list (positive: the rows move up) to place a drawn row: its
 * top `JUMP_AT` down the list, or at the list's top when the row is taller than what stays below that. The list's own
 * ends stop the scroll short.
 */
export function jumpShift(row: Span, box: Span): number {
  const height = box.bottom - box.top;
  const tall = row.bottom - row.top > height * (1 - JUMP_AT);
  return row.top - (tall ? box.top : box.top + height * JUMP_AT);
}

/** R-331: how many frames a revealed row is kept in view while the rows it passed measure themselves. */
const REVEAL_FRAMES = 10;

/**
 * [UI-25] ADR 187 point 4: keeps a row in view for `frames` frames. A virtual list scrolls to a row's place counting the
 * rows passed by their estimate, and each scroll draws and measures more of them (titles wrapped on the phone), moving it
 * down again: until it is drawn, the list scrolls to its place; once drawn, each frame that finds it out of the box brings
 * it in.
 */
export function keepInView(host: InViewHost, frames: number, how: Revealing = 'step'): void {
  const el = host.row();
  const box = host.box();
  const r = el?.getBoundingClientRect();
  // ADR 239 decision 2: a jump whose row is already well placed, when it starts, only keeps it in view, as a step does
  if (how === 'jump' && r && box && jumpKeeps(r, box)) return keepInView(host, frames, 'step');
  if (!el) host.scrollByPlace();
  else bringIn(host, el, how);
  // once moved, a jump keeps placing its row (not `jumpKeeps`) while the rows it passed measure themselves
  if (frames > 1) host.nextFrame(() => keepInView(host, frames - 1, how === 'jump' ? 'placing' : how));
}

/** One frame's move of a drawn row: a step's least scroll that shows it whole, or a jump's place (`jumpShift`). */
function bringIn(host: InViewHost, el: Element, how: Revealing): void {
  const box = host.box();
  const r = el.getBoundingClientRect();
  if (!box) return el.scrollIntoView({ block: 'nearest' });
  if (how === 'step') {
    if (r.top < box.top || r.bottom > box.bottom) el.scrollIntoView({ block: 'nearest' });
    return;
  }
  const dy = jumpShift(r, box);
  if (Math.abs(dy) >= 1) host.scrollBy(dy); // a pixel's rounding is no move
}

/** What `createRevealer` reads and does: a row by its key, the box, a scroll to a key's place, the next frame, whether the list is shown. */
export interface RevealHost {
  row: (key: string) => Element | null;
  box: () => DOMRect | undefined;
  /** Scrolls to a key's place, for a jump with its row at the list's top (then placed once drawn). */
  scrollTo: (key: string, how: Reveal) => void;
  scrollBy: (dy: number) => void;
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
  reveal: (key: string, row?: () => Element | null, how?: Reveal) => void;
  shown: () => void;
  forget: () => void;
} {
  let owed: { key: string; row: () => Element | null; how: Reveal } | null = null;
  let latest = 0;
  function reveal(key: string, row: () => Element | null = () => host.row(key), how: Reveal = 'step') {
    const mine = ++latest;
    owed = { key, row, how };
    if (!host.shown()) return;
    keepInView(
      {
        row,
        box: host.box,
        scrollByPlace: () => host.scrollTo(key, how),
        scrollBy: host.scrollBy,
        nextFrame: (run) =>
          host.nextFrame(() => {
            if (latest !== mine || !host.shown()) return; // a newer reveal, forgotten, or hidden (still owed)
            if (inBox(row(), host.box())) owed = null;
            run();
          }),
      },
      REVEAL_FRAMES,
      how,
    );
  }
  return {
    reveal,
    shown: () => void (owed && reveal(owed.key, owed.row, owed.how)),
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
  scrollToIndex: (i: number, how: Reveal) => void;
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
    scrollTo: (key, how) => {
      const i = o.keys().findIndex((r) => r.key === key);
      if (i >= 0) o.scrollToIndex(i, how);
    },
    scrollBy: (dy) => o.scroller()?.scrollBy({ top: dy }),
    nextFrame: (run) => requestAnimationFrame(run),
    shown: () => isDrawn(o.scroller()),
  });
  return {
    ...revealer,
    reveal: (key: string, row?: () => Element | null, how?: Reveal) => (listen(), revealer.reveal(key, row, how)),
    /** [UI-110] ADR 239 decision 3: the list at its top (the morning summary's Today), any row owed forgotten. */
    toTop: () => {
      revealer.forget();
      o.scroller()?.scrollTo({ top: 0 });
    },
  };
}
