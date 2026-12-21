import { describe, expect, it } from 'vitest';
import { followShown, keyboardInset, keyboardShown, shownFrom, shownPadding, shownTop } from './keyboard-inset';
import { listPlacement } from './list-placement';

describe('the on-screen keyboard’s inset', () => {
  it('[UI-88] is what of the layout viewport lies under the visual viewport’s bottom, the visual viewport scrolled or not', () => {
    expect(keyboardInset(844, { height: 844, offsetTop: 0 })).toBe(0); // no keyboard
    expect(keyboardInset(844, { height: 508, offsetTop: 0 })).toBe(336);
    expect(keyboardInset(844, { height: 508, offsetTop: 120 })).toBe(216); // iOS moved the visual viewport down to a field
    expect(keyboardInset(844, { height: 508.4, offsetTop: 0 })).toBe(336); // whole pixels
    expect(keyboardInset(844, { height: 844, offsetTop: 0.5 })).toBe(0); // never under 0
  });

  it('[UI-121] [UI-88] counts the keyboard up while it takes any height of what is shown, however far iOS scrolled to a field', () => {
    expect(keyboardShown(844, { height: 844 })).toBe(false); // no keyboard
    expect(keyboardShown(844, { height: 843.6 })).toBe(false); // whole pixels
    expect(keyboardShown(844, { height: 508 })).toBe(true);
    // a field at the page's bottom: iOS scrolled what is shown down by the keyboard's whole height, so none of the
    // layout viewport lies under it (the inset 0, the sheet placed as before), yet it is up
    const scrolled = { height: 508, offsetTop: 336 };
    expect([keyboardShown(844, scrolled), keyboardInset(844, scrolled)]).toEqual([true, 0]);
  });
});

describe('[CMD-43] [UI-25] what is shown of the window (R-275, R-303)', () => {
  const phone = { clientWidth: 390, clientHeight: 844 };
  it('[UI-88] how far iOS scrolled the visual viewport down, in whole pixels; 0 without one', () => {
    expect([
      shownTop({ height: 508, offsetTop: 40.4 }),
      shownTop({ height: 844, offsetTop: -0.5 }),
      shownTop(null),
    ]).toEqual([40, 0, 0]);
  });

  it('is the placed popovers’ padding from the window’s edges: below the top inset, above the keyboard; the window’s without either', () => {
    expect(shownFrom({ top: 67, bottom: 336 }, phone)).toEqual({ top: 67, bottom: 508, width: 390 });
    expect(shownFrom({ top: 0, bottom: 0 }, { clientWidth: 1265, clientHeight: 800 })).toEqual({
      top: 0,
      bottom: 800,
      width: 1265,
    }); // a story; the document element's width, less a scrollbar
  });

  it('[UI-88] with a top inset, the completion list placed above a field never starts under it (R-303)', () => {
    const viewport = shownFrom({ top: 67, bottom: 336 }, phone); // the status bar and L1's haze; a keyboard
    for (const rowTop of [80, 150, 300, 440]) {
      const placed = listPlacement({
        anchorLeft: 20,
        row: { top: rowTop, bottom: rowTop + 40 },
        viewport,
        contentHeight: 600,
        width: 320,
        edge: 8,
        tallest: 360,
        gap: 4,
      });
      expect(placed.top, `a row at ${rowTop}`).toBeGreaterThanOrEqual(67);
    }
  });
});

describe('hearing that what is shown moved (R-286)', () => {
  const fire = (on: EventTarget, type: string) => on.dispatchEvent(new Event(type));

  it('[UI-88] [CMD-43] the visual viewport resizing or scrolling, and the window resizing or scrolling but what it ignores; the cleanup removes them all', () => {
    const viewport = new EventTarget();
    const win = new EventTarget();
    let ignoring = false;
    let moves = 0;
    const stop = followShown(viewport, () => moves++, { win, ignore: () => ignoring });
    for (const [on, type] of [
      [viewport, 'resize'],
      [viewport, 'scroll'],
      [win, 'resize'],
      [win, 'scroll'],
    ] as const)
      fire(on, type);
    expect(moves).toBe(4);
    ignoring = true; // the list's own scroll
    fire(win, 'scroll');
    expect(moves).toBe(4);
    stop();
    for (const [on, type] of [
      [viewport, 'resize'],
      [viewport, 'scroll'],
      [win, 'resize'],
    ] as const)
      fire(on, type);
    ignoring = false;
    fire(win, 'scroll');
    expect(moves).toBe(4);
  });

  it('[UI-88] with no window given, the visual viewport alone; with no visual viewport, nothing but the window', () => {
    const viewport = new EventTarget();
    const win = new EventTarget();
    let moves = 0;
    followShown(viewport, () => moves++);
    fire(win, 'resize');
    fire(viewport, 'resize');
    expect(moves).toBe(1);
    followShown(null, () => moves++, { win, ignore: () => false });
    fire(win, 'resize');
    expect(moves).toBe(2);
  });
});

describe('[UI-88] a placed popover’s room (the iPad check’s K1, B-81)', () => {
  it('[UI-88] is its padding from the window’s edges: the shown area’s top above, the keyboard below, in whole pixels', () => {
    const area = (top: number, bottom: number) => ({ getBoundingClientRect: () => ({ top, bottom }) as DOMRect });
    expect(shownPadding(area(20.4, 344), { clientHeight: 744 })).toEqual({ top: 20, bottom: 400 }); // a hazed top, a keyboard
    expect(shownPadding(area(0, 744), { clientHeight: 744 })).toEqual({ top: 0, bottom: 0 }); // neither
  });
});
