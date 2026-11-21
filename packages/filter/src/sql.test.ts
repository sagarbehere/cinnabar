import { describe, expect, it } from 'vitest';
import { renameSqlKey, scanSql, sqlNamesKey } from './sql';

// R-08: one SQL scanner for the validator, the date binder, "Show SQL" and renames inside raw SQL.

const kinds = (sql: string) =>
  scanSql(sql)
    .filter((t) => t.kind !== 'other')
    .map((t) => (t.kind === 'name' ? `name:${t.name}${t.quoted ? '"' : ''}` : `${t.kind}:${t.text}`));

describe('scanSql', () => {
  it('[FILT-11] the tokens rebuild the fragment exactly', () => {
    for (const sql of [
      'estimate > 30 AND "Estimate" < 90 AND priority__rank <= 1',
      "title LIKE '%estimate%'",
      '[x y] = `z` -- c',
      "'open",
      ':today + 1',
    ]) {
      expect(
        scanSql(sql)
          .map((t) => t.text)
          .join(''),
      ).toBe(sql);
    }
  });

  it('[FILT-18] names bare and quoted, strings, parameters and comments', () => {
    expect(kinds('estimate > 30 AND "Est""x" < 90 AND [a b] = `c` OR title LIKE \'%estimate%\'')).toEqual([
      'name:estimate',
      'name:AND',
      'name:Est"x"',
      'name:AND',
      'name:a b"',
      'name:c"',
      'name:OR',
      'name:title',
      'name:LIKE',
      "string:'%estimate%'",
    ]);
    expect(kinds('do_date >= :today AND x = ? AND y = @p AND z = $q')).toEqual([
      'name:do_date',
      'param::today',
      'name:AND',
      'name:x',
      'param:?',
      'name:AND',
      'name:y',
      'param:@p',
      'name:AND',
      'name:z',
      'param:$q',
    ]);
    expect(kinds('a -- note\n/* more */ b')).toEqual(['name:a', 'comment:-- note', 'comment:/* more */', 'name:b']);
    expect(kinds("x = 'never closed")).toEqual(['name:x', "unterminated:'never closed"]);
    expect(kinds("it''s")).toEqual(['name:it', "string:''", 'name:s']); // a string can follow a name directly
    expect(kinds('`a``b` = [c d]')).toEqual(['name:a`b"', 'name:c d"']); // a doubled backtick escapes itself; brackets don't
  });

  it('[FILT-18] each token knows where it is in the fragment', () => {
    expect(scanSql("a = 'x'").map((t) => [t.text, t.start, t.end])).toEqual([
      ['a', 0, 1],
      [' ', 1, 2],
      ['=', 2, 3],
      [' ', 3, 4],
      ["'x'", 4, 7],
    ]);
  });

  it('[PROP-06] a rename rewrites the key and its derived columns as column names, quoting and suffix kept; strings, calls and aliases stay', () => {
    expect(renameSqlKey('estimate > 30 AND "Estimate" < 90 AND priority__rank <= 1', 'estimate', 'effort')).toBe(
      'effort > 30 AND "effort" < 90 AND priority__rank <= 1',
    );
    expect(
      renameSqlKey('priority__rank <= 1 AND [priority] IS NOT NULL AND `Priority__own` = p', 'priority', 'urgency'),
    ).toBe('urgency__rank <= 1 AND [urgency] IS NOT NULL AND `urgency__own` = p');
    expect(renameSqlKey("title LIKE '%estimate%' AND json_extract(x, '$.estimate')", 'estimate', 'effort')).toBe(
      "title LIKE '%estimate%' AND json_extract(x, '$.estimate')",
    );
    expect(renameSqlKey('max(estimate) > 0 AND x AS max', 'max', 'most')).toBe('max(estimate) > 0 AND x AS max'); // a call, an alias
    expect(renameSqlKey(`"like" = 1 AND title LIKE 'a%'`, 'like', 'fond')).toBe(`"fond" = 1 AND title LIKE 'a%'`); // a bare keyword is never the column
    expect(renameSqlKey('estimate > 30', 'estimate', 'like')).toBe('"like" > 30'); // a new key that is a keyword gets quoted
    const aliased = "EXISTS (SELECT 1 FROM json_each(tags) AS estimate WHERE estimate.value = 'x')";
    expect(renameSqlKey(aliased, 'estimate', 'effort')).toBe(aliased); // an alias the fragment declares, and its uses, aren't the key
    expect(sqlNamesKey(aliased, 'estimate')).toBe(false);
  });

  it('[PROP-11] whether a fragment names a key as a column', () => {
    expect(sqlNamesKey('estimate > 30', 'estimate')).toBe(true);
    expect(sqlNamesKey('"Estimate__rank" < 2', 'estimate')).toBe(true);
    expect(sqlNamesKey("title LIKE '%estimate%'", 'estimate')).toBe(false);
    expect(sqlNamesKey('estimates > 1', 'estimate')).toBe(false);
    expect(sqlNamesKey('max(1, 2) > 0', 'max')).toBe(false);
  });
});
