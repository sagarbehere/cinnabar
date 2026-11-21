import { existsSync, mkdirSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { keepTraces, keptTracePath, pruneTraces, traceCost, tracesFromReport } from './traces';
import { testDir } from '../../tests/setup/test-dir';

const tmp = () => testDir('traces');
const report = (trace: string) =>
  JSON.stringify({
    suites: [
      {
        title: 'today.spec.ts',
        specs: [
          {
            file: 'today.spec.ts',
            line: 6,
            tests: [
              {
                projectName: 'webkit',
                results: [
                  { attachments: [{ name: 'screenshot', path: '/x.png' }] },
                  { attachments: [{ name: 'trace', path: trace }] },
                ],
              },
              { projectName: 'chromium', results: [{ attachments: [] }] },
            ],
          },
        ],
        suites: [
          {
            title: 'nested',
            specs: [{ file: 'a.spec.ts', line: 9, tests: [{ projectName: 'webkit', results: [{}] }] }],
          },
        ],
      },
    ],
  });

describe('WebKit traces of the full run (ADR 078)', () => {
  it('finds each test’s trace in the report, from its last attempt, and only where there is one', () => {
    const traces = tracesFromReport(report('/r/trace.zip'));
    expect([...traces]).toEqual([['webkit|tests/e2e/today.spec.ts:6', '/r/trace.zip']]);
  });

  it('keeps the SLOWER tests’ traces under the commit, and says when one has none', () => {
    const dir = tmp();
    const trace = join(dir, 'trace.zip');
    writeFileSync(trace, 'zip');
    const out = join(dir, 'kept');
    const kept = keepTraces(
      tracesFromReport(report(trace)),
      [
        { id: 'tests/e2e/today.spec.ts:6', project: 'webkit' },
        { id: 'tests/e2e/today.spec.ts:6', project: 'chromium' },
      ],
      out,
      'e3aa8a3f00',
    );
    expect(kept).toEqual([
      {
        id: 'tests/e2e/today.spec.ts:6',
        project: 'webkit',
        path: keptTracePath(out, 'e3aa8a3f00', 'webkit', 'tests/e2e/today.spec.ts:6'),
      },
      { id: 'tests/e2e/today.spec.ts:6', project: 'chromium', path: null },
    ]);
    expect(kept[0]?.path).toBe(join(out, 'e3aa8a3', 'webkit-today.spec.ts-6.zip'));
    expect(existsSync(kept[0]?.path as string)).toBe(true);
    expect(traceCost(tracesFromReport(report(trace)))).toEqual({ files: 1, bytes: 3 });
  });

  it('keeps the newest folders only', () => {
    const dir = tmp();
    for (let i = 0; i < 4; i++) {
      mkdirSync(join(dir, `c${i}`));
      utimesSync(join(dir, `c${i}`), i * 1000, i * 1000);
    }
    pruneTraces(dir, 2);
    expect(readdirSync(dir).sort()).toEqual(['c2', 'c3']);
    pruneTraces(join(dir, 'missing'), 2); // nothing kept yet: nothing to do
  });
});
