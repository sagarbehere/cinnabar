// [UI-90] ADR 175 decision 1: the page's lifecycle, owned here alone. The app is hidden when the page's visibility goes
// to hidden (switched away from, locked, minimised, the app switcher: measured on the owner's iPhone, ADR 175), with
// `pagehide` as a second chance as the page goes; shown when it is visible again. Nothing else listens to these. A hide
// is told once, however many of those words it comes with (`pagehide` after a hidden visibility, a second hidden as a
// card is swiped away), and each showing says how long the page was hidden, and the page's whole hidden time so far is
// asked here, so no listener keeps its own copy of when a hide began.
// [UI-90] Each window also has an id, and holds a lock named for it while it lives, so another window can tell which
// windows are still open (what a gone one kept may come back; an open one still holds its own).
import { STORAGE_NAME } from '@cinnabar/core/app-info';
import { reportError } from './errors';

const WINDOW_LOCK = `${STORAGE_NAME}:window:`;

/** A showing of the page: how long the hide before it lasted, and when it ended in the next hide, by `now`. */
export interface Showing {
  hiddenMs: number | null;
  /** When the page was hidden again after this showing, once that hide is told; null while it is still shown. */
  hiddenAgainAt: () => number | null;
  /** Settles at that hide, with its time. */
  hiddenAgain: Promise<number>;
}

/** A moment of the page's life, to ask later whether the page was shown from it on (`PageLife.shownThroughout`). */
interface ShownMark {
  readonly shown: boolean;
  readonly hides: number;
}

/** Who hears the page being hidden and shown (the minute, the new version's check, the store). */
export interface PageLife {
  /** Whether the page is shown now. */
  shown: () => boolean;
  /** Each showing after a hide, with how long it was hidden (null: a page loaded hidden, as for a wake, shown for the first time). */
  onShown: (listener: (showing: Showing) => void) => void;
  /** Once a hide. */
  onHidden: (listener: () => void) => void;
  /**
   * All the time the page has been hidden since it loaded, by `now`: each hide told, to its showing, and the one going on
   * now so far. A page loaded hidden counts from its first word of a hide (a wake's job frozen in it is timed from there).
   */
  hiddenTotalMs: () => number;
  /** This moment, for `shownThroughout`. */
  mark: () => ShownMark;
  /** The page's load: a page loaded hidden (iOS's launch for a wake) was not shown at it. */
  loaded: ShownMark;
  /**
   * Whether the page was shown at `mark` and has been ever since: no hide told after it. What a paint after the mark
   * tells is then the page's own time, not a hide's (a page loaded hidden paints only once first shown, maybe hours later).
   */
  shownThroughout: (mark: ShownMark) => boolean;
  /** This window's id, for this page's life. */
  window: string;
  /** The ids of the app's windows open now on this device, this one among them. */
  openWindows: () => Promise<ReadonlySet<string>>;
}

/** What the module reads of the page: its visibility, and the events. */
export interface PageEvents {
  doc: Pick<Document, 'visibilityState' | 'addEventListener'>;
  win: Pick<Window, 'addEventListener'>;
  locks: Pick<LockManager, 'request' | 'query'>;
  /** A new window's id (`crypto.randomUUID`). */
  newId: () => string;
  /** The clock the hide's time is kept by (`timerNow`). */
  now: () => number;
}

export function createPageLife({ doc, win, locks, newId, now }: PageEvents): PageLife {
  const id = newId();
  locks
    .request(`${WINDOW_LOCK}${id}`, () => new Promise<never>(() => undefined)) // held until the page goes
    .catch((error: unknown) => reportError('holding this window’s lock', error)); // then a later start may take its text (D84)
  const shown: ((showing: Showing) => void)[] = [];
  const hidden: (() => void)[] = [];
  let hiddenAt: number | null = null;
  /** The hides that ended in a showing, summed. */
  let hiddenBeforeMs = 0;
  /** How long the hide told and going on now has lasted (0 while shown). */
  const thisHideMs = () => (told && hiddenAt !== null ? now() - hiddenAt : 0);
  /** Whether the page has been shown: a page loaded hidden (for a wake) shows the first time with no hide behind it. */
  let shownOnce = doc.visibilityState !== 'hidden';
  /** Whether this hide has been told: its later words (a second hidden, `pagehide`) are the same hide. */
  let told = false;
  /** Whether the hide told came after a showing: only such a hide gives the next showing its length. */
  let afterShowing = false;
  /** How many hides have been told. */
  let hides = 0;
  /** The showing going on now, ended by the next hide told. */
  let showingNow: { end: (at: number) => void } | null = null;
  const hide = () => {
    if (told) return;
    told = true;
    hides += 1;
    afterShowing = shownOnce;
    const at = now(); // when hidden, whatever came before: a wake's job frozen in it is timed from here
    hiddenAt = at;
    showingNow?.end(at);
    showingNow = null;
    for (const listener of hidden) listener();
  };
  const mark = (): ShownMark => ({ shown: shownOnce && !told && doc.visibilityState !== 'hidden', hides });
  const loaded = mark();
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'hidden') return hide();
    const lasted = thisHideMs();
    let againAt: number | null = null;
    let settle: (at: number) => void = () => undefined;
    const hiddenAgain = new Promise<number>((resolve) => (settle = resolve));
    showingNow = { end: (at) => ((againAt = at), settle(at)) };
    const showing = { hiddenMs: told && afterShowing ? lasted : null, hiddenAgainAt: () => againAt, hiddenAgain };
    hiddenBeforeMs += lasted;
    told = false;
    shownOnce = true;
    for (const listener of shown) listener(showing);
  });
  win.addEventListener('pagehide', hide); // swiped closed: after a hidden already, which this hide is
  return {
    shown: () => doc.visibilityState === 'visible',
    onShown: (listener) => void shown.push(listener),
    onHidden: (listener) => void hidden.push(listener),
    hiddenTotalMs: () => hiddenBeforeMs + thisHideMs(),
    mark,
    loaded,
    shownThroughout: (m) => m.shown && m.hides === hides,
    window: id,
    openWindows: async () =>
      new Set(
        ((await locks.query()).held ?? []).flatMap((l) =>
          l.name?.startsWith(WINDOW_LOCK) ? [l.name.slice(WINDOW_LOCK.length)] : [],
        ),
      ),
  };
}
