import type { OutlineItem } from '@cinnabar/core';
import { asPropKey } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { besideGroup, firstOfGroup, foldedGroupAbove } from './group-cursor';
import { buildRows, headingRole, type ListRow } from './rows';

const at = (id: string, groupValue: string | null, matched = true): OutlineItem => ({
  id,
  depth: 0,
  matched,
  dimmed: !matched,
  groupValue,
});
const groupOptions = [
  { id: 'p1', label: 'P1' },
  { id: 'p2', label: 'P2' },
  { id: 'p3', label: 'P3' },
];
const base = {
  collapsed: new Set<string>(),
  titleOf: (id: string) => id,
  today: FIXTURE_TODAY,
  groupBy: { by: 'field' as const, field: asPropKey('priority') },
  groupOptions,
};
/** P1: a, b; P2: c (folded when asked); P3: d; "No value": e. */
const rows = (folded: readonly string[] = []): ListRow[] =>
  buildRows([at('a', 'p1'), at('b', 'p1'), at('c', 'p2'), at('d', 'p3'), at('e', null)], {
    ...base,
    groupFolded: (g) => folded.includes(g),
  });
const key = (r: ListRow | undefined) => (r?.kind === 'task' ? r.key : undefined);

describe('moving by groups (ADR 212’s amendment (b))', () => {
  it('[UI-43] [CMD-55] a group’s heading shows core’s count; folded, its rows aren’t drawn and its heading and count stay', () => {
    const drawn = buildRows([at('parent', 'p1', false), at('a', 'p1'), at('b', 'p1'), at('c', 'p2')], {
      ...base,
      groupFolded: (g) => g === 'p1',
      groupCounts: { p1: 2, p2: 1 },
    }); // core's counts (R-504)
    expect(
      drawn.map((r) =>
        r.kind === 'group'
          ? `# ${r.title} · ${r.count}${r.folded ? ' (folded)' : ''}`
          : r.kind === 'task'
            ? r.id
            : r.title,
      ),
    ).toEqual(['# P1 · 2 (folded)', '# P2 · 1', 'c']);
  });

  it('[UI-30] point 6: a group’s heading is a heading at level 2; the “At a set time” section’s, and the rest’s below it, are presentation', () => {
    const drawn = buildRows([{ ...at('dentist', 'p1'), timed: true }, at('a', 'p1')], base); // as the list builds them (R-503)
    const role = (kind: 'group' | 'section') => drawn.flatMap((r) => (r.kind === kind ? [headingRole(r)] : []));
    expect(role('group')).toEqual([{ role: 'heading', 'aria-level': 2 }]);
    expect(role('section')).toEqual([{ role: 'presentation' }, { role: 'presentation' }]);
  });

  it('[CMD-55] [VIEW-20] the rest’s heading below the section is no group: next group from the section goes to the first group’s first task', () => {
    const drawn = buildRows([{ ...at('dentist', 'p1'), timed: true }, at('a', 'p1'), at('c', 'p2')], base);
    expect(key(firstOfGroup(drawn, '~dentist', 1))).toBe('a@p1');
    expect(key(firstOfGroup(drawn, 'a@p1', 1))).toBe('c@p2');
    expect(firstOfGroup(drawn, 'a@p1', -1)).toBeUndefined(); // no group above P1's
  });

  it('[CMD-55] the task beside a folded group: the first drawn below it, else the last above', () => {
    expect(key(besideGroup(rows(), 'p1'))).toBe('c@p2');
    expect(key(besideGroup(rows(), 'p3'))).toBe('e@');
    expect(key(besideGroup(rows(), ''))).toBe('d@p3'); // the last group: the task above
    expect(besideGroup(rows(), 'p9')).toBeUndefined();
  });

  it('[CMD-55] next and previous group: its first task, passing a folded one; from an end with nothing selected; none past the last', () => {
    expect(key(firstOfGroup(rows(), 'a@p1', 1))).toBe('c@p2');
    expect(key(firstOfGroup(rows(), 'b@p1', 1))).toBe('c@p2'); // from the group's second task too
    expect(key(firstOfGroup(rows(['p2']), 'a@p1', 1))).toBe('d@p3'); // P2 folded: passed
    expect(key(firstOfGroup(rows(), 'd@p3', -1))).toBe('c@p2');
    expect(key(firstOfGroup(rows(['p2']), 'd@p3', -1))).toBe('a@p1');
    expect(key(firstOfGroup(rows(), null, 1))).toBe('a@p1');
    expect(key(firstOfGroup(rows(), null, -1))).toBe('e@');
    expect(firstOfGroup(rows(), 'e@', 1)).toBeUndefined();
    expect(firstOfGroup(rows(), 'a@p1', -1)).toBeUndefined();
  });

  it('[CMD-55] ADR 212 point 12: Unfold group takes the nearest folded group above the active row; none above, nothing', () => {
    const drawn = rows(['p1', 'p3']); // P1 and P3 folded (see `rows`)
    const key = (id: string) => drawn.find((r) => r.kind === 'task' && r.id === id)?.key ?? null;
    expect(foldedGroupAbove(drawn, key('c'))).toBe('p1'); // in P2, below folded P1
    expect(foldedGroupAbove(drawn, key('e'))).toBe('p3'); // in No value, P3 the nearest
    expect(foldedGroupAbove(rows(), key('c'))).toBeUndefined();
    expect(foldedGroupAbove(drawn, null)).toBeUndefined();
  });
});
