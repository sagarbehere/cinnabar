import type { OutlineItem } from '@cinnabar/core';
import { asPropKey } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { besideGroup, firstOfGroup } from './group-cursor';
import { buildRows, headingRole, type ListRow } from './rows';

const at = (id: string, groupValue: string | null, matched = true): OutlineItem => ({ id, depth: 0, matched, dimmed: !matched, groupValue });
const groupOptions = [{ id: 'p1', label: 'P1' }, { id: 'p2', label: 'P2' }, { id: 'p3', label: 'P3' }];
const base = { collapsed: new Set<string>(), titleOf: (id: string) => id, today: FIXTURE_TODAY, groupBy: { by: 'field' as const, field: asPropKey('priority') }, groupOptions };
/** P1: a, b; P2: c (folded when asked); P3: d; "No value": e. */
const rows = (folded: readonly string[] = []): ListRow[] =>
  buildRows([at('a', 'p1'), at('b', 'p1'), at('c', 'p2'), at('d', 'p3'), at('e', null)], { ...base, groupFolded: (g) => folded.includes(g) });
const key = (r: ListRow | undefined) => (r?.kind === 'task' ? r.key : undefined);

describe('moving by groups (ADR 212’s amendment (b))', () => {
  it('[UI-43] [CMD-55] a group’s heading counts its matches, not a dimmed parent; folded, its rows aren’t drawn and its heading and count stay', () => {
    const drawn = buildRows([at('parent', 'p1', false), at('a', 'p1'), at('b', 'p1'), at('c', 'p2')], { ...base, groupFolded: (g) => g === 'p1' });
    expect(drawn.map((r) => (r.kind === 'heading' ? `# ${r.title} · ${r.count}${r.folded ? ' (folded)' : ''}` : r.id))).toEqual(['# P1 · 2 (folded)', '# P2 · 1', 'c']);
  });

  it('[UI-30] point 6: a group’s heading is a heading at level 2; a task’s heading and the “At a time” section’s are presentation', () => {
    const head = rows().find((r) => r.kind === 'heading');
    expect(head?.kind === 'heading' && headingRole(head)).toEqual({ role: 'heading', 'aria-level': 2 });
    expect(headingRole({ kind: 'heading', key: 'h:app', title: 'Todo app', taskId: 'app' })).toEqual({ role: 'presentation' });
    expect(headingRole({ kind: 'heading', key: 'h:times', title: 'At a time' })).toEqual({ role: 'presentation' });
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
});
