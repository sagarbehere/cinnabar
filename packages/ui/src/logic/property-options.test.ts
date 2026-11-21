import { describe, expect, it } from 'vitest';
import { movedOption, recoloredOption, relabelledOption, withNewOption, withoutOption } from './property-options';

const opts = [
  { id: 'a', label: 'P1', color: 'red' },
  { id: 'b', label: 'P2' },
  { id: 'c', label: 'P3' },
];

describe('editing a select’s options', () => {
  it('[PROP-02] move, relabel, recolour, add and remove keep the other options and their ids', () => {
    expect(movedOption(opts, 1, -1)?.map((o) => o.id)).toEqual(['b', 'a', 'c']);
    expect(movedOption(opts, 0, -1)).toBeNull(); // already first
    expect(movedOption(opts, 2, 1)).toBeNull(); // already last
    expect(relabelledOption(opts, 'b', 'Mid')?.[1]).toEqual({ id: 'b', label: 'Mid' });
    expect(relabelledOption(opts, 'b', '  ')).toBeNull();
    expect(relabelledOption(opts, 'gone', 'Mid')).toBeNull(); // removed meanwhile: nothing to relabel
    expect(recoloredOption(opts, 0)[0]?.color).toBe('star');
    expect(recoloredOption(opts, 1)[1]?.color).toBe('red'); // none counts as the last colour
    expect(withNewOption(opts).at(-1)).toEqual({ label: 'Option 4' });
    expect(withoutOption(opts, 0).map((o) => o.id)).toEqual(['b', 'c']);
  });

  it('[PROP-02] a new option’s “Option N” is one no option has, so Add option never makes two alike (review F1 of 47fc8b8)', () => {
    const left = [
      { id: 'b', label: 'Option 2' },
      { id: 'c', label: 'option  3' },
    ]; // Option 1 removed
    expect(withNewOption(left).at(-1)).toEqual({ label: 'Option 4' });
  });
});
