import { afterEach, describe, expect, it, vi } from 'vitest';
import { typeAhead } from './type-ahead';

/** A key event as the page dispatches it, where the test runs without a DOM. */
class FakeKeyboardEvent extends Event {
  readonly key: string;
  readonly shiftKey: boolean;
  constructor(type: string, init: { key: string; shiftKey?: boolean; bubbles?: boolean; cancelable?: boolean }) {
    super(type, init);
    this.key = init.key;
    this.shiftKey = init.shiftKey ?? false;
  }
}

/** A page whose focused field is an input; `within` says whether a call happened inside it, as the runner holds jobs. */
function page() {
  let inside = false;
  const seen: string[] = [];
  const field = {
    tagName: 'INPUT',
    dispatchEvent: (e: Event) =>
      void seen.push(`${inside ? 'within' : 'outside'}: press ${(e as FakeKeyboardEvent).key}`),
  };
  const doc = {
    activeElement: field,
    execCommand: (command: string) => void seen.push(`${inside ? 'within' : 'outside'}: ${command}`),
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as Document;
  const within = async (dispatch: () => void) => {
    inside = true;
    try {
      dispatch();
    } finally {
      inside = false;
    }
  };
  return { doc, within, seen };
}

describe('a key typed ahead, at its turn (B-58, B-95)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('[CMD-28] B-160 review F2 of 043eabb: its character, its press and ⌫’s editing all happen inside `within`, so what the field queues runs in the key’s turn', async () => {
    vi.stubGlobal('KeyboardEvent', FakeKeyboardEvent);
    const { doc, within, seen } = page();
    const type = typeAhead(doc, 10);
    await type({ text: 'a' }, within);
    await type({ press: 'Enter' }, within);
    await type({ press: 'Backspace' }, within); // no handler took it: the editing the browser would do
    expect(seen).toEqual(['within: insertText', 'within: press Enter', 'within: press Backspace', 'within: delete']);
  });
});
