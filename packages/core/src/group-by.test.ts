import { describe, expect, it } from 'vitest';
import { groupBy } from './group-by';

describe('groupBy (B-51)', () => {
  it('keeps keys in the order first seen and each group in the items’ order, with a value of each', () => {
    const items = [
      { k: 'b', v: 1 },
      { k: 'a', v: 2 },
      { k: 'b', v: 3 },
    ];
    expect([...groupBy(items, (i) => i.k)]).toEqual([
      ['b', [items[0], items[2]]],
      ['a', [items[1]]],
    ]);
    expect([
      ...groupBy(
        items,
        (i) => i.k,
        (i) => i.v,
      ),
    ]).toEqual([
      ['b', [1, 3]],
      ['a', [2]],
    ]);
    expect(groupBy([], (i: number) => i).size).toBe(0);
  });

  it('makes each value once, in one pass (R-244: no clock in a unit test)', () => {
    let made = 0;
    const groups = groupBy(
      [1, 2, 3, 4],
      () => 'one',
      (i) => {
        made++;
        return i;
      },
    );
    expect(made).toBe(4);
    expect(groups.get('one')).toEqual([1, 2, 3, 4]);
  });
});
