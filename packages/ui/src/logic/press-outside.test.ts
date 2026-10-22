import { describe, expect, it } from 'vitest';
import { pressedOutside } from './press-outside';

// An element as the check reads it: its own name and the classes it sits in.
const el = (name: string, inClasses: string[] = []) => ({ name, closest: (selector: string) => (inClasses.some((c) => selector === `.${c}`) ? {} : null) });
const inEditor = (e: { name: string }) => e.name === 'editor';

describe('a press outside an edit in the list', () => {
  it('[CMD-44] [CMD-27] a press elsewhere, empty space included, is outside; one in the edit or on its completion list isn’t', () => {
    expect(pressedOutside(el('empty space'), inEditor)).toBe(true);
    expect(pressedOutside(el('another row'), inEditor)).toBe(true);
    expect(pressedOutside(el('editor'), inEditor)).toBe(false);
    expect(pressedOutside(el('a completion', ['qe-list']), inEditor)).toBe(false); // teleported to the body
    expect(pressedOutside<ReturnType<typeof el>>(null, inEditor)).toBe(false);
  });
});
