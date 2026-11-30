import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRevealer, jumpKeeps, jumpShift, keepInView, listRevealer } from './keep-in-view';

/** A row at `top` (null: not drawn), 50px tall, in a box from 0 to 400; what was done, frame by frame. */
function host(tops: (number | null)[]) {
  const done: string[] = [];
  let frame = 0;
  const frames: (() => void)[] = [];
  const row = () => {
    const top = tops[Math.min(frame, tops.length - 1)];
    if (top === null || top === undefined) return null;
    return {
      getBoundingClientRect: () => ({ top, bottom: top + 50 }),
      scrollIntoView: () => void done.push(`into view ${frame}`),
    } as unknown as Element;
  };
  const run = (n: number) => {
    keepInView(
      {
        row,
        box: () => ({ top: 0, bottom: 400 }) as DOMRect,
        scrollByPlace: () => void done.push(`by place ${frame}`),
        scrollBy: (dy) => void done.push(`by ${dy} ${frame}`),
        nextFrame: (f) => void frames.push(f),
      },
      n,
    );
    while (frames.length) {
      frame++;
      frames.shift()!();
    }
    return done;
  };
  return run;
}

describe('keepInView', () => {
  it('[UI-25] scrolls to the row’s place until it is drawn, then brings it in each frame it is out of the box, for the frames given', () => {
    expect(host([null, 500, 100, 450, 100])(5)).toEqual(['by place 0', 'into view 1', 'into view 3']);
  });
  it('[UI-25] a row in view from the start is left where it is', () => {
    expect(host([100])(3)).toEqual([]);
  });
});

/** A list whose row `a` is at `top` (null: not drawn), shown or hidden; what the revealer scrolled, frame by frame. */
function list() {
  const s = { shown: true, top: null as number | null, done: [] as string[], frames: [] as (() => void)[] };
  const row = () =>
    s.top === null
      ? null
      : ({
          getBoundingClientRect: () => ({ top: s.top, bottom: (s.top ?? 0) + 50 }),
          scrollIntoView: () => void (s.done.push('into view'), (s.top = 100)),
        } as unknown as Element);
  const r = createRevealer({
    row,
    box: () => ({ top: 0, bottom: 400 }) as DOMRect,
    scrollTo: () => void (s.done.push('by place'), (s.top = 500)),
    scrollBy: (dy) => void (s.done.push(`by ${dy}`), (s.top = (s.top ?? 0) - dy)),
    nextFrame: (f) => void s.frames.push(f),
    shown: () => s.shown,
  });
  const frames = (n = 20) => {
    for (let i = 0; i < n && s.frames.length; i++) s.frames.shift()!();
  };
  return { s, r, frames };
}

/** The list's box, 0 to 400: a quarter down is 100, two-thirds 266.7. */
const BOX = { top: 0, bottom: 400 };
const at = (top: number, height = 50) => ({ top, bottom: top + height });

describe('a jump’s place (ADR 239)', () => {
  it('[UI-55] a row drawn whole with its top in the list’s top two-thirds is kept where it is', () => {
    expect([at(0), at(100), at(266), at(350)].map((r) => jumpKeeps(r, BOX))).toEqual([true, true, true, false]);
  });
  it('[UI-55] a row cut by the list’s edges, or out of it, is not', () => {
    expect([at(-10), at(380), at(-200), at(900)].map((r) => jumpKeeps(r, BOX))).toEqual([false, false, false, false]);
  });
  it('[UI-55] a jump places a row’s top a quarter of the way down the list, from below or above', () => {
    expect([jumpShift(at(900), BOX), jumpShift(at(-200), BOX), jumpShift(at(350), BOX)]).toEqual([800, -300, 250]);
  });
  it('[UI-55] a row taller than what stays below a quarter starts at the list’s top', () => {
    expect([jumpShift(at(900, 301), BOX), jumpShift(at(900, 300), BOX)]).toEqual([900, 800]);
  });
});

/**
 * A list scrolled by `scrollBy` between its ends: a row 50px tall at `top` while the list is at 0, the list able to
 * scroll from `min` to `max` (its start and end); drawn from the frame `drawnFrom`. What it did, and where the row ends.
 */
function scrolled(top: number, o: { min?: number; max?: number; drawnFrom?: number; height?: number } = {}) {
  const { min = -1e6, max = 1e6, drawnFrom = 0, height = 50 } = o;
  let offset = 0;
  let frame = 0;
  const done: string[] = [];
  const frames: (() => void)[] = [];
  const scrollTo = (to: number) => void (offset = Math.min(max, Math.max(min, to)));
  const row = () =>
    frame < drawnFrom
      ? null
      : ({
          getBoundingClientRect: () => ({ top: top - offset, bottom: top - offset + height }),
          scrollIntoView: () => void done.push('into view'),
        } as unknown as Element);
  keepInView(
    {
      row,
      box: () => BOX as DOMRect,
      scrollByPlace: () => void (done.push('by place'), scrollTo(top)), // the row at the list's top
      scrollBy: (dy) => void (done.push('by'), scrollTo(offset + dy)),
      nextFrame: (f) => void frames.push(f),
    },
    10,
    'jump',
  );
  while (frames.length) {
    frame++;
    frames.shift()!();
  }
  return { done, rowTop: top - offset };
}

