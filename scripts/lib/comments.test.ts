import { describe, expect, it } from 'vitest';
import { withoutComments } from './comments';

describe('withoutComments', () => {
  it('[CMD-07] [DATA-58] blanks comments of every kind and keeps strings, so the check reads only what can be shown', () => {
    expect(withoutComments('a // ⌘K\nb')).toBe('a      \nb');
    expect(withoutComments('a /* ⏎\n⌫ */ b')).toBe('a     \n     b');
    expect(withoutComments('<!-- Esc --><b>x</b>')).toBe('            <b>x</b>');
    expect(withoutComments('\'// ⌘K\' + "/* ⏎ */" + `<!-- Esc -->`')).toBe('\'// ⌘K\' + "/* ⏎ */" + `<!-- Esc -->`');
    expect(withoutComments("'it\\'s ⌫' // x")).toBe("'it\\'s ⌫'     ");
  });

  it('[DATA-58] keeps code after a comment, and a URL inside a string', () => {
    expect(withoutComments("const url = 'https://example.com'; // note")).toBe(
      "const url = 'https://example.com';        ",
    );
    const doc = withoutComments('/**\n * `writeCompletionsTx`\n */\nrun();');
    expect(doc).not.toContain('writeCompletionsTx');
    expect(doc.split('\n')).toHaveLength(4); // lines kept, so a line number still points at its line
    expect(doc.endsWith('\nrun();')).toBe(true);
  });

  it('keeps a regex literal whole: a quote or a // in it neither opens a string nor a comment; a division is no regex', () => {
    expect(withoutComments('const q = /[\'"]/; // note')).toBe('const q = /[\'"]/;        ');
    expect(withoutComments('const url = /https?:\\/\\//; run(); // x')).toBe(
      'const url = /https?:\\/\\//; run();     ',
    );
    expect(withoutComments('if (/[/]x/.test(s)) a(); // y')).toBe('if (/[/]x/.test(s)) a();     ');
    expect(withoutComments('return /a/g.test(s); // z')).toBe('return /a/g.test(s);     ');
    expect(withoutComments('const h = w / 2; // half')).toBe('const h = w / 2;        ');
    expect(withoutComments('const r = (a) / (b) / c; // d')).toBe('const r = (a) / (b) / c;     ');
  });
});
