import { describe, expect, it } from 'vitest';
import { followKeyboard } from './keyboard';

describe('the on-screen keyboard’s inset on the root', () => {
  it('[UI-88] is set on the root at once and again whenever the visual viewport resizes or scrolls', () => {
    const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0 });
    const set: string[] = [];
    followKeyboard(viewport, { clientHeight: 844, style: { setProperty: (name: string, value: string | null) => void set.push(`${name}=${value}`) } });
    viewport.height = 508;
    viewport.dispatchEvent(new Event('resize'));
    viewport.offsetTop = 120;
    viewport.dispatchEvent(new Event('scroll'));
    expect(set).toEqual(['--keyboard-inset=0px', '--keyboard-inset=336px', '--keyboard-inset=216px']);
  });
});
