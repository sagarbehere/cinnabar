import { describe, expect, it } from 'vitest';
import { outsidePresses, pressedOutside } from './press-outside';

// An element as the check reads it: its own name and the classes it sits in.
const el = (name: string, inClasses: string[] = []) => ({
  name,
  closest: (selector: string) => (inClasses.some((c) => selector === `.${c}`) ? {} : null),
});
type El = ReturnType<typeof el>;
const inEditor = (e: El) => e.name === 'editor';

function presses() {
  const ends: number[] = [];
  return { ends, p: outsidePresses<El>(inEditor, () => void ends.push(1)) };
}

describe('a press outside an edit in the list', () => {
  it('[CMD-44] [CMD-27] a press elsewhere, empty space included, is outside; one in the edit or on its completion list isn’t', () => {
    expect(pressedOutside(el('empty space'), inEditor)).toBe(true);
    expect(pressedOutside(el('another row'), inEditor)).toBe(true);
    expect(pressedOutside(el('editor'), inEditor)).toBe(false);
    expect(pressedOutside(el('a completion', ['qe-list']), inEditor)).toBe(false); // teleported to the body
    expect(pressedOutside<El>(null, inEditor)).toBe(false);
  });

  it('[CMD-44] a mouse press outside ends the edit as it goes down; one inside doesn’t', () => {
    const { ends, p } = presses();
    p.down({ pointerId: 1, pointerType: 'mouse', target: el('editor') });
    expect(ends).toEqual([]);
    p.down({ pointerId: 1, pointerType: 'mouse', target: el('another row') });
    expect(ends).toEqual([1]);
  });

  it('[CMD-44] a finger’s or a pen’s press outside ends it when it lifts; one that scrolls (pointercancel, R-205) keeps the edit', () => {
    for (const pointerType of ['touch', 'pen']) {
      const { ends, p } = presses();
      p.down({ pointerId: 1, pointerType, target: el('empty space') });
      expect(ends).toEqual([]);
      p.up({ pointerId: 2 }); // R-351: another pointer's lift (WebKit's mouse after a tap) isn't this finger's
      p.cancel({ pointerId: 2 }); // nor its cancel (review F2 of f2d39b4)
      expect(ends).toEqual([]);
      p.up({ pointerId: 1 });
      expect(ends).toEqual([1]);

      const scrolled = presses();
      scrolled.p.down({ pointerId: 1, pointerType, target: el('another row') });
      scrolled.p.cancel({ pointerId: 1 });
      scrolled.p.up({ pointerId: 1 }); // a later lift, of another press
      expect(scrolled.ends).toEqual([]);

      const insideFirst = presses();
      insideFirst.p.down({ pointerId: 1, pointerType, target: el('editor') });
      insideFirst.p.up({ pointerId: 1 });
      expect(insideFirst.ends).toEqual([]);
    }
  });
});
