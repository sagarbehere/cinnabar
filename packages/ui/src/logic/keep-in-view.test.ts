import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRevealer, keepInView, listRevealer } from './keep-in-view';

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
    nextFrame: (f) => void s.frames.push(f),
    shown: () => s.shown,
  });
  const frames = (n = 20) => {
    for (let i = 0; i < n && s.frames.length; i++) s.frames.shift()!();
  };
  return { s, r, frames };
}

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
    const scrolls: number[] = [];
    const r = listRevealer({
      scroller: () => el as unknown as HTMLElement,
      keys: () => [{ key: 'a' }],
      scrollToIndex: (i) => void scrolls.push(i),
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
    expect(scrolls).toEqual([0]);
  });
});
