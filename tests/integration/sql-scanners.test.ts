import { describe, expect, it } from 'vitest';
import { scanSql } from '../../packages/filter/src/sql';
import { splitAtPlaceholders } from '../../packages/storage/src/evolu/sql-parts';

// R-08: storage can't import filter, so it keeps its own placeholder splitter; this corpus makes the
// two agree on where a `?` is a placeholder (outside strings, quoted names and comments).
const CORPUS = [
  '?',
  '??',
  'x = ? AND y = ?',
  "'a?b'",
  "x = '?' AND y = ?",
  "'it''s ?' = ?",
  '"x""y" = ?',
  '"a""?" = ?',
  '[a?] = ?',
  '`q?` = ?',
  '-- ?\n?',
  '/* ? */ ?',
  "'unterminated ?",
  'f(?, "?", [?], `?`)',
];

describe('the SQL scanners agree (R-08)', () => {
  it('[FILT-11] the filter scanner and the storage splitter find the same placeholders', () => {
    for (const sql of CORPUS) {
      const fromScanner = scanSql(sql).filter((t) => t.kind === 'param' && t.text === '?').length + 1;
      expect(splitAtPlaceholders(sql), sql).toHaveLength(fromScanner);
    }
  });
});
