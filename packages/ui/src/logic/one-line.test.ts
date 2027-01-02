import { readdirSync, readFileSync } from 'node:fs';
import { oneLineName } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import { oneLine } from './one-line';

describe('[UI-68] [DATA-68] a field that edits a name keeps it on one line as it is typed', () => {
  it('[UI-68] a line break typed or pasted is a space; the caret stays after what came before it', () => {
    expect(oneLine('Buy milk', 3)).toEqual({ text: 'Buy milk', caret: 3 });
    expect(oneLine('Buy\nmilk', 4)).toEqual({ text: 'Buy milk', caret: 4 });
    expect(oneLine('Plan trip\r\nBook flights\rPack', 24)).toEqual({ text: 'Plan trip Book flights Pack', caret: 23 }); // after "flights\r": a CRLF is one space
    expect(oneLine('a\r\nb', 0)).toEqual({ text: 'a b', caret: 0 });
  });

  it('[DATA-68] by core’s rule: a tab too, a break with the spaces around it one space; once trimmed, what core stores', () => {
    for (const typed of ['Trip \n\n to\tOslo', 'a b ', ' x\r\n'])
      expect(oneLine(typed, typed.length).text.trim()).toBe(oneLineName(typed));
    expect(oneLine('a \n b', 3)).toEqual({ text: 'a b', caret: 2 }); // inside the run: where the space is
    expect(oneLine('Call ', 5)).toEqual({ text: 'Call ', caret: 5 }); // a space typed at the end stays while typing
    expect(oneLine('abc   \ndef', 6)).toEqual({ text: 'abc def', caret: 4 }); // spaces, then a break: before the d, never past it
  });
});

/** Each `<textarea>` in a component's template (written as one, or as `<component :is>` naming one), its tag's text. */
function textareas(source: string): string[] {
  const template = source.slice(source.indexOf('<template>'));
  return [...template.matchAll(/<textarea\b[^>]*>|<component\b[^>]*'textarea'[^>]*>/g)].map((m) => m[0]);
}

/** Whether a textarea's `@input` flattens through `flattenTyped`: in its expression, or in the function it names. */
function flattens(tag: string, source: string): boolean {
  const handler = /@input="([^"]*)"/.exec(tag)?.[1];
  if (handler === undefined) return false;
  if (handler.includes('flattenTyped(')) return true;
  const body = new RegExp(`function ${handler}\\b[\\s\\S]*?\\n}`).exec(source)?.[0];
  return body?.includes('flattenTyped(') ?? false;
}

/** The textareas whose text isn't a name, by file and a word of their tag, with why. */
const NOT_A_NAME: Record<string, readonly { tag: string; why: string }[]> = {
  'DetailPane.vue': [{ tag: 'aria-label="Notes"', why: 'a task’s notes hold lines' }],
  'PropertyEditor.vue': [{ tag: 'isMultiline', why: 'a long text property’s value holds lines, as notes do' }],
  'ViewEditor.vue': [
    { tag: 'aria-label="Filter text"', why: 'a filter is text of the filter language, read by its parser' },
  ],
  'SyncDialog.vue': [{ tag: 'sd-words', why: 'a recovery phrase, its words read by core’s phrase reader' }],
};

describe('[DATA-68] every name a textarea edits flattens as it is typed', () => {
  it('[DATA-68] each textarea in a component flattens through flattenTyped, or is listed as holding no name', () => {
    const dir = new URL('../components/', import.meta.url);
    const found: string[] = [];
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.vue'))) {
      const source = readFileSync(new URL(file, dir), 'utf8');
      for (const tag of textareas(source)) {
        const listed = NOT_A_NAME[file]?.some((n) => tag.includes(n.tag));
        found.push(`${file} ${listed ? 'listed' : flattens(tag, source) ? 'flattens' : 'NEITHER'}`);
      }
    }
    expect(found.filter((f) => f.endsWith('NEITHER'))).toEqual([]);
    expect(found.sort()).toEqual([
      'DetailPane.vue flattens',
      'DetailPane.vue listed',
      'EntryField.vue flattens',
      'PropertyEditor.vue listed',
      'SyncDialog.vue listed',
      'ViewEditor.vue listed',
    ]); // the corpus as it is: a new textarea is one more line here, judged
  });

  it('[DATA-68] the guard reads both forms of a textarea, and a handler’s function', () => {
    const src = `<template><textarea @input="onIt" /><component :is="a ? 'textarea' : 'input'" @input="x = flattenTyped($event.target)" /></template>\nfunction onIt(e) {\n  flattenTyped(e.target);\n}`;
    const tags = textareas(src);
    expect(tags.map((t) => flattens(t, src))).toEqual([true, true]);
    expect(flattens('<textarea v-model="t" />', src)).toBe(false);
  });
});
