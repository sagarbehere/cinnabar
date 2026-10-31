import { describe, expect, it } from 'vitest';
import { followKeyboard } from './keyboard';

describe('the on-screen keyboard’s inset on the root', () => {
  it('[UI-88] is set on the root at once and again whenever the visual viewport resizes or scrolls', () => {
    const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0 });
    const set: string[] = [];
    followKeyboard(viewport, { clientHeight: 844, clientWidth: 390, style: { setProperty: (name: string, value: string | null) => void set.push(`${name}=${value}`) } });
    viewport.height = 508;
    viewport.dispatchEvent(new Event('resize'));
    viewport.offsetTop = 120;
    viewport.dispatchEvent(new Event('scroll'));
    expect(set.filter((s) => s.startsWith('--keyboard-inset'))).toEqual(['--keyboard-inset=0px', '--keyboard-inset=336px', '--keyboard-inset=216px']);
    // [UI-88] the iPhone check's I2: iOS scrolled the visual viewport down to the field; a sheet stays within what is shown
    expect(set.filter((s) => s.startsWith('--shown-top'))).toEqual(['--shown-top=0px', '--shown-top=0px', '--shown-top=120px']);
  });
});
