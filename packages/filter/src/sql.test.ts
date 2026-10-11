import { describe, expect, it } from 'vitest';
import { scanSql } from './sql';

// R-08: one SQL scanner for the validator, the date binder, "Show SQL" and renames inside raw SQL.

const kinds = (sql: string) => scanSql(sql).filter((t) => t.kind !== 'other').map((t) => (t.kind === 'name' ? `name:${t.name}${t.quoted ? '"' : ''}` : `${t.kind}:${t.text}`));

describe('scanSql', () => {
  it('[FILT-11] the tokens rebuild the fragment exactly', () => {
    for (const sql of ["estimate > 30 AND \"Estimate\" < 90 AND priority__rank <= 1", "title LIKE '%estimate%'", '[x y] = `z` -- c', "'open", ':today + 1']) {
      expect(scanSql(sql).map((t) => t.text).join('')).toBe(sql);
    }
  });

  it('[FILT-18] names bare and quoted, strings, parameters and comments', () => {
    expect(kinds("estimate > 30 AND \"Est\"\"x\" < 90 AND [a b] = `c` OR title LIKE '%estimate%'")).toEqual([
      'name:estimate', 'name:AND', 'name:Est"x"', 'name:AND', 'name:a b"', 'name:c"', 'name:OR', 'name:title', 'name:LIKE', "string:'%estimate%'",
    ]);
    expect(kinds("do_date >= :today AND x = ? AND y = @p AND z = $q")).toEqual([
      'name:do_date', 'param::today', 'name:AND', 'name:x', 'param:?', 'name:AND', 'name:y', 'param:@p', 'name:AND', 'name:z', 'param:$q',
    ]);
    expect(kinds('a -- note\n/* more */ b')).toEqual(['name:a', 'comment:-- note', 'comment:/* more */', 'name:b']);
    expect(kinds("x = 'never closed")).toEqual(['name:x', "unterminated:'never closed"]);
    expect(kinds("it''s")).toEqual(['name:it', "string:''", 'name:s']); // a string can follow a name directly
    expect(kinds('`a``b` = [c d]')).toEqual(['name:a`b"', 'name:c d"']); // a doubled backtick escapes itself; brackets don't
  });

  it('[FILT-18] each token knows where it is in the fragment', () => {
    expect(scanSql("a = 'x'").map((t) => [t.text, t.start, t.end])).toEqual([['a', 0, 1], [' ', 1, 2], ['=', 2, 3], [' ', 3, 4], ["'x'", 4, 7]]);
  });
});
