import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { filterArb } from './arbitraries';
import { formatFilter } from './format';
import { parseFilter } from './parse';
import { schema } from './testing';
import { validateFilter } from './validate';

const parsed = (text: string) => {
  const r = parseFilter(text, schema);
  if (!r.ok) throw new Error(`could not parse ${JSON.stringify(text)}: ${r.error.message}`);
  return r.filter;
};

describe('round trip', () => {
  it('generated filters are valid', () => {
    fc.assert(fc.property(filterArb, (f) => { expect(validateFilter(f, schema)).toEqual([]); }), { numRuns: 500 });
  });

  it('[FILT-06] parse(format(ast)) equals ast for every valid AST', () => {
    fc.assert(
      fc.property(filterArb, (ast) => {
        expect(parsed(formatFilter(ast, schema))).toEqual(ast);
      }),
      { numRuns: 3000 },
    );
  });

  it('[FILT-05] format(parse(text)) is canonical', () => {
    // Non-canonical spellings of the same filters: extra/missing whitespace, canonical field names,
    // unicode operators, redundant parentheses and comments.
    const variant = fc.tuple(filterArb, fc.constantFrom('spaces', 'tight', 'names', 'unicode', 'parens', 'comment')).map(
      ([ast, how]) => {
        const t = formatFilter(ast, schema);
        switch (how) {
          case 'spaces': return `  ${t.replace(/ & /g, '   &\n ').replace(/ \| /g, ' |  ')}  `;
          case 'tight': return t.replace(/ & /g, '&').replace(/ \| /g, '|');
          case 'names': return t.replace(/\bdo (?=[<>=!]|in |within )/g, 'do_date ').replace(/\bdue (?=[<>=!]|in |within )/g, 'due_date ');
          case 'unicode': return t.replace(/ >= /g, ' ≥ ').replace(/ <= /g, ' ≤ ').replace(/ != /g, ' ≠ ');
          case 'parens': return t ? `(${t})` : t;
          case 'comment': return `${t} # trailing note`;
        }
      },
    );
    fc.assert(
      fc.property(variant, (text) => {
        const canonical = formatFilter(parsed(text), schema);
        expect(formatFilter(parsed(canonical), schema)).toBe(canonical);
      }),
      { numRuns: 2000 },
    );
  });
});
