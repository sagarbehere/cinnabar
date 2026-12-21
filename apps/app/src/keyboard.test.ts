import { describe, expect, it } from 'vitest';
import { followKeyboard } from './keyboard';

/** A phone's root, its `data-keyboard` marks and the tokens set on it, in order. */
function phoneRoot() {
  const set: string[] = [];
  const marked: boolean[] = [];
  const root = {
    clientHeight: 844,
    clientWidth: 390,
    toggleAttribute: (name: string, on?: boolean) => (
      marked.push(name === 'data-keyboard' && on === true),
      on === true
    ),
    style: { setProperty: (name: string, value: string | null) => void set.push(`${name}=${value}`) },
  };
  return { root, set, marked };
}

describe('the on-screen keyboard’s inset on the root', () => {
  it('[UI-88] is set on the root at once and again whenever the visual viewport resizes or scrolls, the root marked while it is up', () => {
    const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0 });
    const { root, set, marked } = phoneRoot();
    followKeyboard(viewport, root);
    viewport.height = 508;
    viewport.dispatchEvent(new Event('resize'));
    viewport.offsetTop = 120;
    viewport.dispatchEvent(new Event('scroll'));
    expect(set.filter((s) => s.startsWith('--keyboard-inset'))).toEqual([
      '--keyboard-inset=0px',
      '--keyboard-inset=336px',
      '--keyboard-inset=216px',
    ]);
    // [UI-88] the iPhone check's I2: iOS scrolled the visual viewport down to the field; a sheet stays within what is shown
    expect(set.filter((s) => s.startsWith('--shown-top'))).toEqual([
      '--shown-top=0px',
      '--shown-top=0px',
      '--shown-top=120px',
    ]);
    // [UI-88] the iPad check's K1: the root is marked while the keyboard is up, for the desktop's dialogs
    expect(marked).toEqual([false, true, true]);
  });
  it('[UI-121] says whether the keyboard is up, from the same measure, telling its followers only when that changes', () => {
    const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0 });
    const root = {
      clientHeight: 844,
      clientWidth: 390,
      toggleAttribute: (_name: string, on?: boolean) => on === true,
      style: { setProperty: () => undefined },
    };
    const keyboard = followKeyboard(viewport, root);
    const heard: boolean[] = [];
    keyboard.follow((up) => heard.push(up));
    expect(keyboard.up()).toBe(false);
    viewport.height = 508; // the keyboard comes up
    viewport.dispatchEvent(new Event('resize'));
    viewport.offsetTop = 120; // iOS scrolls to the field: still up, nothing new to tell
    viewport.dispatchEvent(new Event('scroll'));
    expect(keyboard.up()).toBe(true);
    viewport.height = 844; // and goes down
    viewport.offsetTop = 0;
    viewport.dispatchEvent(new Event('resize'));
    expect(keyboard.up()).toBe(false);
    expect(heard).toEqual([true, false]);
  });

  it('[UI-121] says the keyboard is up when iOS scrolled what is shown down by its whole height to a field at the bottom', () => {
    const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0 });
    const { root, set, marked } = phoneRoot();
    const keyboard = followKeyboard(viewport, root);
    viewport.height = 508; // the keyboard comes up, and iOS scrolls the time box at the sheet's bottom into sight
    viewport.offsetTop = 336;
    viewport.dispatchEvent(new Event('resize'));
    expect(keyboard.up()).toBe(true);
    expect(marked.at(-1)).toBe(true); // [UI-88] K1: the desktop's dialogs move up to what is shown
    // the sheet's place is unchanged: nothing of the layout viewport lies under the keyboard, what is shown starts lower
    expect(set.slice(-2)).toEqual(['--keyboard-inset=0px', '--shown-top=336px']);
  });

  it('[UI-121] with no visual viewport, the keyboard is never up', () => {
    const keyboard = followKeyboard(null, {
      clientHeight: 844,
      clientWidth: 390,
      toggleAttribute: () => false,
      style: { setProperty: () => undefined },
    });
    const heard: boolean[] = [];
    keyboard.follow((up) => heard.push(up));
    expect(keyboard.up()).toBe(false);
    expect(heard).toEqual([]);
  });
});
