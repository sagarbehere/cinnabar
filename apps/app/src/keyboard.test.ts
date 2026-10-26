import { describe, expect, it } from 'vitest';
import { keyboardInset } from '@cinnabar/ui/logic';
import { followKeyboard } from './keyboard';

describe('the on-screen keyboard’s inset', () => {
  it('[UI-88] is what of the layout viewport lies under the visual viewport’s bottom, the visual viewport scrolled or not', () => {
    expect(keyboardInset(844, { height: 844, offsetTop: 0 })).toBe(0); // no keyboard
    expect(keyboardInset(844, { height: 508, offsetTop: 0 })).toBe(336);
    expect(keyboardInset(844, { height: 508, offsetTop: 120 })).toBe(216); // iOS moved the visual viewport down to a field
    expect(keyboardInset(844, { height: 508.4, offsetTop: 0 })).toBe(336); // whole pixels
    expect(keyboardInset(844, { height: 844, offsetTop: 0.5 })).toBe(0); // never under 0
  });

  it('[UI-88] is set on the root at once and again whenever the visual viewport resizes or scrolls', () => {
    const listeners: Record<string, () => void> = {};
    const viewport = { height: 844, offsetTop: 0, addEventListener: (type: 'resize' | 'scroll', listener: () => void) => void (listeners[type] = listener) };
    const set: string[] = [];
    followKeyboard(viewport, { clientHeight: 844, style: { setProperty: (name: string, value: string | null) => void set.push(`${name}=${value}`) } });
    viewport.height = 508;
    listeners.resize?.();
    viewport.offsetTop = 120;
    listeners.scroll?.();
    expect(set).toEqual(['--keyboard-inset=0px', '--keyboard-inset=336px', '--keyboard-inset=216px']);
  });
});
