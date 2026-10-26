import { describe, expect, it } from 'vitest';
import { keyboardInset } from './keyboard-inset';

describe('the on-screen keyboard’s inset', () => {
  it('[UI-88] is what of the layout viewport lies under the visual viewport’s bottom, the visual viewport scrolled or not', () => {
    expect(keyboardInset(844, { height: 844, offsetTop: 0 })).toBe(0); // no keyboard
    expect(keyboardInset(844, { height: 508, offsetTop: 0 })).toBe(336);
    expect(keyboardInset(844, { height: 508, offsetTop: 120 })).toBe(216); // iOS moved the visual viewport down to a field
    expect(keyboardInset(844, { height: 508.4, offsetTop: 0 })).toBe(336); // whole pixels
    expect(keyboardInset(844, { height: 844, offsetTop: 0.5 })).toBe(0); // never under 0
  });

});
