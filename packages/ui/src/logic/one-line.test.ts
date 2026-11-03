import { describe, expect, it } from 'vitest';
import { oneLine } from './one-line';

describe('the entry’s text is one line (B-111)', () => {
  it('[UI-68] a line break typed or pasted is a space; the caret stays after what came before it', () => {
    expect(oneLine('Buy milk', 3)).toEqual({ text: 'Buy milk', caret: 3 });
    expect(oneLine('Buy\nmilk', 4)).toEqual({ text: 'Buy milk', caret: 4 });
    expect(oneLine('Plan trip\r\nBook flights\rPack', 24)).toEqual({ text: 'Plan trip Book flights Pack', caret: 23 }); // after "flights\r": a CRLF is one space
    expect(oneLine('a\r\nb', 0)).toEqual({ text: 'a b', caret: 0 });
  });
});
