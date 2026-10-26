import { describe, expect, it } from 'vitest';
import { keyboardInset, shownBox } from './keyboard-inset';

describe('the on-screen keyboard’s inset', () => {
  it('[UI-88] is what of the layout viewport lies under the visual viewport’s bottom, the visual viewport scrolled or not', () => {
    expect(keyboardInset(844, { height: 844, offsetTop: 0 })).toBe(0); // no keyboard
    expect(keyboardInset(844, { height: 508, offsetTop: 0 })).toBe(336);
    expect(keyboardInset(844, { height: 508, offsetTop: 120 })).toBe(216); // iOS moved the visual viewport down to a field
    expect(keyboardInset(844, { height: 508.4, offsetTop: 0 })).toBe(336); // whole pixels
    expect(keyboardInset(844, { height: 844, offsetTop: 0.5 })).toBe(0); // never under 0
  });

});

describe('[CMD-43] [UI-25] what is shown of the window (R-275)', () => {
  const phone = { clientWidth: 390, clientHeight: 844 };
  it('the visual viewport’s top to its bottom, the on-screen keyboard’s top; the window’s without one', () => {
    expect(shownBox(phone, { height: 508, offsetTop: 0 })).toEqual({ top: 0, bottom: 508, width: 390 });
    expect(shownBox(phone, { height: 508, offsetTop: 40 })).toEqual({ top: 40, bottom: 548, width: 390 }); // iOS scrolled the visual viewport to a field
    expect(shownBox({ clientWidth: 1265, clientHeight: 800 }, null)).toEqual({ top: 0, bottom: 800, width: 1265 }); // the document element's: less a scrollbar
  });
});