describe('keepInView, a jump (ADR 239)', () => {
  it('[UI-55] a row below the list’s edge lands a quarter down, room below it', () => {
    expect(scrolled(1000).rowTop).toBe(100);
  });
  it('[UI-55] a row at the list’s bottom edge, cut by it (the owner’s Quick find), lands a quarter down', () => {
    expect(scrolled(380).rowTop).toBe(100);
  });
  it('[UI-55] a row already well placed moves nothing', () => {
    expect(scrolled(200)).toEqual({ done: [], rowTop: 200 });
  });
  it('[UI-55] a row not yet drawn: the list scrolls to its place, then places it a quarter down, not at the top', () => {
    const r = scrolled(5000, { drawnFrom: 1 });
    expect(r.done[0]).toBe('by place');
    expect(r.rowTop).toBe(100);
  });
  it('[UI-55] near the list’s end the row sits where the scroll stops; near its start, likewise', () => {
    expect(scrolled(1000, { max: 700 }).rowTop).toBe(300);
    expect(scrolled(-50, { min: 0 }).rowTop).toBe(-50); // the list already at its start: nothing above to show
  });
  it('[UI-55] a row taller than the list starts at its top', () => {
    expect(scrolled(1000, { height: 600 }).rowTop).toBe(0);
  });
});

describe('createRevealer (R-331)', () => {
  it('[UI-55] a row chosen while the list is hidden is revealed when it is shown again, once', () => {
    const { s, r, frames } = list();
    s.shown = false;
    r.reveal('a');
    frames();
    expect(s.done).toEqual([]);
    s.shown = true;
    r.shown();
    frames();
    expect(s.done).toEqual(['by place', 'into view']);
    r.shown();
    frames();
    expect(s.done).toEqual(['by place', 'into view']);
  });
  it('[UI-55] a list hidden before its frames end owes the row, and reveals it when shown', () => {
    const { s, r, frames } = list();
    r.reveal('a');
    s.shown = false; // a task's screen over the list
    frames();
    expect(s.done).toEqual(['by place']);
    s.shown = true;
    r.shown();
    frames();
    expect(s.done).toEqual(['by place', 'into view']); // drawn by then: brought in
  });
  it('[UI-55] a row not reached stays owed until the person moves the list themselves: then nothing scrolls later, unasked (review F1 of 6d99a9a)', () => {
    const { s, r, frames } = list();
    const never = () => null; // not drawn within its frames (a long list still loading)
    r.reveal('a', never);
    frames();
    const before = s.done.length;
    r.forget(); // a finger scrolls the list
    r.shown(); // then a screen closes, the text size changes
    frames();
    expect(s.done).toHaveLength(before);
  });
  it('[UI-55] ADR 239: a jump chosen while the list is hidden (a task’s screen over it) is placed as a jump when shown', () => {
    const { s, r, frames } = list();
    s.shown = false;
    r.reveal('a', undefined, 'jump');
    s.top = 700;
    s.shown = true;
    r.shown();
    frames();
    expect(s.top).toBe(100);
    expect(s.done).toEqual(['by 600']);
  });
  it("[UI-55] a newer reveal or a pointer's choice stops one still running (review F3 of 6d99a9a)", () => {
    const { s, r, frames } = list();
    s.top = 500; // drawn, out of the box: its first step brings it in at once
    r.reveal('a');
    expect(s.done).toEqual(['into view']);
    s.top = 500; // the person scrolls it away by finger
    r.forget(); // and taps a row
    frames();
    expect(s.done).toEqual(['into view']); // its later frames don't pull it back
    r.reveal('a');
    s.top = 500;
    r.reveal('b', () => null); // a newer reveal: the first's frames stop
    frames();
    expect(s.done.filter((d) => d === 'into view')).toHaveLength(2);
  });
});

describe('listRevealer (review F1 and F3 of 58de869)', () => {
  /** The list's scroller, hidden or shown, its events real (`EventTarget`); how often the revealer scrolled to a place. */
  function scroller() {
    const el = Object.assign(new EventTarget(), {
      shown: false,
      getClientRects: () => ({ length: el.shown ? 1 : 0 }),
      getBoundingClientRect: () => ({ top: 0, bottom: 400 }),
    });
    const scrolls: string[] = [];
    const r = listRevealer({
      scroller: () => el as unknown as HTMLElement,
      keys: () => [{ key: 'a' }],
      scrollToIndex: (i, how) => void scrolls.push(`${i} ${how}`),
    });
    return { el, scrolls, r };
  }
  const page = { getElementById: () => null };
  afterEach(() => void vi.unstubAllGlobals());
  it.each(['wheel', 'touchstart', 'pointerdown', 'mousedown', 'keydown'])(
    '[UI-55] a row owed is forgotten when the person moves the list (%s): shown again, it scrolls nowhere',
    (kind) => {
      vi.stubGlobal('document', page);
      vi.stubGlobal('requestAnimationFrame', () => 0);
      const { el, scrolls, r } = scroller();
      r.reveal('a'); // chosen while hidden: owed
      el.dispatchEvent(new Event(kind));
      el.shown = true;
      r.shown();
      expect(scrolls).toEqual([]);
    },
  );
  it('[UI-55] without that, shown again, it scrolls to the row owed', () => {
    vi.stubGlobal('document', page);
    vi.stubGlobal('requestAnimationFrame', () => 0);
    const { el, scrolls, r } = scroller();
    r.reveal('a');
    el.shown = true;
    r.shown();
    expect(scrolls).toEqual(['0 step']);
  });
  it('[UI-110] ADR 239: toTop forgets a row owed and puts the list at its top', () => {
    vi.stubGlobal('document', page);
    vi.stubGlobal('requestAnimationFrame', () => 0);
    const { el, scrolls, r } = scroller();
    const tops: number[] = [];
    Object.assign(el, { scrollTo: (o: { top: number }) => void tops.push(o.top) });
    r.reveal('a', undefined, 'jump'); // owed while hidden
    r.toTop();
    el.shown = true;
    r.shown();
    expect([scrolls, tops]).toEqual([[], [0]]);
  });
});
