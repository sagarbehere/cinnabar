import { describe, expect, it } from 'vitest';
import { parseElapsed, strayNote, strayTestProcesses } from './strays';

const MAIN = '/Users/me/experiments/cinnabar';
const VERIFY = '/Users/me/cinnabar-verify';
const START = Date.UTC(2026, 9, 12, 12, 0, 0);

describe('test processes left running before a full run (ADR 092)', () => {
  it('reads every form of ps’s elapsed time', () => {
    expect(parseElapsed('00:07')).toBe(7);
    expect(parseElapsed('12:34')).toBe(754);
    expect(parseElapsed('01:37:02')).toBe(5822);
    expect(parseElapsed('2-03:00:00')).toBe(183600);
    expect(() => parseElapsed('soon')).toThrow('Unreadable elapsed time');
  });

  it('names a Vitest or Playwright process of either checkout that was running before the start, and nothing else', () => {
    const ps = [
      `  4101 01:37:02 node ${MAIN}/node_modules/vitest/dist/workers/forks.js`,
      `  4102    12:00 node ${VERIFY}/node_modules/@playwright/test/cli.js test`,
      `  4103    05:00 node ${MAIN}/node_modules/playwright/lib/common/process.js`,
      `  4104    00:30 node ${MAIN}/node_modules/vitest/vitest.mjs run`, // started 30 s ago, after the run began 60 s ago
      `  4105 01:00:00 node /Applications/Claude.app/Contents/Resources/node_modules/@playwright/mcp/cli.js`, // the Claude app's own
      `  4106 01:00:00 node /Users/me/other/node_modules/vitest/vitest.mjs`, // another project
      '  4107 01:00:00 /usr/libexec/logd',
      '',
    ].join('\n');
    const strays = strayTestProcesses(ps, { checkouts: [MAIN, VERIFY], startedAt: START, takenAt: START + 60_000 });
    expect(strays).toEqual([
      { pid: 4101, kind: 'Vitest', checkout: MAIN, runningFor: 5762 },
      { pid: 4102, kind: 'Playwright', checkout: VERIFY, runningFor: 660 },
      { pid: 4103, kind: 'Playwright', checkout: MAIN, runningFor: 240 },
    ]);
  });

  it('stops on a line it can’t read, rather than reporting none', () => {
    expect(() => strayTestProcesses('garbled', { checkouts: [MAIN], startedAt: START, takenAt: START })).toThrow('Unreadable line from ps');
  });

  it('says nothing when there are none, and names each when there are', () => {
    expect(strayNote([])).toBeNull();
    expect(strayNote([{ pid: 4101, kind: 'Vitest', checkout: MAIN, runningFor: 5762 }])).toBe(
      `1 test process was already running when this run started, and may have slowed it: Vitest pid 4101 in ${MAIN}, running 1 h 36 min. Not stopped (ADR 092).`,
    );
    expect(strayNote([
      { pid: 1, kind: 'Vitest', checkout: MAIN, runningFor: 40 },
      { pid: 2, kind: 'Playwright', checkout: VERIFY, runningFor: 600 },
    ])).toBe(`2 test processes were already running when this run started, and may have slowed it: Vitest pid 1 in ${MAIN}, running 40 s; Playwright pid 2 in ${VERIFY}, running 10 min. Not stopped (ADR 092).`);
  });
});
