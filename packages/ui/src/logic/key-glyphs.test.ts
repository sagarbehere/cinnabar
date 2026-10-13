// [CMD-07] ADR 102 decision 5: every key the app shows is written by `formatKeys` from the registry's
// notation, so Windows and Linux read "Enter", "Backspace", "Ctrl". This reads the code that puts text
// on screen (components, the app, ui's logic, core) and fails on a key written out as a glyph, or as
// "Esc", outside comments. Arrows aren't keys here: the sort direction and "→ Upcoming" show arrows.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../../../..');
/** Where shown text is written; the formatter itself (`registry.ts`) is the one place the glyphs live. */
const DIRS = ['packages/ui/src/components', 'packages/ui/src/logic', 'apps/app/src', 'packages/core/src'];
const OWNER = 'packages/core/src/commands/registry.ts';
const KEY_TEXT = /[⌘⇧⌥⌃⏎↵⌫⌦⎋]|\bEsc\b/;

function files(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.(ts|vue)$/.test(e.name) && !/\.(test|story)\.\w+$/.test(e.name))
    .map((e) => relative(ROOT, join(e.parentPath, e.name)));
}

/**
 * The text with its comments blanked (`//`, `/* *\/`, `<!-- -->`), strings and template literals kept.
 * Line breaks stay, so a line number still points at the line.
 */
function withoutComments(text: string): string {
  const blank = (s: string) => s.replace(/[^\n]/g, ' ');
  const closes: [string, string][] = [['//', '\n'], ['/*', '*/'], ['<!--', '-->']];
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quote) {
      out += c;
      if (c === '\\') out += text[++i] ?? '';
      else if (c === quote) quote = null;
      continue;
    }
    const comment = closes.find(([open]) => text.startsWith(open, i));
    if (comment) {
      const [open, close] = comment;
      const at = text.indexOf(close, i + open.length);
      const stop = at === -1 ? text.length : close === '\n' ? at : at + close.length; // a line comment keeps its line break
      out += blank(text.slice(i, stop));
      i = stop - 1;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') quote = c;
    out += c;
  }
  return out;
}

/** The lines of shown code that write a key out: "file:line: text". */
function keysWrittenOut(): string[] {
  const found: string[] = [];
  for (const file of DIRS.flatMap(files)) {
    if (file === OWNER) continue;
    const text = readFileSync(join(ROOT, file), 'utf8');
    const code = withoutComments(file.endsWith('.vue') ? text.replace(/<style[\s\S]*?<\/style>/g, (s) => s.replace(/[^\n]/g, ' ')) : text);
    code.split('\n').forEach((line, i) => {
      if (KEY_TEXT.test(line)) found.push(`${file}:${i + 1}: ${line.trim()}`);
    });
  }
  return found;
}

describe('[CMD-07] keys shown through formatKeys (ADR 102 decision 5)', () => {
  it('no component, app module, ui logic or core text writes a key out as a glyph or "Esc"', () => {
    expect(keysWrittenOut()).toEqual([]);
  });

  it('blanks comments of every kind and keeps strings, so the check reads only what can be shown', () => {
    expect(withoutComments("a // ⌘K\nb")).toBe('a      \nb');
    expect(withoutComments('a /* ⏎\n⌫ */ b')).toBe('a     \n     b');
    expect(withoutComments('<!-- Esc --><b>x</b>')).toBe('            <b>x</b>');
    expect(withoutComments("'// ⌘K' + \"/* ⏎ */\" + `<!-- Esc -->`")).toBe("'// ⌘K' + \"/* ⏎ */\" + `<!-- Esc -->`");
    expect(withoutComments("'it\\'s ⌫' // x")).toBe("'it\\'s ⌫'     ");
  });

  it('finds a key written in a template, a string or a template literal', () => {
    for (const shown of ['<kbd>⏎</kbd>', "title: 'Cancel (Esc)'", '`${n} ⇧⌘Z`', '<b>⌫</b> removes']) expect(KEY_TEXT.test(withoutComments(shown)), shown).toBe(true);
    for (const fine of ['escape', 'ESCAPE', 'Escape', '→ Upcoming', "'↑'", 'Escalate']) expect(KEY_TEXT.test(withoutComments(fine)), fine).toBe(false);
  });
});
