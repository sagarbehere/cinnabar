import type { PropertyDef } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import { clearOf, completionAt, ownTints, tintPieces } from './quick-entry';

const prop = (key: string, name: string, type: PropertyDef['type'], options: string[] = [], order = key): PropertyDef => ({
  id: `p-${key}`, key, name, type, options: options.map((label) => ({ id: `o-${key}-${label}`, label })),
  default_value: null, show_as_chip: false, inherited: false, order_key: order,
});
const properties = [
  prop('priority', 'Priority', 'select', ['P1', 'P2'], 'a'),
  prop('estimate', 'Estimate', 'duration', [], 'b'),
  prop('context', 'Context', 'multi_select', ['Laptop', 'Phone'], 'c'),
  prop('urgent', 'Urgent', 'boolean', [], 'd'),
];
const today = '2026-09-30'; // a Wednesday

describe('the row editor’s tints', () => {
  // As core's ownValues reads a task: an own "off" Someday never makes a tint.
  const own = {
    tags: ['calls', 'home'], do_date: '2026-10-02', deadline: '2026-10-06', someday: true, inbox: true,
    props: { priority: 'o-priority-P1', context: ['o-context-Laptop'], urgent: false },
  };

  it('[UI-70] the task’s own fields in order, as quick entry writes them; not Inbox, not inherited values', () => {
    expect(ownTints(own, properties, today).map((t) => t.label)).toEqual(
      ['#calls', '#home', 'Fri 2 Oct', 'deadline Tue 6 Oct', 'someday', 'priority P1', 'context Laptop', 'urgent no'],
    );
    expect(ownTints({ ...own, someday: false }, properties, today).map((t) => t.label)).not.toContain('someday');
  });

  it('[CMD-44] removed tints are the edit’s clear list: tags by value, other fields by key', () => {
    const tints = ownTints(own, properties, today);
    expect(clearOf(tints, tints)).toBeUndefined();
    expect(clearOf(tints, tints.filter((t) => !['tag:calls', 'deadline', 'context'].includes(t.id)))).toEqual({ tags: ['calls'], fields: ['deadline', 'context'] });
  });
});

describe('completion', () => {
  it('[CMD-43] the list shows core’s items, at most 12, with a field’s kind and a date as hints', () => {
    const at = (text: string, tags: string[] = []) => completionAt(text, text.length, properties, tags, { today, weekStart: 1 })?.items;
    expect(at('Plan /pri')?.map((i) => `${i.label}|${i.hint}|${i.group}`)).toEqual(['Priority|select|Your properties']);
    expect(at('Plan /Do date ')?.slice(0, 3).map((i) => `${i.label}|${i.hint}`)).toEqual(['Today|Wed 30 Sep', 'Tomorrow|Thu 1 Oct', 'Fri|Fri 2 Oct']);
    expect(at('Plan #', Array.from({ length: 20 }, (_, i) => `t${String(i).padStart(2, '0')}`))).toHaveLength(12);
    expect(at('Plan #t', ['t'])?.map((i) => i.hint)).toEqual([undefined]);
  });
});

describe('the tinted text', () => {
  const text = 'Call mum #calls tomorrow';
  const spans = [{ start: 9, end: 15 }, { start: 16, end: 24 }];

  it('[UI-68] [UI-71] cuts the text into plain and tinted pieces that join back into it', () => {
    const pieces = tintPieces(text, spans);
    expect(pieces.map((p) => [p.text, p.tint])).toEqual([['Call mum ', false], ['#calls', true], [' ', false], ['tomorrow', true]]);
    expect(pieces.map((p) => p.text).join('')).toBe(text);
    expect(pieces.every((p) => p.anchor === undefined)).toBe(true);
  });

  it('[CMD-43] a completion list hangs inside a plain piece, or after the text', () => {
    expect(tintPieces('Call mum ', [], 5)).toEqual([{ text: 'Call mum ', tint: false, start: 0, anchor: 5 }]);
    expect(tintPieces(text, spans, 24).at(-1)).toEqual({ text: '', tint: false, start: 24, anchor: 0 });
    expect(tintPieces(text, spans, 10).some((p) => p.anchor !== undefined)).toBe(false);
  });
});
