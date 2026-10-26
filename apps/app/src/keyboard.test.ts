import { describe, expect, it } from 'vitest';
import { followKeyboard } from './keyboard';

describe('the on-screen keyboard’s inset on the root', () => {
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
