import { describe, expect, it } from 'vitest';
import { codeAround, codeLines } from './syntax';

// ADR 048, decisions 1 and 2: a changed line without coverage counts for the code around it.

const SOURCE = [
  /*  1 */ "import type { Row } from './row';",
  /*  2 */ "import { sql } from './sql';",
  /*  3 */ '',
  /*  4 */ 'export interface Options {',
  /*  5 */ '  limit: number;',
  /*  6 */ '}',
  /*  7 */ '',
  /*  8 */ 'export function view(o: Options): string {',
  /*  9 */ '  const q = sql`',
  /* 10 */ '    SELECT id,',
  /* 11 */ '      created_at,',
  /* 12 */ '      ${o.limit} AS n',
  /* 13 */ '    FROM task`;',
  /* 14 */ '  return q;',
  /* 15 */ '}',
  /* 16 */ '',
  /* 17 */ 'export function other(): number {',
  /* 18 */ '  return 1;',
  /* 19 */ '}',
  /* 20 */ '',
].join('\n');
// Lines with generated code, as the coverage map would record them.
const MAPPED = new Set([2, 8, 9, 12, 14, 17, 18]);
const hasCode = (l: number) => MAPPED.has(l);
const around = (at: { line: number } | { after: number }, added: string[] = []) =>
  codeAround({ name: 'x.ts', text: SOURCE }, 'line' in at ? at : { ...at, added }, hasCode);

describe('the code around a line without coverage (ADR 048)', () => {
  it('a line of a multi-line string counts for the expression around it', () => {
    expect(around({ line: 11 })).toEqual({ kind: 'lines', from: 9, to: 12 }); // the string's head, up to `${`
  });

  it('a closing brace counts for its function', () => {
    expect(around({ line: 15 })).toEqual({ kind: 'lines', from: 8, to: 15 });
  });

  it('a line inside a type, or a type-only import, runs nothing', () => {
    expect(around({ line: 5 })).toEqual({ kind: 'type' });
    expect(around({ line: 1 })).toEqual({ kind: 'type' });
  });

  it('an insertion counts for the block it lands in', () => {
    expect(around({ after: 13 })).toEqual({ kind: 'lines', from: 9, to: 14 }); // the function's statements
    expect(around({ after: 18 })).toEqual({ kind: 'lines', from: 17, to: 19 }); // before the closing brace: the block
  });

  it('an insertion between top-level statements: declarations run nothing until used, anything else the whole file', () => {
    expect(around({ after: 16 }, ['export function added(a: number): number {', '  return a;', '}'])).toEqual({ kind: 'declaration' });
    expect(around({ after: 16 }, ["export const LIMIT = 5;", 'const f = (x: number) => x;', 'type T = string;'])).toEqual({ kind: 'declaration' });
    expect(around({ after: 16 }, ['register(view);'])).toEqual({ kind: 'file' });
    expect(around({ after: 2 }, ["import { more } from './more';"])).toEqual({ kind: 'file' });
    expect(around({ after: 0 }, ['// a comment'])).toEqual({ kind: 'declaration' });
  });

  it('a top-level line of code without coverage counts for the whole file', () => {
    expect(codeAround({ name: 'x.ts', text: SOURCE }, { line: 2 }, () => false)).toEqual({ kind: 'file' });
  });

  it('plain JavaScript and code with no coverage anywhere around it', () => {
    expect(codeAround({ name: 'p.js', text: 'const a = 1;\nfunction f() {\n  return a;\n}\n' }, { line: 3 }, () => false)).toEqual({ kind: 'file' });
  });

  it('which lines hold code: not blank lines or comments, but every line of a multi-line string (review F1, F2)', () => {
    const text = ['/**', ' * Docs.', ' */', 'const q = `', '  *', '  * 2`;', '// foo();', '', 'foo();'].join('\n');
    expect([...codeLines({ name: 'x.ts', text })].sort((a, b) => a - b)).toEqual([4, 5, 6, 9]);
  });
});
