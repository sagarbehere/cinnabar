import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { appendJsonLine, readJsonLines } from './jsonl';

describe('JSON-lines logs (R-92)', () => {
  it('a line that doesn’t parse is skipped and named with its file and line; the others read', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jsonl-'));
    try {
      const file = join(dir, 'log', 'runs.jsonl');
      appendJsonLine(file, { n: 1 });
      writeFileSync(file, '{"n": 1}\n{"n": 2\n\n{"n": 3}\n');
      const warnings: string[] = [];
      expect(readJsonLines<{ n: number }>(file, (m) => warnings.push(m))).toEqual([{ n: 1 }, { n: 3 }]);
      expect(warnings).toEqual([expect.stringMatching(/runs\.jsonl:2 doesn’t parse|runs\.jsonl:2 doesn't parse/)]);
      expect(readJsonLines(join(dir, 'missing.jsonl'))).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('appends one record per line, making the folder', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jsonl-'));
    try {
      const file = join(dir, 'a', 'b.jsonl');
      appendJsonLine(file, { a: 1 });
      appendJsonLine(file, { a: 2 });
      expect(readJsonLines(file)).toEqual([{ a: 1 }, { a: 2 }]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
